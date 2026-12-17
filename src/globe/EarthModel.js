import * as THREE from 'three';
import {
  EARTH_RADIUS,
  latLngToVector3,
  resolveCountryInfo,
} from '../utils/geo.js';
import {
  EARTH_SURFACE_VERTEX,
  EARTH_SURFACE_FRAGMENT,
  ATMOSPHERE_VERTEX,
  ATMOSPHERE_FRAGMENT,
  AURORA_VERTEX,
  AURORA_FRAGMENT,
} from './shaders.js';

/**
 * 多层融合 3D 地球核心模型：
 * - 写实卫星白昼地表 + 海洋镜面高光 + 晨昏线夜晚城市万家灯火
 * - 动态漂移体积感云层
 * - 南北极流动极光光幕（Aurora Shader）
 * - Fresnel 双层大气散射辉光外壳
 * - 全球海岸线/国界线 + 已点亮国家高亮发光边界 + LOD 中国省级精细边界
 */
export class EarthModel {
  constructor(parentGroup) {
    this.parentGroup = parentGroup;
    this.earthGroup = new THREE.Group();
    this.parentGroup.add(this.earthGroup);

    this.worldGeoJson = null;
    this.chinaGeoJson = null;

    this.sunDir = new THREE.Vector3(1.0, 0.32, 0.75).normalize();
    this.targetHoloMix = 0.26;
    this.showClouds = true;
    this.visualMode = 'fusion';

    this._initFallbackTextures();
    this._buildSurfaceSphere();
    this._buildCloudSphere();
    this._buildAuroraShell();
    this._buildAtmosphereShell();
    this._loadHighResTextures();
  }

  _initFallbackTextures() {
    const makeTex = (r, g, b) => {
      const data = new Uint8Array([r, g, b, 255]);
      const tex = new THREE.DataTexture(data, 1, 1);
      tex.needsUpdate = true;
      return tex;
    };
    this.fallbackDay = makeTex(18, 52, 96);
    this.fallbackNight = makeTex(4, 8, 16);
    this.fallbackSpec = makeTex(140, 140, 140);
  }

  _buildSurfaceSphere() {
    const geom = new THREE.SphereGeometry(EARTH_RADIUS, 128, 128);
    this.surfaceUniforms = {
      uDayMap: { value: this.fallbackDay },
      uNightMap: { value: this.fallbackNight },
      uSpecMap: { value: this.fallbackSpec },
      uSunDir: { value: this.sunDir.clone() },
      uHoloMix: { value: 0.26 },
      uTime: { value: 0 },
    };

    this.surfaceMat = new THREE.ShaderMaterial({
      vertexShader: EARTH_SURFACE_VERTEX,
      fragmentShader: EARTH_SURFACE_FRAGMENT,
      uniforms: this.surfaceUniforms,
    });

    this.earthMesh = new THREE.Mesh(geom, this.surfaceMat);
    this.earthMesh.name = 'EarthSurface';
    this.earthGroup.add(this.earthMesh);
  }

  _buildCloudSphere() {
    const geom = new THREE.SphereGeometry(EARTH_RADIUS * 1.011, 96, 96);
    this.cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.cloudMesh = new THREE.Mesh(geom, this.cloudMat);
    this.cloudMesh.visible = false; // 贴图就绪后开启
    this.earthGroup.add(this.cloudMesh);
  }

  _buildAuroraShell() {
    const geom = new THREE.SphereGeometry(EARTH_RADIUS * 1.038, 96, 64);
    this.auroraUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0.62 },
    };
    this.auroraMat = new THREE.ShaderMaterial({
      vertexShader: AURORA_VERTEX,
      fragmentShader: AURORA_FRAGMENT,
      uniforms: this.auroraUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.auroraMesh = new THREE.Mesh(geom, this.auroraMat);
    this.earthGroup.add(this.auroraMesh);
  }

  _buildAtmosphereShell() {
    const geom = new THREE.SphereGeometry(EARTH_RADIUS * 1.14, 96, 96);
    this.atmosUniforms = {
      uGlowColor: { value: new THREE.Color('#38bdf8') },
      uSunDir: { value: this.sunDir.clone() },
      uStrength: { value: 1.08 },
    };
    this.atmosMat = new THREE.ShaderMaterial({
      vertexShader: ATMOSPHERE_VERTEX,
      fragmentShader: ATMOSPHERE_FRAGMENT,
      uniforms: this.atmosUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    this.atmosMesh = new THREE.Mesh(geom, this.atmosMat);
    this.earthGroup.add(this.atmosMesh);
  }

  _loadHighResTextures() {
    const loader = new THREE.TextureLoader();
    const tune = (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    };

    loader.load('./assets/textures/earth_day.jpg', (tex) => {
      this.surfaceUniforms.uDayMap.value = tune(tex);
    });
    loader.load('./assets/textures/earth_night.png', (tex) => {
      this.surfaceUniforms.uNightMap.value = tune(tex);
    });
    loader.load('./assets/textures/earth_specular.jpg', (tex) => {
      tex.anisotropy = 4;
      this.surfaceUniforms.uSpecMap.value = tex;
    });
    loader.load('./assets/textures/earth_clouds.png', (tex) => {
      this.cloudMat.map = tune(tex);
      this.cloudMat.alphaMap = tex;
      this.cloudMat.needsUpdate = true;
      this.cloudMesh.visible = this.showClouds;
    });
  }

  /**
   * 异步加载全球国家与中国省级 GeoJSON，生成球面矢量边界线
   */
  async loadGeoBoundaries() {
    try {
      const [worldResp, chinaResp] = await Promise.all([
        fetch('./assets/world-countries.geojson'),
        fetch('./assets/china-provinces.geojson'),
      ]);

      if (worldResp.ok) {
        this.worldGeoJson = await worldResp.json();
        this._buildWorldBorders(this.worldGeoJson);
      }
      if (chinaResp.ok) {
        this.chinaGeoJson = await chinaResp.json();
        this._buildChinaProvinceBorders(this.chinaGeoJson);
      }
    } catch (err) {
      console.warn('[TerraTrace] GeoJSON 边界加载提示:', err);
    }
  }

  /**
   * 将 GeoJSON Polygon / MultiPolygon 环转换为球面线段顶点数组（长跨度线段自动球面细分防止穿地）
   */
  _extractGeoLinePositions(features, radius) {
    const verts = [];

    const pushRing = (ring) => {
      if (!ring || ring.length < 2) return;
      for (let i = 0; i < ring.length - 1; i++) {
        const [lng1, lat1] = ring[i];
        const [lng2, lat2] = ring[i + 1];
        if (Math.abs(lng2 - lng1) > 160) continue; // 跳过跨越国际日期变更线的伪连线

        const span = Math.hypot(lng2 - lng1, lat2 - lat1);
        const steps = span > 4 ? Math.min(12, Math.ceil(span / 2.5)) : 1;
        for (let s = 0; s < steps; s++) {
          const tA = s / steps;
          const tB = (s + 1) / steps;
          const vA = latLngToVector3(
            lat1 + (lat2 - lat1) * tA,
            lng1 + (lng2 - lng1) * tA,
            radius
          );
          const vB = latLngToVector3(
            lat1 + (lat2 - lat1) * tB,
            lng1 + (lng2 - lng1) * tB,
            radius
          );
          verts.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z);
        }
      }
    };

    for (const feat of features) {
      const geom = feat?.geometry;
      if (!geom) continue;
      if (geom.type === 'Polygon') {
        geom.coordinates.forEach(pushRing);
      } else if (geom.type === 'MultiPolygon') {
        geom.coordinates.forEach((poly) => poly.forEach(pushRing));
      }
    }
    return verts;
  }

  _buildWorldBorders(geojson) {
    const verts = this._extractGeoLinePositions(geojson.features || [], EARTH_RADIUS * 1.0015);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    this.worldBorderMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.worldBordersLine = new THREE.LineSegments(geom, this.worldBorderMat);
    this.earthGroup.add(this.worldBordersLine);
  }

  _buildChinaProvinceBorders(geojson) {
    const verts = this._extractGeoLinePositions(geojson.features || [], EARTH_RADIUS * 1.0021);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    this.chinaBorderMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.chinaBordersLine = new THREE.LineSegments(geom, this.chinaBorderMat);
    this.earthGroup.add(this.chinaBordersLine);
  }

  /**
   * 根据用户足迹点亮已造访国家/地区的高亮流光边界
   */
  updateVisitedCountries(footprints = []) {
    if (!this.worldGeoJson || !Array.isArray(this.worldGeoJson.features)) return;

    if (this.visitedBordersLine) {
      this.earthGroup.remove(this.visitedBordersLine);
      this.visitedBordersLine.geometry.dispose();
      this.visitedBordersLine.material.dispose();
      this.visitedBordersLine = null;
    }

    const visitedTokens = new Set();
    for (const fp of footprints) {
      if (fp.shoreType === 'beyond') continue; // 仅点亮「此岸（已至）」的国家/地区版图
      if (fp.country) visitedTokens.add(fp.country.trim().toLowerCase());
      if (fp.countryCode) visitedTokens.add(fp.countryCode.trim().toLowerCase());
    }
    if (visitedTokens.size === 0) return;

    const matchedFeatures = this.worldGeoJson.features.filter((feat) => {
      const info = resolveCountryInfo(feat);
      return (
        visitedTokens.has(info.nameZh.toLowerCase()) ||
        visitedTokens.has(info.nameEn.toLowerCase()) ||
        visitedTokens.has(info.code.toLowerCase())
      );
    });

    if (matchedFeatures.length === 0) return;

    const verts = this._extractGeoLinePositions(matchedFeatures, EARTH_RADIUS * 1.0028);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xbaf0ff,
      transparent: true,
      opacity: this.visualMode === 'realistic' ? 0.5 : 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.visitedBordersLine = new THREE.LineSegments(geom, mat);
    this.earthGroup.add(this.visitedBordersLine);
  }

  /**
   * 切换地球视觉风格：'fusion' (写实×科技融合) | 'realistic' (纯粹写实) | 'holo' (暗夜全息)
   */
  setVisualMode(mode) {
    this.visualMode = mode;
    if (mode === 'realistic') {
      this.targetHoloMix = 0.0;
      if (this.worldBorderMat) this.worldBorderMat.opacity = 0.07;
      if (this.visitedBordersLine) this.visitedBordersLine.material.opacity = 0.48;
      this.auroraUniforms.uIntensity.value = 0.36;
      this.atmosUniforms.uStrength.value = 0.88;
      this.cloudMat.opacity = 0.44;
    } else if (mode === 'holo') {
      this.targetHoloMix = 0.94;
      if (this.worldBorderMat) this.worldBorderMat.opacity = 0.56;
      if (this.visitedBordersLine) this.visitedBordersLine.material.opacity = 1.0;
      this.auroraUniforms.uIntensity.value = 0.85;
      this.atmosUniforms.uStrength.value = 1.32;
      this.cloudMat.opacity = 0.12;
    } else {
      // 'fusion' 默认融合形态
      this.targetHoloMix = 0.26;
      if (this.worldBorderMat) this.worldBorderMat.opacity = 0.25;
      if (this.visitedBordersLine) this.visitedBordersLine.material.opacity = 0.88;
      this.auroraUniforms.uIntensity.value = 0.62;
      this.atmosUniforms.uStrength.value = 1.08;
      this.cloudMat.opacity = 0.34;
    }
  }

  setCloudsVisible(visible) {
    this.showClouds = visible;
    if (this.cloudMesh && this.cloudMat.map) {
      this.cloudMesh.visible = visible;
    }
  }

  setSunAngleDeg(angleDeg) {
    const rad = THREE.MathUtils.degToRad(angleDeg);
    this.sunDir.set(Math.cos(rad), 0.28, Math.sin(rad)).normalize();
    this.surfaceUniforms.uSunDir.value.copy(this.sunDir);
    this.atmosUniforms.uSunDir.value.copy(this.sunDir);
  }

  /**
   * 每帧更新云层漂移、极光波动与 LOD 省级边界细节显隐
   */
  update(elapsed, delta, cameraDistanceToSurface, isLocalMode) {
    this.surfaceUniforms.uTime.value = elapsed;
    this.auroraUniforms.uTime.value = elapsed;

    // 平滑插值 uHoloMix
    const curr = this.surfaceUniforms.uHoloMix.value;
    this.surfaceUniforms.uHoloMix.value += (this.targetHoloMix - curr) * Math.min(1, delta * 5.0);

    // 动态云层微速漂移
    if (this.cloudMesh && this.cloudMesh.visible) {
      this.cloudMesh.rotation.y = elapsed * 0.0085;
    }

    // LOD：当镜头拉近地球表面或处于「单次行程局部放大模式」时，自动增强省级行政区精细轮廓
    if (this.chinaBorderMat) {
      const baseOp = this.visualMode === 'realistic' ? 0.05 : 0.12;
      const zoomFactor = THREE.MathUtils.clamp((150 - cameraDistanceToSurface) / 110, 0, 1);
      const targetOp = isLocalMode ? Math.max(0.48, zoomFactor * 0.62) : baseOp + zoomFactor * 0.38;
      this.chinaBorderMat.opacity += (targetOp - this.chinaBorderMat.opacity) * Math.min(1, delta * 6);
    }

    // 局部微距模式下略微降低云层不透明度，使近地公路与高铁线路清晰透彻
    if (this.cloudMesh && this.cloudMesh.visible) {
      const baseCloud =
        this.visualMode === 'holo' ? 0.12 : this.visualMode === 'realistic' ? 0.44 : 0.34;
      const targetCloud = isLocalMode ? baseCloud * 0.32 : baseCloud;
      this.cloudMat.opacity += (targetCloud - this.cloudMat.opacity) * Math.min(1, delta * 4);
    }
  }
}
