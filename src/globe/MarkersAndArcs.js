import * as THREE from 'three';
import {
  EARTH_RADIUS,
  TRANSPORT_MODES,
  latLngToVector3,
  generateRoutePoints,
  computeTripBounds,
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

    this.focusedTripId = null;
    this.selectedFootprintId = null;
    this.hoveredFootprintId = null;
    this.timelineYear = null;
    this.isPlainMode = false;
    this.lastFootprints = [];
    this.lastLegs = [];
    this.activeCarrierState = null;

    this._buildPreviewCrosshair();
    this._buildGroundTracer();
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

  _clearRoutes() {
    for (const r of this.routeEntries) {
      this.routesGroup.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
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
      uOpacity: { value: this.isPlainMode ? 0.85 : 0.92 },
      uPulseFreq: { value: modeCfg.pulseFreq },
      uDashRatio: { value: modeCfg.dashRatio },
      uHighlight: { value: 1.05 },
      uIsBeyond: { value: leg.isBeyond ? 1.0 : 0.0 },
      uPlainMode: { value: this.isPlainMode ? 1.0 : 0.0 },
      uYearFade: { value: 1.0 },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: ROUTE_TUBE_VERTEX,
      fragmentShader: ROUTE_TUBE_FRAGMENT,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: this.isPlainMode ? THREE.NormalBlending : THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(geom, mat);
    this.routesGroup.add(mesh);

    this.routeEntries.push({
      id: leg.id,
      leg,
      mesh,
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

  _applyFocusVisibility() {
    const hasFocus = Boolean(this.focusedTripId);
    const targetYear = this.timelineYear;

    for (const m of this.markerEntries) {
      const year = parseInt((m.footprint.date || '').slice(0, 4), 10);
      const isTargetYear = !targetYear || year === targetYear;
      const inTrip = !hasFocus || m.footprint.tripId === this.focusedTripId;
      const isSelected = m.id === this.selectedFootprintId;
      m.root.visible = inTrip;
      if (inTrip) {
        const yearFade = isTargetYear ? 1.0 : 0.15;
        const isBeyond = m.footprint.shoreType === 'beyond' || m.footprint.status === 'beyond' || m.footprint.status === 'upcoming';
        m.crystalMat.color.set(isSelected ? '#E8E6E1' : isBeyond ? '#91C5DB' : '#D8BD88');
        m.crystalMat.opacity = (this.isPlainMode ? 0.9 : isBeyond ? 0.92 : 0.98) * yearFade;
        m.rippleMat.uniforms.uColor.value.set(isSelected ? '#E8E6E1' : isBeyond ? '#91C5DB' : '#D8BD88');
        m.rippleMat.uniforms.uYearFade.value = yearFade;
        m.beamMat.opacity = (isSelected ? 0.88 : isBeyond ? 0.42 : 0.56) * yearFade;
        m.cageMat.opacity = (isBeyond ? 0.62 : 0.52) * yearFade;
      }
    }

    for (const r of this.routeEntries) {
      const year = parseInt((r.leg.date || '').slice(0, 4), 10);
      const isTargetYear = !targetYear || year === targetYear;
      const inTrip = !hasFocus || r.leg.tripId === this.focusedTripId;
      r.mesh.visible = inTrip;
      r.uniforms.uOpacity.value = inTrip ? (this.isPlainMode ? 0.85 : 0.95) : 0.0;
      r.uniforms.uYearFade.value = isTargetYear ? 1.0 : 0.14;
      r.uniforms.uHighlight.value = hasFocus && inTrip ? 1.25 : 1.05;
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
    this.markersGroup.visible = Boolean(visible);
    this.routesGroup.visible = Boolean(visible);
    this.effectsGroup.visible = Boolean(visible);
  }

  getHitMeshes() {
    if (!this.markersGroup.visible) return [];
    return this.markerEntries.filter((m) => m.root.visible).map((m) => m.hitMesh);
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

  /**
   * 获取局部聚焦模式或选中/悬停状态下的城市 3D 锚点屏幕标签坐标
   */
  getVisibleLabelsOverlay(camera, width, height, isLocalMode) {
    const labels = [];
    const camPos = camera.position;

    let tripOrderCounter = 0;
    for (const m of this.markerEntries) {
      if (!m.root.visible) continue;
      const isSelected = m.id === this.selectedFootprintId;
      const isHovered = m.id === this.hoveredFootprintId;

      if (!isLocalMode && !isSelected && !isHovered) continue;
      if (isLocalMode) tripOrderCounter++;

      const worldSurface = m.surfacePos.clone().applyMatrix4(this.earthGroup.matrixWorld);
      const worldNormal = worldSurface.clone().normalize();
      const toCam = camPos.clone().sub(worldSurface).normalize();

      // 背面遮挡剔除
      if (worldNormal.dot(toCam) < -0.05) continue;

      const scale = m.root.scale.x;
      const tipWorld = worldSurface.clone().addScaledVector(worldNormal, 4.9 * scale);
      const proj = tipWorld.project(camera);
      if (proj.z > 1.0) continue;

      labels.push({
        id: m.id,
        city: m.footprint.city,
        order: isLocalMode ? tripOrderCounter : null,
        isSelected,
        isHovered,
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
      const lodScale = THREE.MathUtils.clamp(Math.pow(dist / 145, 0.78), 0.14, 1.08);
      const finalScale = lodScale * (isHighlight ? 1.24 : 1.0);
      m.root.scale.setScalar(finalScale);
    }

    // 2. 更新所有流光轨迹着色器时间
    for (const r of this.routeEntries) {
      if (r.mesh.visible) {
        r.uniforms.uTime.value = elapsed;
      }
    }

    // 3. 更新演播期间的星尘拖尾粒子与高空地面投影光斑
    this.groundTracerMat.uniforms.uTime.value = elapsed;
    if (this.activeCarrierState) {
      const entry = this.routeEntries.find((r) => r.id === this.activeCarrierState.legId);
      if (entry && entry.mesh.visible) {
        const t = THREE.MathUtils.clamp(this.activeCarrierState.progress, 0.002, 0.998);
        const pos = entry.curve.getPointAt(t);

        // 地面投影光斑：当移动物体位于高空时，同步贴地投影引导光环
        const surfNormal = pos.clone().normalize();
        this.groundTracer.position.copy(surfNormal.clone().multiplyScalar(EARTH_RADIUS + 0.16));
        this.groundTracer.quaternion.setFromUnitVectors(UP_AXIS, surfNormal);
        this.groundTracerMat.uniforms.uColor.value.set(entry.leg.isBeyond ? '#91C5DB' : '#D8BD88');
        this.groundTracer.visible = entry.leg.mode === 'flight';

        // 生成柔和星尘拖尾粒子（低频克制微光，防止触发 Bloom 泛光频闪）
        if (Math.random() < 0.34) {
          const pGeom = new THREE.SphereGeometry(0.10, 6, 6);
          const pMat = new THREE.MeshBasicMaterial({
            color: entry.leg.isBeyond ? 0x91c5db : 0xd8bd88,
            transparent: true,
            opacity: 0.38,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
          const pm = new THREE.Mesh(pGeom, pMat);
          pm.position.copy(pos).add(
            new THREE.Vector3(
              (Math.random() - 0.5) * 0.16,
              (Math.random() - 0.5) * 0.16,
              (Math.random() - 0.5) * 0.16
            )
          );
          this.effectsGroup.add(pm);
          this.trailParticles.push({ mesh: pm, mat: pMat, age: 0, maxAge: 0.9 });
        }
      } else {
        this.groundTracer.visible = false;
      }
    } else {
      this.groundTracer.visible = false;
    }

    for (let i = this.trailParticles.length - 1; i >= 0; i--) {
      const tp = this.trailParticles[i];
      tp.age += delta;
      if (tp.age >= tp.maxAge) {
        this.effectsGroup.remove(tp.mesh);
        tp.mesh.geometry.dispose();
        tp.mat.dispose();
        this.trailParticles.splice(i, 1);
        continue;
      }
      const p = tp.age / tp.maxAge;
      tp.mat.opacity = (1.0 - p) * 0.72;
      tp.mesh.scale.setScalar(1.0 - p * 0.65);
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
