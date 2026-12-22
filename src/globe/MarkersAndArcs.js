import * as THREE from 'three';
import {
  EARTH_RADIUS,
  TRANSPORT_MODES,
  latLngToVector3,
  generateRoutePoints,
  computeTripBounds,
  normalizeCityName,
} from '../utils/geo.js';
import {
  ROUTE_TUBE_VERTEX,
  ROUTE_TUBE_FRAGMENT,
  SONAR_RIPPLE_VERTEX,
  SONAR_RIPPLE_FRAGMENT,
} from './shaders.js';

const UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * 足迹全息棱晶地标塔、到站粒子迸发系统与统一流光多交通 3D 轨迹管理器
 */
export class MarkersAndArcs {
  constructor(earthGroup) {
    this.earthGroup = earthGroup;
    this.markersGroup = new THREE.Group();
    this.routesGroup = new THREE.Group();
    this.effectsGroup = new THREE.Group();

    this.earthGroup.add(this.routesGroup, this.markersGroup, this.effectsGroup);

    this.markerEntries = [];
    this.routeEntries = [];
    this.burstSystems = [];
    this.trailParticles = []; // 演播移动载体星尘拖尾粒子
    this.glyphTextureCache = new Map(); // 全局仅复用 6 张 64x64 交通泛光贴图

    this.focusedTripId = null;
    this.selectedFootprintId = null;
    this.hoveredFootprintId = null;
    this.timelineYear = null;
    this.timelineMode = 'yearly'; // 'yearly' | 'cumulative'
    this.todayStr = '';
    this.cutoffDateStr = '';
    this.hometownInfo = null;
    this.prologueSoloHome = false;
    this.hometownBreathTimer = 0;
    this.cityLabelsGlobalMode = 'all'; // 'all' | 'none'
    this.highlightedCityKeys = null; // Set<string> | null 局部或回放时突出显示的相关城市
    this.isPlainMode = false;
    this.lastFootprints = [];
    this.lastLegs = [];
    this.activeCarrierState = null;

    this._buildPreviewCrosshair();
    this._buildGroundTracer();
    this._buildHometownBeacon();
  }

  _buildHometownBeacon() {
    const root = new THREE.Group();
    root.visible = false;

    const rippleGeom = new THREE.PlaneGeometry(6.2, 6.2);
    rippleGeom.rotateX(-Math.PI / 2);
    this.hometownRippleMat = new THREE.ShaderMaterial({
      vertexShader: SONAR_RIPPLE_VERTEX,
      fragmentShader: SONAR_RIPPLE_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: 0.25 },
        uOpacity: { value: 0.88 },
        uColor: { value: new THREE.Color('#D8BD88') },
        uRingCount: { value: 2.0 },
        uSlowExpand: { value: 1.0 },
        uPlainMode: { value: 0.0 },
        uYearFade: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const ripple = new THREE.Mesh(rippleGeom, this.hometownRippleMat);

    const coreGeom = new THREE.SphereGeometry(0.62, 16, 16);
    this.hometownCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffe8b8,
      transparent: true,
      opacity: 0.96,
    });
    const core = new THREE.Mesh(coreGeom, this.hometownCoreMat);
    core.position.y = 0.55;

    root.add(ripple, core);
    this.hometownBeacon = root;
    this.hometownSurfacePos = new THREE.Vector3();
    this.markersGroup.add(root);
  }

  setHometownState(hometown, prologueSoloHome = false) {
    this.hometownInfo = hometown && typeof hometown.lat === 'number' && typeof hometown.lng === 'number' ? hometown : null;
    this.prologueSoloHome = Boolean(prologueSoloHome && this.hometownInfo);
    if (this.hometownInfo) {
      const pos = latLngToVector3(this.hometownInfo.lat, this.hometownInfo.lng, EARTH_RADIUS + 0.18);
      this.hometownSurfacePos.copy(pos);
      const normal = pos.clone().normalize();
      this.hometownBeacon.position.copy(pos);
      this.hometownBeacon.quaternion.setFromUnitVectors(UP_AXIS, normal);
    }
    this._applyFocusVisibility();
  }

  triggerHometownBreath() {
    this.hometownBreathTimer = 1.8;
  }

  pulseCityMarker(cityKey) {
    if (!cityKey) return;
    for (const m of this.markerEntries) {
      if (this._getCanonicalCityKey(m.footprint) === cityKey) {
        m.breathTimer = 1.5;
      }
    }
  }

  _buildGroundTracer() {
    // 高空飞线正下方的地面投影引导光斑
    const geom = new THREE.PlaneGeometry(4.8, 4.8);
    geom.rotateX(-Math.PI / 2);
    this.groundTracerMat = new THREE.ShaderMaterial({
      vertexShader: SONAR_RIPPLE_VERTEX,
      fragmentShader: SONAR_RIPPLE_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: 0 },
        uOpacity: { value: 0.72 },
        uColor: { value: new THREE.Color('#D8BD88') },
        uRingCount: { value: 1.0 },
        uSlowExpand: { value: 0.0 },
        uPlainMode: { value: 0.0 },
        uYearFade: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.groundTracer = new THREE.Mesh(geom, this.groundTracerMat);
    this.groundTracer.visible = false;
    this.effectsGroup.add(this.groundTracer);
  }

  _buildPreviewCrosshair() {
    const geom = new THREE.PlaneGeometry(5.6, 5.6);
    geom.rotateX(-Math.PI / 2);
    this.previewRippleMat = new THREE.ShaderMaterial({
      vertexShader: SONAR_RIPPLE_VERTEX,
      fragmentShader: SONAR_RIPPLE_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: 0 },
        uOpacity: { value: 1.0 },
        uColor: { value: new THREE.Color('#fbbf24') },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.previewCrosshair = new THREE.Mesh(geom, this.previewRippleMat);
    this.previewCrosshair.visible = false;
    this.effectsGroup.add(this.previewCrosshair);
  }

  setPreviewCrosshair(lat, lng, visible = true) {
    if (!visible || lat === null || lng === null) {
      this.previewCrosshair.visible = false;
      return;
    }
    const pos = latLngToVector3(lat, lng, EARTH_RADIUS + 0.25);
    const normal = pos.clone().normalize();
    this.previewCrosshair.position.copy(pos);
    this.previewCrosshair.quaternion.setFromUnitVectors(UP_AXIS, normal);
    this.previewCrosshair.visible = true;
  }

  setPlainMode(isPlain) {
    const next = Boolean(isPlain);
    if (this.isPlainMode === next) return;
    this.isPlainMode = next;
    this.rebuild(this.lastFootprints, this.lastLegs);
  }

  /**
   * 重建所有足迹地标与多交通轨迹
   */
  rebuild(footprints = [], legs = []) {
    this.lastFootprints = footprints;
    this.lastLegs = legs;
    this._clearMarkers();
    this._clearRoutes();

    // 若当前处于单次行程局部聚焦模式，根据该行程跨度调整轨迹纤细度
    let localRadiusScale = 1.0;
    if (this.focusedTripId) {
      const tripStops = footprints.filter((f) => f.tripId === this.focusedTripId);
      const bounds = computeTripBounds(tripStops);
      if (bounds) {
        localRadiusScale = THREE.MathUtils.clamp(bounds.localDist / 135, 0.24, 1.0);
      }
    }

    footprints.forEach((fp, idx) => {
      this._createBeaconMarker(fp, idx);
    });

    legs.forEach((leg) => {
      this._createRouteTube(leg, localRadiusScale);
    });

    this._applyFocusVisibility();
  }

  _clearMarkers() {
    for (const m of this.markerEntries) {
      this.markersGroup.remove(m.root);
      m.root.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
    }
    this.markerEntries = [];
  }

  _getTransportGlyphTexture(mode = 'flight') {
    if (this.glyphTextureCache.has(mode)) return this.glyphTextureCache.get(mode);
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const c = size / 2;

    // 柔和径向发光光晕
    const glow = ctx.createRadialGradient(c, c, 2, c, c, 28);
    glow.addColorStop(0.0, 'rgba(255, 250, 236, 0.96)');
    glow.addColorStop(0.32, 'rgba(255, 235, 195, 0.55)');
    glow.addColorStop(0.68, 'rgba(216, 189, 136, 0.16)');
    glow.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);

    // 绘制对应交通方式极简高清图标
    ctx.save();
    ctx.translate(c, c);
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (mode === 'flight') {
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-4, -3.5);
      ctx.lineTo(-8, -9);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-8, 9);
      ctx.lineTo(-4, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(-3, -10.5);
      ctx.moveTo(2, 0);
      ctx.lineTo(-3, 10.5);
      ctx.stroke();
    } else if (mode === 'train') {
      ctx.strokeRect(-9, -6, 18, 11);
      ctx.beginPath();
      ctx.moveTo(-8, -1);
      ctx.lineTo(8, -1);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-4.5, 7, 1.5, 0, Math.PI * 2);
      ctx.arc(4.5, 7, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (mode === 'car') {
      ctx.beginPath();
      ctx.roundRect(-9.5, -2, 19, 6, 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.lineTo(-3, -7);
      ctx.lineTo(3.5, -7);
      ctx.lineTo(6.5, -2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-5, 6, 1.8, 0, Math.PI * 2);
      ctx.arc(5, 6, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (mode === 'ship') {
      ctx.beginPath();
      ctx.moveTo(-9, 1);
      ctx.lineTo(9, 1);
      ctx.lineTo(5.5, 6);
      ctx.lineTo(-5.5, 6);
      ctx.closePath();
      ctx.stroke();
      ctx.strokeRect(-4.5, -4, 8, 5);
      ctx.beginPath();
      ctx.moveTo(-1, -4);
      ctx.lineTo(-1, -8);
      ctx.stroke();
    } else if (mode === 'bike') {
      ctx.beginPath();
      ctx.arc(-6, 3.5, 3.5, 0, Math.PI * 2);
      ctx.arc(6, 3.5, 3.5, 0, Math.PI * 2);
      ctx.moveTo(-6, 3.5);
      ctx.lineTo(-1, -4);
      ctx.lineTo(6, 3.5);
      ctx.moveTo(-1, -4);
      ctx.lineTo(4.5, -4);
      ctx.stroke();
    } else {
      // walk
      ctx.beginPath();
      ctx.arc(0, -6.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(0, 2);
      ctx.lineTo(-4.5, 8.5);
      ctx.moveTo(0, 2);
      ctx.lineTo(4.5, 8.5);
      ctx.moveTo(-4, -1.5);
      ctx.lineTo(4, -1.5);
      ctx.stroke();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.glyphTextureCache.set(mode, tex);
    return tex;
  }

  _clearRoutes() {
    for (const r of this.routeEntries) {
      this.routesGroup.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
      if (r.glyphSprite) {
        this.routesGroup.remove(r.glyphSprite);
        r.glyphSprite.material.dispose();
      }
    }
    this.routeEntries = [];
  }

  _createBeaconMarker(fp, index) {
    const status = fp.status || (fp.shoreType === 'beyond' ? 'beyond' : 'arrived');
    const isBeyond = status === 'beyond' || status === 'upcoming' || fp.shoreType === 'beyond';
    const isUpcoming = status === 'upcoming';
    const isTraveling = status === 'traveling';
    const visitCount = Math.max(1, Number(fp.visitCount) || 1);

    const surfacePos = latLngToVector3(fp.lat, fp.lng, EARTH_RADIUS + 0.14);
    const normal = surfacePos.clone().normalize();

    const root = new THREE.Group();
    root.position.copy(surfacePos);
    root.quaternion.setFromUnitVectors(UP_AXIS, normal);

    // 此岸香槟金 #D8BD88；彼岸冰川蓝 #91C5DB
    const primaryHex = isBeyond ? '#91C5DB' : '#D8BD88';
    const accentHex = isBeyond ? '#91C5DB' : isTraveling ? '#E8E6E1' : '#D8BD88';

    // 1. 底部声呐/扩散波纹 & 重复造访同心圆
    const rippleSize = visitCount > 1 ? 5.6 : 4.6;
    const rippleGeom = new THREE.PlaneGeometry(rippleSize, rippleSize);
    rippleGeom.rotateX(-Math.PI / 2);
    const rippleMat = new THREE.ShaderMaterial({
      vertexShader: SONAR_RIPPLE_VERTEX,
      fragmentShader: SONAR_RIPPLE_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: (index * 0.23) % 1.0 },
        uOpacity: { value: isBeyond ? 0.85 : 0.94 },
        uColor: { value: new THREE.Color(accentHex) },
        uRingCount: { value: isBeyond ? 1.0 : Math.min(5, visitCount) },
        uSlowExpand: { value: isUpcoming ? 1.0 : 0.0 },
        uPlainMode: { value: this.isPlainMode ? 1.0 : 0.0 },
        uYearFade: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: this.isPlainMode ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const rippleMesh = new THREE.Mesh(rippleGeom, rippleMat);
    rippleMesh.position.y = 0.05;

    // 2. 垂直能量渐变光柱（朴素模式隐藏）
    const beamHeight = isBeyond ? 4.2 : 3.8;
    const beamGeom = new THREE.CylinderGeometry(
      isBeyond ? 0.04 : 0.08,
      isBeyond ? 0.16 : 0.26,
      beamHeight,
      10,
      1,
      true
    );
    beamGeom.translate(0, beamHeight / 2, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accentHex),
      transparent: true,
      opacity: isBeyond ? 0.42 : 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamMesh = new THREE.Mesh(beamGeom, beamMat);
    beamMesh.visible = !this.isPlainMode;

    // 3. 顶部悬浮棱晶 / 朴素模式压低为贴地制图圆点
    const crystalGeom = this.isPlainMode
      ? new THREE.SphereGeometry(0.42, 12, 12)
      : new THREE.OctahedronGeometry(isBeyond ? 0.54 : 0.62, 0);
    const crystalMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(primaryHex),
      wireframe: !this.isPlainMode && isBeyond,
      transparent: true,
      opacity: this.isPlainMode ? 0.9 : isBeyond ? 0.92 : 0.98,
    });
    const crystal = new THREE.Mesh(crystalGeom, crystalMat);
    crystal.position.y = this.isPlainMode ? 0.35 : beamHeight + 0.55;
    if (this.isPlainMode) crystal.scale.y = 0.42;

    const cageGeom = new THREE.OctahedronGeometry(isBeyond ? 0.98 : 0.94, 0);
    const cageMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accentHex),
      wireframe: true,
      transparent: true,
      opacity: isBeyond ? 0.62 : 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cage = new THREE.Mesh(cageGeom, cageMat);
    cage.position.y = beamHeight + 0.55;
    cage.visible = !this.isPlainMode;

    // 4. 隐形鼠标拾取碰撞球
    const hitGeom = new THREE.SphereGeometry(2.3, 10, 10);
    hitGeom.translate(0, 2.1, 0);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(hitGeom, hitMat);
    hitMesh.userData = { footprintId: fp.id };

    root.add(rippleMesh, beamMesh, crystal, cage, hitMesh);
    this.markersGroup.add(root);

    this.markerEntries.push({
      id: fp.id,
      footprint: fp,
      root,
      crystal,
      crystalMat,
      cage,
      cageMat,
      rippleMat,
      beamMat,
      hitMesh,
      surfacePos,
      normal,
      phase: index * 0.7,
    });
  }

  _createRouteTube(leg, radiusScale = 1.0) {
    const modeCfg = TRANSPORT_MODES[leg.mode] || TRANSPORT_MODES.flight;
    const pts = generateRoutePoints(
      leg.from,
      leg.to,
      leg.mode,
      leg.waypoints || [],
      EARTH_RADIUS,
      this.isPlainMode
    );
    if (pts.length < 2) return;

    const curve = new THREE.CatmullRomCurve3(pts);
    const segs = Math.min(160, Math.max(64, pts.length));
    const modeWidthFactor = this.isPlainMode ? 0.44 : 1.0;
    const tubeR = Math.max(0.04, modeCfg.tubeRadius * radiusScale * modeWidthFactor);
    const geom = new THREE.TubeGeometry(curve, segs, tubeR, 6, false);

    const uniforms = {
      uProgress: { value: 1.0 },
      uTime: { value: 0 },
      uOpacity: { value: this.isPlainMode ? 0.78 : 0.78 },
      uPulseFreq: { value: modeCfg.pulseFreq },
      uDashRatio: { value: modeCfg.dashRatio },
      uHighlight: { value: 0.96 },
      uIsBeyond: { value: leg.isBeyond ? 1.0 : 0.0 },
      uPlainMode: { value: this.isPlainMode ? 1.0 : 0.0 },
      uYearFade: { value: 1.0 },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: ROUTE_TUBE_VERTEX,
      fragmentShader: ROUTE_TUBE_FRAGMENT,
      uniforms,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const mesh = new THREE.Mesh(geom, mat);
    this.routesGroup.add(mesh);

    // 轻量泛光交通方式图像 Sprite（替代虚线与闪烁短线）
    const glyphMat = new THREE.SpriteMaterial({
      map: this._getTransportGlyphTexture(leg.mode),
      color: new THREE.Color(leg.isBeyond ? '#91C5DB' : '#F3DFB4'),
      transparent: true,
      opacity: 0.92,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glyphSprite = new THREE.Sprite(glyphMat);
    glyphSprite.scale.setScalar(2.4);
    this.routesGroup.add(glyphSprite);

    this.routeEntries.push({
      id: leg.id,
      leg,
      mesh,
      glyphSprite,
      phase: (this.routeEntries.length * 0.29) % 1.0,
      curve,
      uniforms,
    });
  }

  /**
   * 设定当前聚焦的单次行程（隔离隐藏无关全局足迹与轨迹）
   */
  setFocusedTrip(tripId, footprints, legs) {
    const changed = this.focusedTripId !== tripId;
    this.focusedTripId = tripId || null;
    if (changed && footprints && legs) {
      this.rebuild(footprints, legs);
    } else {
      this._applyFocusVisibility();
    }
  }

  setTimelineYear(yearNum) {
    this.timelineYear = yearNum || null;
    this._applyFocusVisibility();
  }

  setTimelineFilter({ year = null, mode = 'yearly', todayStr = '', cutoffDateStr = '' } = {}) {
    this.timelineYear = year || null;
    this.timelineMode = mode === 'cumulative' ? 'cumulative' : 'yearly';
    this.todayStr = todayStr || '';
    this.cutoffDateStr = cutoffDateStr || '';
    this._applyFocusVisibility();
  }

  _isFutureOrBeyondItem(item) {
    const isBeyond = item.isBeyond || item.shoreType === 'beyond' || item.status === 'beyond' || item.status === 'upcoming';
    if (isBeyond) return true;
    if (this.todayStr && item.date && item.date > this.todayStr) return true;
    return false;
  }

  _applyFocusVisibility() {
    if (this.prologueSoloHome) {
      for (const m of this.markerEntries) m.root.visible = false;
      for (const r of this.routeEntries) {
        r.mesh.visible = false;
        if (r.glyphSprite) r.glyphSprite.visible = false;
      }
      if (this.hometownBeacon) {
        this.hometownBeacon.visible = Boolean(this.hometownInfo);
      }
      return;
    }

    if (this.hometownBeacon) {
      this.hometownBeacon.visible = Boolean(this.hometownInfo) && !this.focusedTripId;
    }

    const hasFocus = Boolean(this.focusedTripId);
    const targetYear = this.timelineYear;
    const isCumulative = this.timelineMode === 'cumulative';

    for (const m of this.markerEntries) {
      const fp = m.footprint;
      const year = parseInt((fp.date || '').slice(0, 4), 10);
      const inTrip = !hasFocus || fp.tripId === this.focusedTripId;
      const isSelected = m.id === this.selectedFootprintId;
      const isBeyond = fp.shoreType === 'beyond' || fp.status === 'beyond' || fp.status === 'upcoming';

      if (isCumulative && !hasFocus) {
        const matchesCum = this._matchesActiveTimelineFilter(fp);
        m.root.visible = matchesCum;
        if (!matchesCum) continue;
        const isNewInStage = !targetYear || year === targetYear;
        const yearFade = isNewInStage ? 1.0 : 0.74;
        m.crystalMat.color.set(isSelected ? '#E8E6E1' : '#D8BD88');
        m.crystalMat.opacity = (this.isPlainMode ? 0.9 : 0.98) * yearFade;
        m.rippleMat.uniforms.uColor.value.set(isSelected ? '#E8E6E1' : '#D8BD88');
        m.rippleMat.uniforms.uYearFade.value = yearFade;
        m.beamMat.opacity = (isSelected ? 0.88 : isNewInStage ? 0.58 : 0.34) * yearFade;
        m.cageMat.opacity = (isNewInStage ? 0.52 : 0.32) * yearFade;
      } else {
        const isTargetYear = !targetYear || year === targetYear;
        m.root.visible = inTrip;
        if (inTrip) {
          const yearFade = isTargetYear ? 1.0 : 0.15;
          m.crystalMat.color.set(isSelected ? '#E8E6E1' : isBeyond ? '#91C5DB' : '#D8BD88');
          m.crystalMat.opacity = (this.isPlainMode ? 0.9 : isBeyond ? 0.92 : 0.98) * yearFade;
          m.rippleMat.uniforms.uColor.value.set(isSelected ? '#E8E6E1' : isBeyond ? '#91C5DB' : '#D8BD88');
          m.rippleMat.uniforms.uYearFade.value = yearFade;
          m.beamMat.opacity = (isSelected ? 0.88 : isBeyond ? 0.42 : 0.56) * yearFade;
          m.cageMat.opacity = (isBeyond ? 0.62 : 0.52) * yearFade;
        }
      }
    }

    for (const r of this.routeEntries) {
      const year = parseInt((r.leg.date || '').slice(0, 4), 10);
      const inTrip = !hasFocus || r.leg.tripId === this.focusedTripId;

      if (isCumulative && !hasFocus) {
        const futureOrBeyond = this._isFutureOrBeyondItem(r.leg);
        let reached = !futureOrBeyond;
        if (reached) {
          if (this.cutoffDateStr) {
            reached = Boolean(r.leg.date && r.leg.date <= this.cutoffDateStr);
          } else if (targetYear) {
            reached = !Number.isNaN(year) && year <= targetYear;
          }
        }
        r.mesh.visible = reached;
        if (reached) {
          const isNewInStage = !targetYear || year === targetYear;
          r.uniforms.uOpacity.value = isNewInStage ? 0.80 : 0.52;
          r.uniforms.uYearFade.value = isNewInStage ? 1.0 : 0.42;
          r.uniforms.uHighlight.value = isNewInStage ? 1.02 : 0.82;
          if (r.glyphSprite) {
            r.glyphSprite.visible = isNewInStage;
            r.glyphSprite.material.opacity = isNewInStage ? 0.92 : 0.0;
          }
        } else if (r.glyphSprite) {
          r.glyphSprite.visible = false;
        }
      } else {
        const isTargetYear = !targetYear || year === targetYear;
        r.mesh.visible = inTrip;
        r.uniforms.uOpacity.value = inTrip ? 0.78 : 0.0;
        r.uniforms.uYearFade.value = isTargetYear ? 1.0 : 0.16;
        r.uniforms.uHighlight.value = hasFocus && inTrip ? 1.06 : 0.96;
        if (r.glyphSprite) {
          r.glyphSprite.visible = inTrip && isTargetYear;
          r.glyphSprite.material.opacity = isTargetYear ? 0.92 : 0.0;
        }
      }
      if (!this.activeCarrierState) {
        r.uniforms.uProgress.value = 1.0;
      }
    }
  }

  setSelectedFootprint(fpId) {
    this.selectedFootprintId = fpId || null;
    this._applyFocusVisibility();
  }

  setHoveredFootprint(fpId) {
    this.hoveredFootprintId = fpId || null;
  }

  /**
   * 设置单次行程动态演播中各段轨迹的生长进度（0.0 ~ 1.0）
   * @param {string[]} orderedLegIds 当前演播序列的所有 legId
   * @param {number} activeIndex 当前正在行进的路段下标
   * @param {number} segmentProgress 当前路段行进比例 0.0 ~ 1.0
   */
  setPlaybackRouteProgress(orderedLegIds, activeIndex, segmentProgress) {
    if (!orderedLegIds || orderedLegIds.length === 0) {
      this.activeCarrierState = null;
      for (const r of this.routeEntries) {
        r.uniforms.uProgress.value = 1.0;
      }
      return;
    }

    const indexMap = new Map();
    orderedLegIds.forEach((id, idx) => indexMap.set(id, idx));

    for (const r of this.routeEntries) {
      if (!indexMap.has(r.id)) continue;
      const idx = indexMap.get(r.id);
      if (idx < activeIndex) {
        r.uniforms.uProgress.value = 1.0;
        r.uniforms.uHighlight.value = 1.05;
      } else if (idx === activeIndex) {
        r.uniforms.uProgress.value = THREE.MathUtils.clamp(segmentProgress, 0.001, 1.0);
        r.uniforms.uHighlight.value = 1.45;
      } else {
        r.uniforms.uProgress.value = 0.0;
      }
    }

    const activeLegId = orderedLegIds[activeIndex];
    this.activeCarrierState = activeLegId
      ? { legId: activeLegId, progress: THREE.MathUtils.clamp(segmentProgress, 0, 1) }
      : null;
  }

  clearPlaybackProgress() {
    this.activeCarrierState = null;
    for (const r of this.routeEntries) {
      r.uniforms.uProgress.value = 1.0;
      r.uniforms.uHighlight.value = this.focusedTripId ? 1.22 : 1.05;
    }
  }

  /**
   * 到站 / 选点时触发炫酷光点迸发烟花粒子
   */
  triggerArrivalBurst(lat, lng, hexColor = '#bae6fd') {
    const origin = latLngToVector3(lat, lng, EARTH_RADIUS + 0.5);
    const normal = origin.clone().normalize();
    const count = 40;
    const positions = new Float32Array(count * 3);
    const velocities = [];

    // 构造切向正交基
    const tangentA = new THREE.Vector3().crossVectors(UP_AXIS, normal);
    if (tangentA.lengthSq() < 1e-5) tangentA.set(1, 0, 0);
    tangentA.normalize();
    const tangentB = new THREE.Vector3().crossVectors(normal, tangentA).normalize();

    for (let i = 0; i < count; i++) {
      positions[i * 3] = origin.x;
      positions[i * 3 + 1] = origin.y;
      positions[i * 3 + 2] = origin.z;

      const az = Math.random() * Math.PI * 2;
      const spread = 2.5 + Math.random() * 6.5;
      const upSpeed = 3.5 + Math.random() * 8.0;
      const vel = normal
        .clone()
        .multiplyScalar(upSpeed)
        .addScaledVector(tangentA, Math.cos(az) * spread)
        .addScaledVector(tangentB, Math.sin(az) * spread);
      velocities.push(vel);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: new THREE.Color(hexColor),
      size: 1.35,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geom, mat);
    this.effectsGroup.add(points);

    this.burstSystems.push({
      points,
      velocities,
      normal,
      age: 0,
      maxAge: 1.35,
    });
  }

  /**
   * 「彼岸已成此岸」蓝 -> 金双色粒子蜕变爆发特效
   */
  triggerShoreTransformBurst(lat, lng) {
    this.triggerArrivalBurst(lat, lng, '#7dd3fc');
    setTimeout(() => {
      this.triggerArrivalBurst(lat, lng, '#fde68a');
    }, 260);
  }

  setVisible(visible) {
    this._userVisible = Boolean(visible);
    this._syncGroupVisibility();
  }

  setFarViewHidden(hidden) {
    this._farHidden = Boolean(hidden);
    this._syncGroupVisibility();
  }

  _syncGroupVisibility() {
    const show = (this._userVisible ?? true) && !(this._farHidden ?? false);
    this.markersGroup.visible = show;
    this.routesGroup.visible = show;
    this.effectsGroup.visible = show;
  }

  getHitMeshes() {
    if (!this.markersGroup.visible) return [];
    return this.markerEntries.filter((m) => m.root.visible).map((m) => m.hitMesh);
  }

  /**
   * 获取当前演播载具在世界空间的精确坐标（供相机于 controls.update() 前同步跟随）
   */
  getActiveCarrierWorldPos() {
    if (!this.activeCarrierState) return null;
    const entry = this.routeEntries.find((r) => r.id === this.activeCarrierState.legId);
    if (!entry || !entry.mesh.visible) return null;
    const t = THREE.MathUtils.clamp(this.activeCarrierState.progress, 0.002, 0.998);
    return entry.curve.getPointAt(t).applyMatrix4(this.earthGroup.matrixWorld);
  }

  /**
   * 获取当前动态行进交通工具在屏幕空间的投影信息（供浮动遥测胶囊渲染）
   */
  getCarrierScreenOverlay(camera, width, height) {
    if (!this.activeCarrierState) return null;
    const entry = this.routeEntries.find((r) => r.id === this.activeCarrierState.legId);
    if (!entry || !entry.mesh.visible) return null;

    const t = THREE.MathUtils.clamp(this.activeCarrierState.progress, 0.002, 0.998);
    const localPt = entry.curve.getPointAt(t);
    const worldPt = localPt.clone().applyMatrix4(this.earthGroup.matrixWorld);

    const nextT = Math.min(1.0, t + 0.015);
    const localNext = entry.curve.getPointAt(nextT);
    const worldNext = localNext.clone().applyMatrix4(this.earthGroup.matrixWorld);

    const proj = worldPt.clone().project(camera);
    if (proj.z > 1.0) return null;

    const projNext = worldNext.clone().project(camera);
    const x = (proj.x * 0.5 + 0.5) * width;
    const y = (-proj.y * 0.5 + 0.5) * height;
    const nx = (projNext.x * 0.5 + 0.5) * width;
    const ny = (-projNext.y * 0.5 + 0.5) * height;
    const angleDeg = (Math.atan2(ny - y, nx - x) * 180) / Math.PI;

    const cfg = TRANSPORT_MODES[entry.leg.mode] || TRANSPORT_MODES.flight;
    return {
      x,
      y,
      angleDeg,
      worldPos: worldPt,
      icon: cfg.icon,
      modeLabel: cfg.label,
      badgeText: cfg.badgeText,
      fromCity: entry.leg.fromCity,
      toCity: entry.leg.toCity,
      transportNote: entry.leg.transportNote,
      currentKm: Math.round(entry.leg.distanceKm * t),
      totalKm: entry.leg.distanceKm,
      progress: t,
    };
  }

  setCityLabelsGlobalMode(mode) {
    this.cityLabelsGlobalMode = mode === 'none' ? 'none' : 'all';
  }

  setHighlightedCityKeys(keysSetOrNull) {
    this.highlightedCityKeys = keysSetOrNull instanceof Set && keysSetOrNull.size > 0 ? keysSetOrNull : null;
  }

  _getCanonicalCityKey(fp) {
    if (!fp) return '';
    return `${fp.country || ''}:${normalizeCityName(fp.city || '')}`;
  }

  _matchesActiveTimelineFilter(fp) {
    if (!fp) return false;
    if (this.prologueSoloHome) return false;
    if (this.timelineMode === 'cumulative') {
      if (this._isFutureOrBeyondItem(fp)) return false;
      if (this.cutoffDateStr) {
        return Boolean(fp.date && fp.date <= this.cutoffDateStr);
      }
      if (this.timelineYear) {
        const year = parseInt((fp.date || '').slice(0, 4), 10);
        return !Number.isNaN(year) && year <= this.timelineYear;
      }
      return true;
    }
    if (!this.timelineYear) return true;
    const year = parseInt((fp.date || '').slice(0, 4), 10);
    return year === this.timelineYear;
  }

  /**
   * 获取统一显示逻辑下的城市 3D 锚点屏幕标签坐标：
   * - 全局浏览：支持「全部显示 / 全部隐藏」，按统一缩放阈值同步淡出/恢复，背面球体遮挡，绝不随机丢弃部分城市
   * - 局部行程 / 选中航段：突出相关城市，隐藏或统一降低无关城市透明度
   */
  getVisibleLabelsOverlay(camera, width, height, isLocalMode, camDist = 255) {
    // 远景尺度统一同步淡出阈值（380 -> 475 平滑过渡至 0）
    let zoomOpacity = 1.0;
    if (!isLocalMode) {
      if (camDist >= 475) return [];
      if (camDist > 380) {
        zoomOpacity = 1.0 - (camDist - 380) / (475 - 380);
      }
    }

    const camPos = camera.position;

    // 故乡序章第一幕：仅点亮并标注故乡唯一光点
    if (this.prologueSoloHome && this.hometownInfo) {
      const worldSurface = this.hometownSurfacePos.clone().applyMatrix4(this.earthGroup.matrixWorld);
      const worldNormal = worldSurface.clone().normalize();
      const toCam = camPos.clone().sub(worldSurface).normalize();
      if (worldNormal.dot(toCam) < 0.04) return [];
      const tipWorld = worldSurface.clone().addScaledVector(worldNormal, 3.2);
      const proj = tipWorld.project(camera);
      if (proj.z > 1.0) return [];
      return [
        {
          id: 'hometown-prologue-pin',
          city: this.hometownInfo.city,
          order: null,
          isSelected: true,
          isHovered: false,
          opacity: zoomOpacity,
          x: (proj.x * 0.5 + 0.5) * width,
          y: (-proj.y * 0.5 + 0.5) * height,
        },
      ];
    }

    const hasHighlightFocus = Boolean(this.highlightedCityKeys) || Boolean(this.selectedFootprintId);

    if (isLocalMode) {
      const localLabels = [];
      let tripOrderCounter = 0;
      for (const m of this.markerEntries) {
        if (!m.root.visible) continue;
        tripOrderCounter++;
        const isSelected = m.id === this.selectedFootprintId;
        const isHovered = m.id === this.hoveredFootprintId;

        const worldSurface = m.surfacePos.clone().applyMatrix4(this.earthGroup.matrixWorld);
        const worldNormal = worldSurface.clone().normalize();
        const toCam = camPos.clone().sub(worldSurface).normalize();

        // 地球背面遮挡剔除
        if (worldNormal.dot(toCam) < 0.02) continue;

        const scale = m.root.scale.x;
        const tipWorld = worldSurface.clone().addScaledVector(worldNormal, 4.9 * scale);
        const proj = tipWorld.project(camera);
        if (proj.z > 1.0) continue;

        localLabels.push({
          id: m.id,
          city: m.footprint.city,
          order: tripOrderCounter,
          isSelected,
          isHovered,
          opacity: 1.0,
          x: (proj.x * 0.5 + 0.5) * width,
          y: (-proj.y * 0.5 + 0.5) * height,
        });
      }
      return localLabels;
    }

    // 全局浏览模式
    const globalShowAll = this.cityLabelsGlobalMode !== 'none';
    if (!globalShowAll && !hasHighlightFocus && !this.hoveredFootprintId) {
      return [];
    }

    // 同一城市多次到访在全局视图合并为一个城市名标签，避免同城自身重叠
    const cityGroupMap = new Map();
    for (const m of this.markerEntries) {
      if (!m.root.visible) continue;
      if (!this._matchesActiveTimelineFilter(m.footprint)) continue;

      const cKey = this._getCanonicalCityKey(m.footprint) || m.id;
      const isSelected = m.id === this.selectedFootprintId;
      const isHovered = m.id === this.hoveredFootprintId;
      const existing = cityGroupMap.get(cKey);
      if (!existing || isSelected || (isHovered && !existing.isSelected)) {
        cityGroupMap.set(cKey, {
          marker: m,
          cityKey: cKey,
          isSelected: Boolean(existing?.isSelected || isSelected),
          isHovered: Boolean(existing?.isHovered || isHovered),
        });
      }
    }

    const labels = [];
    for (const { marker: m, cityKey, isSelected, isHovered } of cityGroupMap.values()) {
      const isRelated =
        isSelected ||
        isHovered ||
        (this.highlightedCityKeys ? this.highlightedCityKeys.has(cityKey) : false);

      if (!globalShowAll && !isRelated) continue;

      const worldSurface = m.surfacePos.clone().applyMatrix4(this.earthGroup.matrixWorld);
      const worldNormal = worldSurface.clone().normalize();
      const toCam = camPos.clone().sub(worldSurface).normalize();
      const facing = worldNormal.dot(toCam);

      // 背面球体遮挡剔除（边缘带轻微柔和过渡防跳变）
      if (facing < 0.04) continue;
      const limbFade = facing < 0.14 ? (facing - 0.04) / 0.10 : 1.0;

      const scale = m.root.scale.x;
      const tipWorld = worldSurface.clone().addScaledVector(worldNormal, 4.4 * scale);
      const proj = tipWorld.project(camera);
      if (proj.z > 1.0) continue;

      const focusDim = hasHighlightFocus && !isRelated ? 0.24 : 1.0;

      labels.push({
        id: `city-${cityKey}`,
        footprintId: m.id,
        city: m.footprint.city,
        order: null,
        isSelected,
        isHovered,
        opacity: zoomOpacity * limbFade * focusDim,
        x: (proj.x * 0.5 + 0.5) * width,
        y: (-proj.y * 0.5 + 0.5) * height,
      });
    }
    return labels;
  }

  update(elapsed, delta, camera) {
    const camPos = camera.position;
    this.previewRippleMat.uniforms.uTime.value = elapsed;

    // 1. 更新地标自转动画与微距 LOD 自适应缩放
    for (const m of this.markerEntries) {
      if (!m.root.visible) continue;
      m.rippleMat.uniforms.uTime.value = elapsed;

      m.crystal.rotation.y = elapsed * 1.8 + m.phase;
      m.cage.rotation.y = -elapsed * 1.1 + m.phase;
      m.cage.rotation.x = Math.sin(elapsed * 1.4 + m.phase) * 0.35;
      const bob = this.isPlainMode ? 0 : Math.sin(elapsed * 2.4 + m.phase) * 0.22;
      m.crystal.position.y = (this.isPlainMode ? 0.35 : 4.35) + bob;
      m.cage.position.y = 4.35 + bob;

      // 计算相机到该地标的真实世界距离，自动微距缩放以防近距离城市地标粘连重叠
      const worldPos = m.surfacePos.clone().applyMatrix4(this.earthGroup.matrixWorld);
      const dist = camPos.distanceTo(worldPos);
      const isHighlight = m.id === this.selectedFootprintId || m.id === this.hoveredFootprintId;
      let breathMul = 1.0;
      if (m.breathTimer && m.breathTimer > 0) {
        m.breathTimer = Math.max(0, m.breathTimer - delta);
        breathMul = 1.0 + 0.16 * Math.sin((1.0 - m.breathTimer / 1.5) * Math.PI);
      }
      const lodScale = THREE.MathUtils.clamp(Math.pow(dist / 145, 0.78), 0.14, 1.08);
      const finalScale = lodScale * (isHighlight ? 1.24 : 1.0) * breathMul;
      m.root.scale.setScalar(finalScale);
    }

    if (this.hometownBeacon && this.hometownBeacon.visible) {
      this.hometownRippleMat.uniforms.uTime.value = elapsed;
      const worldHome = this.hometownSurfacePos.clone().applyMatrix4(this.earthGroup.matrixWorld);
      const distHome = camPos.distanceTo(worldHome);
      let homeBreath = 1.0;
      if (this.hometownBreathTimer > 0) {
        this.hometownBreathTimer = Math.max(0, this.hometownBreathTimer - delta);
        homeBreath = 1.0 + 0.20 * Math.sin((1.0 - this.hometownBreathTimer / 1.8) * Math.PI);
      }
      const homeLod = THREE.MathUtils.clamp(Math.pow(distHome / 145, 0.78), 0.18, 1.12);
      this.hometownBeacon.scale.setScalar(homeLod * homeBreath);
    }

    // 2. 更新所有流光轨迹着色器时间与泛光交通图像位置
    for (const r of this.routeEntries) {
      if (r.mesh.visible) {
        r.uniforms.uTime.value = elapsed;
        if (r.glyphSprite && r.glyphSprite.visible) {
          const isCurrentPlay = this.activeCarrierState?.legId === r.id;
          const t = isCurrentPlay
            ? THREE.MathUtils.clamp(this.activeCarrierState.progress, 0.002, 0.998)
            : (elapsed * 0.13 + r.phase) % 1.0;
          const pt = r.curve.getPointAt(t);
          r.glyphSprite.position.copy(pt);
          const wp = pt.clone().applyMatrix4(this.earthGroup.matrixWorld);
          const d = camPos.distanceTo(wp);
          const spriteSize = THREE.MathUtils.clamp(d * 0.0155, 0.72, 3.8);
          r.glyphSprite.scale.setScalar(spriteSize);
        }
      }
    }

    // 3. 更新演播期间的高空地面投影光斑（移除随机高频闪烁粒子，保持顺滑无频闪）
    this.groundTracerMat.uniforms.uTime.value = elapsed;
    if (this.activeCarrierState) {
      const entry = this.routeEntries.find((r) => r.id === this.activeCarrierState.legId);
      if (entry && entry.mesh.visible) {
        const t = THREE.MathUtils.clamp(this.activeCarrierState.progress, 0.002, 0.998);
        const pos = entry.curve.getPointAt(t);

        const surfNormal = pos.clone().normalize();
        this.groundTracer.position.copy(surfNormal.clone().multiplyScalar(EARTH_RADIUS + 0.72));
        this.groundTracer.quaternion.setFromUnitVectors(UP_AXIS, surfNormal);
        this.groundTracerMat.uniforms.uColor.value.set(entry.leg.isBeyond ? '#91C5DB' : '#D8BD88');
        this.groundTracer.visible = entry.leg.mode === 'flight';
      } else {
        this.groundTracer.visible = false;
      }
    } else {
      this.groundTracer.visible = false;
    }

    if (this.trailParticles.length > 0) {
      for (const tp of this.trailParticles) {
        this.effectsGroup.remove(tp.mesh);
        tp.mesh.geometry.dispose();
        tp.mat.dispose();
      }
      this.trailParticles = [];
    }

    // 4. 更新到站粒子迸发物理衰减
    for (let i = this.burstSystems.length - 1; i >= 0; i--) {
      const b = this.burstSystems[i];
      b.age += delta;
      if (b.age >= b.maxAge) {
        this.effectsGroup.remove(b.points);
        b.points.geometry.dispose();
        b.points.material.dispose();
        this.burstSystems.splice(i, 1);
        continue;
      }
      const posAttr = b.points.geometry.getAttribute('position');
      for (let p = 0; p < b.velocities.length; p++) {
        const v = b.velocities[p];
        v.multiplyScalar(0.95);
        posAttr.array[p * 3] += v.x * delta;
        posAttr.array[p * 3 + 1] += v.y * delta;
        posAttr.array[p * 3 + 2] += v.z * delta;
      }
      posAttr.needsUpdate = true;
      b.points.material.opacity = 1.0 - b.age / b.maxAge;
    }
  }
}
