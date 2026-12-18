import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  EARTH_RADIUS,
  latLngToVector3,
  vector3ToLatLng,
  slerpUnitVectors,
  computeTripBounds,
  findGeoFeatureAtLatLng,
  resolveCountryInfo,
} from '../utils/geo.js';
import { findNearestCity } from '../data/cities.js';
import { CosmosDecor } from './CosmosDecor.js';
import { EarthModel } from './EarthModel.js';
import { MarkersAndArcs } from './MarkersAndArcs.js';

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * 3D 地球总控引擎：
 * 统筹 WebGL + UnrealBloom 泛光管线、全球地心轨道 <-> 单次行程局部微距沙盘镜头、射线拾取与动态回放跟随
 */
export class GlobeController {
  constructor(canvasContainer, callbacks = {}) {
    this.container = canvasContainer;
    this.callbacks = callbacks;

    this.width = this.container.clientWidth || window.innerWidth;
    this.height = this.container.clientHeight || window.innerHeight;

    this.isLocalTripMode = false;
    this.pickingMode = false;
    this.autoRotatePref = true;
    this.userBloomStrength = 0.92;
    this.currentEdition = 'splendid';

    this.cameraTween = null;
    this.pointerDownPos = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2(-99, -99);

    this._initSceneAndRenderer();
    this._initPostProcessing();
    this._initControls();

    // 组装太空背景、地球本体与足迹轨迹系统
    this.cosmos = new CosmosDecor(this.scene);
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.earthModel = new EarthModel(this.worldGroup);
    this.markersAndArcs = new MarkersAndArcs(this.earthModel.earthGroup);
    this.cosmos.setSunDirection(this.earthModel.sunDir);

    this._bindEvents();
    this.clock = new THREE.Clock();
    this._disposed = false;
    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  _initSceneAndRenderer() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#020611');

    this.camera = new THREE.PerspectiveCamera(45, this.width / this.height, 0.5, 3200);
    // 默认对准东亚与欧亚视角
    const initPos = latLngToVector3(28, 108, 255);
    this.camera.position.copy(initPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // 支持一键截取高清星球足迹海报
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.container.appendChild(this.renderer.domElement);

    const ambient = new THREE.AmbientLight(0xdbeafe, 0.75);
    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
    this.dirLight.position.set(300, 100, 220);
    this.scene.add(ambient, this.dirLight);
  }

  _initPostProcessing() {
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.88, // strength
      0.52, // radius
      0.56  // threshold
    );
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
  }

  _initControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.rotateSpeed = 0.62;
    this.controls.zoomSpeed = 0.85;
    this.controls.enablePan = false;
    this.controls.minDistance = EARTH_RADIUS + 16;
    this.controls.maxDistance = 540;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.42;
  }

  async initGeoData(footprints = []) {
    await this.earthModel.loadGeoBoundaries();
    this.earthModel.updateVisitedCountries(footprints);
  }

  syncData(footprints = [], legs = []) {
    this.earthModel.updateVisitedCountries(footprints);
    this.markersAndArcs.rebuild(footprints, legs);
  }

  setBloomStrength(val) {
    this.userBloomStrength = Number(val);
    this.bloomPass.strength = this.currentEdition === 'splendid' ? this.userBloomStrength : 0.12;
  }

  setEdition(edition) {
    this.currentEdition = edition || 'splendid';
    const isPlain = this.currentEdition === 'physical' || this.currentEdition === 'political';
    this.earthModel.setEdition(this.currentEdition);
    this.cosmos.setEditionAllowsRings(this.currentEdition === 'splendid');
    this.markersAndArcs.setPlainMode(isPlain);
    this.bloomPass.strength = isPlain ? 0.12 : this.userBloomStrength;
  }

  setCloudsVisible(visible) {
    this.earthModel.setCloudsVisible(visible);
  }

  setAutoRotate(enabled) {
    this.autoRotatePref = Boolean(enabled);
    if (!this.isLocalTripMode && !this.pickingMode) {
      this.controls.autoRotate = this.autoRotatePref;
    }
  }

  setSunAngle(deg) {
    this.earthModel.setSunAngleDeg(deg);
    this.cosmos.setSunDirection(this.earthModel.sunDir);
    this.dirLight.position.copy(this.earthModel.sunDir).multiplyScalar(350);
  }

  setPickingMode(enabled) {
    this.pickingMode = Boolean(enabled);
    this.renderer.domElement.style.cursor = enabled ? 'crosshair' : 'grab';
    if (enabled) {
      this.controls.autoRotate = false;
    } else {
      this.markersAndArcs.setPreviewCrosshair(null, null, false);
      if (!this.isLocalTripMode) {
        this.controls.autoRotate = this.autoRotatePref;
      }
    }
  }

  /**
   * 全球视角下平滑飞往某个经纬度站点
   */
  flyToLatLng(lat, lng, distance = 195, duration = 1.15) {
    const targetEnd = this.isLocalTripMode
      ? latLngToVector3(lat, lng, EARTH_RADIUS)
      : new THREE.Vector3(0, 0, 0);

    let camEnd;
    if (this.isLocalTripMode) {
      const normal = latLngToVector3(lat, lng, 1).normalize();
      const worldUp = new THREE.Vector3(0, 1, 0);
      let east = new THREE.Vector3().crossVectors(worldUp, normal);
      if (east.lengthSq() < 1e-5) east.set(1, 0, 0);
      east.normalize();
      const north = new THREE.Vector3().crossVectors(normal, east).normalize();
      const offsetDir = normal.clone().addScaledVector(north, -0.45).normalize();
      const localD = Math.min(distance, Math.max(16, this.camera.position.distanceTo(this.controls.target)));
      camEnd = targetEnd.clone().addScaledVector(offsetDir, localD);
    } else {
      camEnd = latLngToVector3(lat, lng, distance);
    }

    this._startCameraTween(camEnd, targetEnd, duration, !this.isLocalTripMode);
  }

  /**
   * 进入「单次行程局部微距沙盘放大模式」：
   * 1. 隔离隐藏其他行程标记
   * 2. 将 OrbitControls.target 从地心平滑移至该行程地表质心，实现近距立体沙盘旋转
   * 3. 解锁近地微距缩放并淡出外围大型星轨环
   */
  enterLocalTripFocus(tripId, allFootprints, allLegs) {
    const tripStops = allFootprints.filter((f) => f.tripId === tripId);
    if (tripStops.length === 0) return null;

    this.isLocalTripMode = true;
    this.controls.autoRotate = false;
    this.controls.enablePan = true;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 280;

    this.cosmos.setLocalFocusMode(true);
    this.markersAndArcs.setFocusedTrip(tripId, allFootprints, allLegs);

    const bounds = computeTripBounds(tripStops, EARTH_RADIUS);
    if (bounds) {
      this._startCameraTween(bounds.cameraPosition, bounds.surfaceTarget, 1.35, true);
    }
    return bounds;
  }

  /**
   * 退出局部微距模式，平滑复位完整全球轨道视图
   */
  exitLocalTripFocus(allFootprints, allLegs) {
    const currentFocusDir = this.controls.target.lengthSq() > 1
      ? this.controls.target.clone().normalize()
      : this.camera.position.clone().normalize();

    this.isLocalTripMode = false;
    this.controls.enablePan = false;
    this.controls.minDistance = EARTH_RADIUS + 16;
    this.controls.maxDistance = 540;
    this.controls.autoRotate = this.autoRotatePref && !this.pickingMode;

    this.cosmos.setLocalFocusMode(false);
    this.markersAndArcs.clearPlaybackProgress();
    this.markersAndArcs.setFocusedTrip(null, allFootprints, allLegs);

    const globalCamPos = currentFocusDir.multiplyScalar(255);
    this._startCameraTween(globalCamPos, new THREE.Vector3(0, 0, 0), 1.25, true);
  }

  _startCameraTween(camEnd, targetEnd, duration = 1.2, useSphericalArc = true) {
    this.cameraTween = {
      camStart: this.camera.position.clone(),
      camEnd: camEnd.clone(),
      targetStart: this.controls.target.clone(),
      targetEnd: targetEnd.clone(),
      elapsed: 0,
      duration,
      useSphericalArc,
    };
  }

  /**
   * 动态演播时轻柔跟随正在移动的交通工具载体（保持局部沙盘立体倾角，不晕眩）
   */
  followWorldPointSoftly(worldPt, delta) {
    if (!this.isLocalTripMode || this.cameraTween || !worldPt) return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const surfacePt = worldPt.clone().normalize().multiplyScalar(EARTH_RADIUS);
    this.controls.target.lerp(surfacePt, Math.min(1, delta * 2.4));
    this.camera.position.copy(this.controls.target).add(offset);
  }

  /**
   * 导出当前帧 WebGL 图像（供星球海报生成器使用）
   */
  captureCanvasDataURL() {
    this.composer.render();
    return this.renderer.domElement.toDataURL('image/png');
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    this._onResize = () => {
      this.width = this.container.clientWidth || window.innerWidth;
      this.height = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = this.width / this.height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(this.width, this.height);
      this.composer.setSize(this.width, this.height);
    };
    window.addEventListener('resize', this._onResize);

    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      // 用户手动拖动地球时中断进行中的相机飞行补间
      if (this.cameraTween) {
        this.cameraTween = null;
      }
    });

    dom.addEventListener('pointermove', (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._handlePointerHover();
    });

    dom.addEventListener('pointerup', (e) => {
      const moved = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      if (moved > 6) return; // 旋转拖拽不触发点击
      this._handlePointerClick(e);
    });
  }

  _handlePointerHover() {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 1. 优先检测是否悬停在地标上
    if (!this.pickingMode) {
      const hits = this.raycaster.intersectObjects(this.markersAndArcs.getHitMeshes(), false);
      if (hits.length > 0) {
        const fpId = hits[0].object.userData?.footprintId;
        this.markersAndArcs.setHoveredFootprint(fpId);
        this.renderer.domElement.style.cursor = 'pointer';
        return;
      }
      this.markersAndArcs.setHoveredFootprint(null);
      this.renderer.domElement.style.cursor = 'grab';
    }

    // 2. 检测球面交点，实时更新底部经纬度/国家遥测读数与选点准星
    const surfHits = this.raycaster.intersectObject(this.earthModel.earthMesh, false);
    if (surfHits.length > 0) {
      const pt = surfHits[0].point;
      const { lat, lng } = vector3ToLatLng(pt);
      if (this.pickingMode) {
        this.markersAndArcs.setPreviewCrosshair(lat, lng, true);
      }
      if (this.callbacks.onTelemetry) {
        const feat = findGeoFeatureAtLatLng(lat, lng, this.earthModel.worldGeoJson);
        const info = resolveCountryInfo(feat);
        this.callbacks.onTelemetry({ lat, lng, country: info.nameZh });
      }
    } else if (this.pickingMode) {
      this.markersAndArcs.setPreviewCrosshair(null, null, false);
    }
  }

  /**
   * 公共本地逆地理识别：根据经纬度查询全球国家与中国省级边界及最近城市
   */
  reverseGeocodeLocal(lat, lng) {
    const countryFeat = findGeoFeatureAtLatLng(lat, lng, this.earthModel.worldGeoJson);
    const countryInfo = resolveCountryInfo(countryFeat);
    let regionName = '';
    if (countryInfo.nameZh === '中国' && this.earthModel.chinaGeoJson) {
      const provFeat = findGeoFeatureAtLatLng(lat, lng, this.earthModel.chinaGeoJson);
      regionName = provFeat?.properties?.name || '';
    }
    const nearCity = findNearestCity(lat, lng, 160);
    return {
      country: nearCity?.country || (countryInfo.code ? countryInfo.nameZh : ''),
      countryCode: nearCity?.code || countryInfo.code || '',
      region: regionName || nearCity?.region || '',
      suggestedCity: nearCity ? `${nearCity.name}` : regionName || '',
    };
  }

  _handlePointerClick() {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 选点模式：直接在地球球面拾取精确经纬度并逆地理识别国家/省份/最近城市
    if (this.pickingMode) {
      const surfHits = this.raycaster.intersectObject(this.earthModel.earthMesh, false);
      if (surfHits.length > 0) {
        const { lat, lng } = vector3ToLatLng(surfHits[0].point);
        this.markersAndArcs.triggerArrivalBurst(lat, lng, '#fde68a');
        const geoInfo = this.reverseGeocodeLocal(lat, lng);

        if (this.callbacks.onSurfacePick) {
          this.callbacks.onSurfacePick({
            lat,
            lng,
            ...geoInfo,
          });
        }
      }
      return;
    }

    // 常规模式：点击棱晶地标打开对应手账；点击地球空白处触发背景回调
    const hits = this.raycaster.intersectObjects(this.markersAndArcs.getHitMeshes(), false);
    if (hits.length > 0) {
      const fpId = hits[0].object.userData?.footprintId;
      if (fpId && this.callbacks.onMarkerClick) {
        this.callbacks.onMarkerClick(fpId);
      }
    } else if (this.callbacks.onBackgroundClick) {
      this.callbacks.onBackgroundClick();
    }
  }

  _updateCameraTween(delta) {
    if (!this.cameraTween) return;
    const tw = this.cameraTween;
    tw.elapsed += delta;
    const rawT = Math.min(1.0, tw.elapsed / tw.duration);
    const t = easeInOutCubic(rawT);

    this.controls.target.lerpVectors(tw.targetStart, tw.targetEnd, t);

    if (tw.useSphericalArc) {
      // 沿球面弧线平滑飞行，防止穿过地球内部
      const uStart = tw.camStart.clone().normalize();
      const uEnd = tw.camEnd.clone().normalize();
      const rStart = tw.camStart.length();
      const rEnd = tw.camEnd.length();
      const dir = slerpUnitVectors(uStart, uEnd, t);
      // 中途微抬高度，制造电影俯冲落地镜头感
      const arcBoost = Math.sin(Math.PI * t) * Math.min(28, Math.abs(rStart - rEnd) * 0.22);
      const r = THREE.MathUtils.lerp(rStart, rEnd, t) + arcBoost;
      this.camera.position.copy(dir.multiplyScalar(Math.max(EARTH_RADIUS + 4.5, r)));
    } else {
      this.camera.position.lerpVectors(tw.camStart, tw.camEnd, t);
    }

    if (rawT >= 1.0) {
      this.cameraTween = null;
    }
  }

  _enforceSurfaceClearance() {
    const minRadius = EARTH_RADIUS + 4.2;
    if (this.camera.position.length() < minRadius) {
      this.camera.position.setLength(minRadius);
    }
  }

  _animate() {
    if (this._disposed) return;
    requestAnimationFrame(this._animate);

    const delta = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.getElapsedTime();

    this._updateCameraTween(delta);
    this.controls.update();
    this._enforceSurfaceClearance();

    const distToSurface = Math.max(1, this.camera.position.length() - EARTH_RADIUS);
    this.cosmos.update(elapsed, delta);
    this.earthModel.update(elapsed, delta, distToSurface, this.isLocalTripMode);
    this.markersAndArcs.update(elapsed, delta, this.camera);

    // 通知外部 UI 层同步更新动态交通载体与局部城市悬浮标签
    if (this.callbacks.onFrameOverlay) {
      const carrier = this.markersAndArcs.getCarrierScreenOverlay(
        this.camera,
        this.width,
        this.height
      );
      const labels = this.markersAndArcs.getVisibleLabelsOverlay(
        this.camera,
        this.width,
        this.height,
        this.isLocalTripMode
      );
      this.callbacks.onFrameOverlay({ carrier, labels, delta });
    }

    this.composer.render();
  }
}
