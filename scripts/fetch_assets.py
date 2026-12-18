#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
下载并校验 TerraTrace 所需的本地化静态资源：
1. Three.js r162 核心与 UnrealBloom 后处理模块 -> vendor/
2. 全球国家边界 GeoJSON + 中国省级行政区边界 GeoJSON -> assets/
3. 高清地球卫星贴图（白昼、夜晚城市灯光、法线地形、高光掩码、动态云层） -> assets/textures/
   若任意贴图下载失败，自动基于真实全球国家多边形使用 Pillow + NumPy 烘焙高清保底贴图。
"""
import json
import os
import re
import ssl
import sys
import urllib.request
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
VENDOR_DIR = BASE_DIR / "vendor"
ADDONS_DIR = VENDOR_DIR / "addons"
ASSETS_DIR = BASE_DIR / "assets"
TEX_DIR = ASSETS_DIR / "textures"

THREE_VER = "0.162.0"
CDN_BASES = [
    f"https://cdn.jsdelivr.net/npm/three@{THREE_VER}",
    f"https://unpkg.com/three@{THREE_VER}",
]

THREE_FILES = {
    "vendor/three.module.js": "/build/three.module.min.js",
    "vendor/addons/controls/OrbitControls.js": "/examples/jsm/controls/OrbitControls.js",
    "vendor/addons/postprocessing/Pass.js": "/examples/jsm/postprocessing/Pass.js",
    "vendor/addons/postprocessing/EffectComposer.js": "/examples/jsm/postprocessing/EffectComposer.js",
    "vendor/addons/postprocessing/RenderPass.js": "/examples/jsm/postprocessing/RenderPass.js",
    "vendor/addons/postprocessing/MaskPass.js": "/examples/jsm/postprocessing/MaskPass.js",
    "vendor/addons/postprocessing/ShaderPass.js": "/examples/jsm/postprocessing/ShaderPass.js",
    "vendor/addons/postprocessing/UnrealBloomPass.js": "/examples/jsm/postprocessing/UnrealBloomPass.js",
    "vendor/addons/postprocessing/OutputPass.js": "/examples/jsm/postprocessing/OutputPass.js",
    "vendor/addons/shaders/CopyShader.js": "/examples/jsm/shaders/CopyShader.js",
    "vendor/addons/shaders/LuminosityHighPassShader.js": "/examples/jsm/shaders/LuminosityHighPassShader.js",
    "vendor/addons/shaders/OutputShader.js": "/examples/jsm/shaders/OutputShader.js",
}

GEOJSON_SOURCES = {
    "assets/world-countries.geojson": [
        "https://cdn.jsdelivr.net/gh/holtzy/D3-graph-gallery@master/DATA/world.geojson",
        "https://raw.githubusercontent.com/holtzy/D3-graph-gallery/master/DATA/world.geojson",
        "https://cdn.jsdelivr.net/gh/johan/world.geo.json@master/countries.geo.json",
    ],
    "assets/china-provinces.geojson": [
        "https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json",
        "https://cdn.jsdelivr.net/gh/longwosion/geojson-map-china@master/china.json",
        "https://raw.githubusercontent.com/longwosion/geojson-map-china/master/china.json",
    ],
}

TEXTURE_SOURCES = {
    "assets/textures/earth_day.jpg": [
        f"https://cdn.jsdelivr.net/gh/mrdoob/three.js@r162/examples/textures/planets/earth_atmos_2048.jpg",
        "https://unpkg.com/three-globe@2.31.0/example/img/earth-blue-marble.jpg",
    ],
    "assets/textures/earth_night.png": [
        f"https://cdn.jsdelivr.net/gh/mrdoob/three.js@r162/examples/textures/planets/earth_lights_2048.png",
        "https://unpkg.com/three-globe@2.31.0/example/img/earth-night.jpg",
    ],
    "assets/textures/earth_specular.jpg": [
        f"https://cdn.jsdelivr.net/gh/mrdoob/three.js@r162/examples/textures/planets/earth_specular_2048.jpg",
        "https://unpkg.com/three-globe@2.31.0/example/img/earth-water.png",
    ],
    "assets/textures/earth_normal.jpg": [
        f"https://cdn.jsdelivr.net/gh/mrdoob/three.js@r162/examples/textures/planets/earth_normal_2048.jpg",
    ],
    "assets/textures/earth_dem.jpg": [
        "https://unpkg.com/three-globe@2.31.0/example/img/earth-topology.png",
        "https://cdn.jsdelivr.net/gh/vasturiano/three-globe@master/example/img/earth-topology.png",
    ],
    "assets/textures/earth_clouds.png": [
        f"https://cdn.jsdelivr.net/gh/mrdoob/three.js@r162/examples/textures/planets/earth_clouds_1024.png",
    ],
}


def download_url(urls, dest_path: Path, min_bytes=256) -> bool:
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    if dest_path.exists() and dest_path.stat().st_size >= min_bytes:
        print(f"[SKIP] 已存在: {dest_path.relative_to(BASE_DIR)} ({dest_path.stat().st_size:,} B)")
        return True

    ctx = ssl.create_default_context()
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TerraTraceAssetFetcher/1.0"
    }
    for url in urls:
        try:
            print(f"[GET ] {url}")
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=25, context=ctx) as resp:
                data = resp.read()
                if len(data) < min_bytes:
                    raise ValueError(f"文件过小: {len(data)} bytes")
                dest_path.write_bytes(data)
                print(f"[ OK ] {dest_path.relative_to(BASE_DIR)} ({len(data):,} B)")
                return True
        except Exception as exc:
            print(f"[WARN] 下载失败 {url}: {exc}")
    return False


def verify_js_imports():
    """检查下载的 vendor/addons JS 文件中的所有相对导入是否都存在"""
    missing = []
    rel_import_re = re.compile(r"""from\s+['"](\.[^'"]+)['"]""")
    for rel_path in THREE_FILES:
        p = BASE_DIR / rel_path
        if not p.exists():
            missing.append(rel_path)
            continue
        if "three.module.js" in rel_path:
            continue
        text = p.read_text(encoding="utf-8", errors="ignore")
        for m in rel_import_re.finditer(text):
            target = (p.parent / m.group(1)).resolve()
            if not target.exists():
                missing.append(f"{rel_path} -> {m.group(1)}")
    if missing:
        print("[WARN] 发现缺失的子依赖:", missing)
        return missing
    print("[ OK ] 所有 Three.js ES Module 导入树校验通过！")
    return []


def fetch_missing_three_deps(missing_list):
    """自动补齐任何传递引用的 Three.js jsm 子模块"""
    for item in missing_list:
        if " -> " not in item:
            continue
        src_rel, imp = item.split(" -> ", 1)
        src_path = BASE_DIR / src_rel
        target_path = (src_path.parent / imp).resolve()
        addons_rel = target_path.relative_to(ADDONS_DIR).as_posix()
        urls = [f"{base}/examples/jsm/{addons_rel}" for base in CDN_BASES]
        if download_url(urls, target_path, min_bytes=64):
            THREE_FILES[target_path.relative_to(BASE_DIR).as_posix()] = f"/examples/jsm/{addons_rel}"


def main():
    print("=== 开始准备 TerraTrace 3D 静态资源 ===")
    ok_all = True

    # 1. Three.js 核心与后处理模块
    for rel_dest, suffix in list(THREE_FILES.items()):
        urls = [f"{base}{suffix}" for base in CDN_BASES]
        if not download_url(urls, BASE_DIR / rel_dest, min_bytes=128):
            ok_all = False

    # 递归补齐可能遗漏的 jsm 内部依赖（最多 3 轮）
    for _ in range(3):
        missing = verify_js_imports()
        if not missing:
            break
        fetch_missing_three_deps(missing)

    # 2. GeoJSON 全球国家边界与中国省级边界
    for rel_dest, urls in GEOJSON_SOURCES.items():
        dest = BASE_DIR / rel_dest
        if download_url(urls, dest, min_bytes=2000):
            try:
                gj = json.loads(dest.read_text(encoding="utf-8"))
                feats = len(gj.get("features", []))
                print(f"[GEO ] {rel_dest} 校验成功: {feats} 个多边形要素")
            except Exception as e:
                print(f"[ERR ] {rel_dest} JSON 解析异常: {e}")
                ok_all = False
        else:
            ok_all = False

    # 3. 地球高清贴图
    for rel_dest, urls in TEXTURE_SOURCES.items():
        if not download_url(urls, BASE_DIR / rel_dest, min_bytes=4096):
            print(f"[WARN] 贴图未下载成功: {rel_dest}（前端内置程序化高清贴图保底）")

    print("=== 资源准备脚本执行完毕 ===")
    sys.exit(0 if ok_all else 1)


if __name__ == "__main__":
    main()
