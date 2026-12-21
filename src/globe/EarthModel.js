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
 * 三版本融合 3D 地球核心模型：
 * - 'splendid'  华丽版：2K 山脉法线浮雕 + 晨昏瑞利霞光 + 城市灯火微闪烁 + 极光 + 双层大气
 * - 'physical'  自然地理版：隐藏一切人造国界/网格/夜光，展现纯粹的山川地形、海洋高光与云层
 * - 'political' 行政区划版：克制暗石板海陆底色 + 177国/35省清晰边界轮廓与已点亮版图高亮
 */
export class EarthModel {
  constructor(parentGroup) {
    this.parentGroup = parentGroup;
    this.earthGroup = new THREE.Group();
    this.parentGroup.add(this.earthGroup);

    this.worldGeoJson = null;
    this.chinaGeoJson = null;

    this.sunDir = new THREE.Vector3(1.0, 0.32, 0.75).normalize();
    this.targetPhysicalMix = 0.0;
    this.targetPoliticalMix = 0.0;
    this.showClouds = true;
    this.edition = 'splendid';

    this._initFallbackTextures();
    this._buildSurfaceSphere();
    this._buildCloudSphere();
    this._buildAuroraShell();
    this._buildAtmosphereShells();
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
    this.fallbackNormal = makeTex(128, 128, 255);
    this.fallbackDem = makeTex(0, 0, 0);
  }

  _buildSurfaceSphere() {
    // 均衡流畅的 192×144 球体分段，兼顾 3D 地形突起与全局 60fps 流畅度
    const geom = new THREE.SphereGeometry(EARTH_RADIUS, 192, 144);
    this.surfaceUniforms = {
      uDayMap: { value: this.fallbackDay },
      uNightMap: { value: this.fallbackNight },
      uSpecMap: { value: this.fallbackSpec },
      uNormalMap: { value: this.fallbackNormal },
      uDemMap: { value: this.fallbackDem },
      uCloudMap: { value: this.fallbackDem },
      uReliefScale: { value: 0.65 },
      uSunDir: { value: this.sunDir.clone() },
      uPhysicalMix: { value: 0.0 },
      uPoliticalMix: { value: 0.0 },
      uSeasonPhase: { value: -0.5 },
      uCloudShadowStrength: { value: 1.0 },
      uCityLightsOpacity: { value: 1.0 },
      uZoomDetail: { value: 0.0 },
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
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.cloudMesh = new THREE.Mesh(geom, this.cloudMat);
    this.cloudMesh.visible = false;
    this.earthGroup.add(this.cloudMesh);
  }

  _buildAuroraShell() {
    const geom = new THREE.SphereGeometry(EARTH_RADIUS * 1.038, 96, 64);
    this.auroraUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0.65 },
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

  _buildAtmosphereShells() {
    // 减弱底部蓝色厚度，增强通透透明渐变
    const geomInner = new THREE.SphereGeometry(EARTH_RADIUS * 1.095, 96, 96);
    this.atmosUniforms = {
      uGlowColor: { value: new THREE.Color('#60a5fa') },
      uSunDir: { value: this.sunDir.clone() },
      uStrength: { value: 0.82 },
      uRimPower: { value: 3.8 },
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
    this.atmosMesh = new THREE.Mesh(geomInner, this.atmosMat);

    const geomOuter = new THREE.SphereGeometry(EARTH_RADIUS * 1.155, 64, 64);
    this.outerAtmosUniforms = {
      uGlowColor: { value: new THREE.Color('#6366f1') },
      uSunDir: { value: this.sunDir.clone() },
      uStrength: { value: 0.24 },
      uRimPower: { value: 5.2 },
    };
    this.outerAtmosMat = new THREE.ShaderMaterial({
      vertexShader: ATMOSPHERE_VERTEX,
      fragmentShader: ATMOSPHERE_FRAGMENT,
      uniforms: this.outerAtmosUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    this.outerAtmosMesh = new THREE.Mesh(geomOuter, this.outerAtmosMat);

    this.earthGroup.add(this.atmosMesh, this.outerAtmosMesh);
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
    loader.load('./assets/textures/earth_normal.jpg', (tex) => {
      tex.anisotropy = 4;
      this.surfaceUniforms.uNormalMap.value = tex;
    });
    loader.load('./assets/textures/earth_dem.jpg', (tex) => {
      tex.anisotropy = 4;
      this.surfaceUniforms.uDemMap.value = tex;
    });
    loader.load('./assets/textures/earth_clouds.png', (tex) => {
      this.cloudMat.map = tune(tex);
      this.cloudMat.alphaMap = tex;
      this.cloudMat.needsUpdate = true;
      this.surfaceUniforms.uCloudMap.value = tex;
      this.cloudMesh.visible = this.showClouds && this.edition !== 'political';
    });
  }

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
      this.setEdition(this.edition);
    } catch (err) {
      console.warn('[EndlessShores] GeoJSON 边界加载提示:', err);
    }
  }

  _extractGeoLinePositions(features, radius) {
    const verts = [];
    const pushRing = (ring) => {
      if (!ring || ring.length < 2) return;
      for (let i = 0; i < ring.length - 1; i++) {
        const [lng1, lat1] = ring[i];
        const [lng2, lat2] = ring[i + 1];
        if (Math.abs(lng2 - lng1) > 160) continue;

        const span = Math.hypot(lng2 - lng1, lat2 - lat1);
        const steps = span > 4 ? Math.min(12, Math.ceil(span / 2.5)) : 1;
        for (let s = 0; s < steps; s++) {
          const tA = s / steps;
          const tB = (s + 1) / steps;
          const vA = latLngToVector3(lat1 + (lat2 - lat1) * tA, lng1 + (lng2 - lng1) * tA, radius);
          const vB = latLngToVector3(lat1 + (lat2 - lat1) * tB, lng1 + (lng2 - lng1) * tB, radius);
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
      opacity: 0.22,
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
   * 点亮「此岸（已抵达）」的国家/地区暖金白高亮轮廓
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
      if (fp.shoreType === 'beyond' || fp.status === 'beyond' || fp.status === 'upcoming') continue;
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
      color: 0xfef3c7,
      transparent: true,
      opacity: this.edition === 'physical' ? 0.0 : this.edition === 'political' ? 1.0 : 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.visitedBordersLine = new THREE.LineSegments(geom, mat);
    this.visitedBordersLine.visible = this.edition !== 'physical';
    this.earthGroup.add(this.visitedBordersLine);
  }

  /**
   * 切换三大地球版本：
   * - 'splendid'  华丽版（山脉法线 + 晨昏霞光 + 城市夜光 + 极光 + 双层大气）
   * - 'physical'  自然地理版（纯粹山川海洋地貌，隐藏所有人造边界与夜光）
   * - 'political' 行政区划版（暗石板克制底图 + 突出国界与省级区划）
   */
  setEdition(edition) {
    this.edition = edition || 'splendid';

    if (this.edition === 'physical') {
      this.targetPhysicalMix = 1.0;
      this.targetPoliticalMix = 0.0;
      this.surfaceUniforms.uReliefScale.value = 2.65; // 自然地理版：真实 3D 山脉突起建模
      if (this.worldBordersLine) this.worldBordersLine.visible = false;
      if (this.chinaBordersLine) this.chinaBordersLine.visible = false;
      if (this.visitedBordersLine) this.visitedBordersLine.visible = false;
      this.auroraUniforms.uIntensity.value = 0.0;
      this.atmosUniforms.uStrength.value = 0.58;
      this.outerAtmosUniforms.uStrength.value = 0.04;
      this.cloudMat.opacity = 0.32;
      if (this.cloudMesh && this.cloudMat.map) this.cloudMesh.visible = this.showClouds;
    } else if (this.edition === 'political') {
      this.targetPhysicalMix = 0.0;
      this.targetPoliticalMix = 1.0;
      this.surfaceUniforms.uReliefScale.value = 0.0; // 行政版保持平坦利落
      if (this.worldBordersLine) {
        this.worldBordersLine.visible = true;
        this.worldBorderMat.opacity = 0.42;
      }
      if (this.chinaBordersLine) {
        this.chinaBordersLine.visible = true;
        this.chinaBorderMat.opacity = 0.38;
      }
      if (this.visitedBordersLine) {
        this.visitedBordersLine.visible = true;
        this.visitedBordersLine.material.opacity = 1.0;
      }
      this.auroraUniforms.uIntensity.value = 0.0;
      this.atmosUniforms.uStrength.value = 0.52;
      this.outerAtmosUniforms.uStrength.value = 0.1;
      if (this.cloudMesh) this.cloudMesh.visible = false;
    } else {
      // 'splendid' 华丽版
      this.targetPhysicalMix = 0.0;
      this.targetPoliticalMix = 0.0;
      this.surfaceUniforms.uReliefScale.value = 0.55;
      if (this.worldBordersLine) {
        this.worldBordersLine.visible = true;
        this.worldBorderMat.opacity = 0.10; // 降低华丽模式国境线透明度
      }
      if (this.chinaBordersLine) {
        this.chinaBordersLine.visible = true;
      }
      if (this.visitedBordersLine) {
        this.visitedBordersLine.visible = true;
        this.visitedBordersLine.material.opacity = 0.65;
      }
      this.auroraUniforms.uIntensity.value = 0.54; // 保留极光但避免北极过曝
      this.atmosUniforms.uStrength.value = 0.78;
      this.outerAtmosUniforms.uStrength.value = 0.22;
      this.cloudMat.opacity = 0.28;
      if (this.cloudMesh && this.cloudMat.map) this.cloudMesh.visible = this.showClouds;
    }
  }

  setCloudsVisible(visible) {
    this.showClouds = visible;
    this.surfaceUniforms.uCloudShadowStrength.value = visible && this.edition !== 'political' ? 1.0 : 0.0;
    if (this.cloudMesh && this.cloudMat.map) {
      this.cloudMesh.visible = visible && this.edition !== 'political';
    }
  }

  setSunDirectionVector(vec) {
    this.sunDir.copy(vec).normalize();
    this.surfaceUniforms.uSunDir.value.copy(this.sunDir);
    this.atmosUniforms.uSunDir.value.copy(this.sunDir);
    this.outerAtmosUniforms.uSunDir.value.copy(this.sunDir);
  }

  setSunAngleDeg(angleDeg) {
    const rad = THREE.MathUtils.degToRad(angleDeg);
    const v = new THREE.Vector3(Math.cos(rad), 0.28, Math.sin(rad)).normalize();
    this.setSunDirectionVector(v);
  }

  setSeasonPhase(phase) {
    this.surfaceUniforms.uSeasonPhase.value = THREE.MathUtils.clamp(phase, -1.0, 1.0);
  }

  setCityLightsOpacity(val) {
    this.surfaceUniforms.uCityLightsOpacity.value = THREE.MathUtils.clamp(val, 0.0, 1.5);
  }

  setAuroraIntensity(val) {
    this.auroraUniforms.uIntensity.value = THREE.MathUtils.clamp(val, 0.0, 1.2);
  }

  setPureEarthBordersHidden(hidden) {
    const hide = Boolean(hidden) || this.edition === 'physical';
    if (this.worldBordersLine) this.worldBordersLine.visible = !hide;
    if (this.chinaBordersLine) this.chinaBordersLine.visible = !hide;
    if (this.visitedBordersLine) this.visitedBordersLine.visible = !hide;
  }

  update(elapsed, delta, cameraDistanceToSurface, isLocalMode) {
    this.surfaceUniforms.uTime.value = elapsed;
    this.auroraUniforms.uTime.value = elapsed;
    this.surfaceUniforms.uZoomDetail.value = THREE.MathUtils.clamp((150 - cameraDistanceToSurface) / 110, 0, 1);

    this.surfaceUniforms.uPhysicalMix.value +=
      (this.targetPhysicalMix - this.surfaceUniforms.uPhysicalMix.value) * Math.min(1, delta * 5.0);
    this.surfaceUniforms.uPoliticalMix.value +=
      (this.targetPoliticalMix - this.surfaceUniforms.uPoliticalMix.value) * Math.min(1, delta * 5.0);

    if (this.cloudMesh && this.cloudMesh.visible) {
      this.cloudMesh.rotation.y = elapsed * 0.0085;
      const baseCloud = this.edition === 'physical' ? 0.36 : 0.28;
      const farAtten = THREE.MathUtils.clamp(1.0 - (cameraDistanceToSurface - 550) / 450, 0.0, 1.0);
      const targetCloud = (isLocalMode ? baseCloud * 0.28 : baseCloud) * farAtten;
      this.cloudMat.opacity += (targetCloud - this.cloudMat.opacity) * Math.min(1, delta * 4);
    }

    // 极远视角下逐步弱化高开销城市点阵细分，节省 GPU 算力
    if (cameraDistanceToSurface > 700) {
      this.surfaceUniforms.uZoomDetail.value = 0.0;
    }

    if (this.chinaBorderMat && this.edition !== 'physical') {
      const baseOp = this.edition === 'political' ? 0.38 : 0.08;
      const zoomFactor = THREE.MathUtils.clamp((150 - cameraDistanceToSurface) / 110, 0, 1);
      const targetOp = isLocalMode ? Math.max(0.52, zoomFactor * 0.65) : baseOp + zoomFactor * 0.42;
      this.chinaBorderMat.opacity += (targetOp - this.chinaBorderMat.opacity) * Math.min(1, delta * 6);
    }
  }
}
