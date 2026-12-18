import * as THREE from 'three';
import { EARTH_RADIUS } from '../utils/geo.js';

/**
 * 太空与行星外围炫酷装饰系统：
 * 1. 双层深空彩色视差星云粒子场（3800+ 颗冷暖色恒星）
 * 2. 远景 3D 太阳日冕炫光精灵（与地球昼夜光照方向实时同步）
 * 3. 行星级科技全息星轨陀螺仪刻度环（Orbital Telemetry Rings，进入局部微距模式时自动平滑淡出）
 */
export class CosmosDecor {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.orbitalGroup = new THREE.Group();
    this.starsGroup = new THREE.Group();
    this.ringMaterials = [];
    this.targetRingOpacity = 1.0;
    this.currentRingOpacity = 1.0;
    this.isLocalMode = false;
    this.editionAllowsRings = true;
    this.shootingStars = [];
    this.nextMeteorTimer = 2.0;

    this._buildStarfield();
    this._buildMilkyWayDust();
    this._buildSunCorona();
    this._buildOrbitalRings();

    this.group.add(this.starsGroup);
    this.group.add(this.orbitalGroup);
    this.scene.add(this.group);
  }

  _createRadialGlowTexture(innerHex, midHex) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, '#ffffff');
    g.addColorStop(0.14, innerHex);
    g.addColorStop(0.42, midHex);
    g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  _buildStarfield() {
    const createLayer = (count, minR, maxR, size) => {
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const palette = [
        new THREE.Color('#e0f2fe'),
        new THREE.Color('#bae6fd'),
        new THREE.Color('#fef3c7'),
        new THREE.Color('#c7d2fe'),
        new THREE.Color('#ffffff'),
      ];

      for (let i = 0; i < count; i++) {
        const r = minR + Math.random() * (maxR - minR);
        const u = Math.random();
        const v = Math.random();
        const theta = 2 * Math.PI * u;
        const phi = Math.acos(2 * v - 1);

        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.cos(phi);
        positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

        const c = palette[Math.floor(Math.random() * palette.length)];
        const brightness = 0.55 + Math.random() * 0.45;
        colors[i * 3] = c.r * brightness;
        colors[i * 3 + 1] = c.g * brightness;
        colors[i * 3 + 2] = c.b * brightness;
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const mat = new THREE.PointsMaterial({
        size,
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        sizeAttenuation: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      return new THREE.Points(geom, mat);
    };

    this.innerStars = createLayer(2400, 520, 950, 1.8);
    this.outerStars = createLayer(1500, 950, 1650, 3.1);
    this.starsGroup.add(this.innerStars, this.outerStars);
  }

  _buildMilkyWayDust() {
    // 倾斜 34° 的深空银河微尘带，营造宇宙纪录片纵深感
    const count = 1800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const c1 = new THREE.Color('#38bdf8');
    const c2 = new THREE.Color('#a78bfa');
    const c3 = new THREE.Color('#fef3c7');

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = 780 + Math.random() * 580;
      const spreadY = (Math.random() - 0.5) * 140 * (0.4 + Math.random());
      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = spreadY;
      positions[i * 3 + 2] = Math.sin(angle) * r;

      const mixCol = i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3;
      const b = 0.25 + Math.random() * 0.45;
      colors[i * 3] = mixCol.r * b;
      colors[i * 3 + 1] = mixCol.g * b;
      colors[i * 3 + 2] = mixCol.b * b;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 2.6,
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.milkyWay = new THREE.Points(geom, mat);
    this.milkyWay.rotation.z = THREE.MathUtils.degToRad(34);
    this.milkyWay.rotation.x = THREE.MathUtils.degToRad(18);
    this.starsGroup.add(this.milkyWay);
  }

  _spawnShootingStar() {
    const theta = Math.random() * Math.PI * 2;
    const phi = 0.35 + Math.random() * 2.2;
    const r = 460 + Math.random() * 140;
    const start = new THREE.Vector3(
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi),
      r * Math.sin(phi) * Math.sin(theta)
    );
    const tangent = new THREE.Vector3(Math.random() - 0.5, -0.35 - Math.random() * 0.4, Math.random() - 0.5).normalize();
    const len = 45 + Math.random() * 35;
    const end = start.clone().addScaledVector(tangent, len);

    const geom = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geom, mat);
    this.starsGroup.add(line);
    this.shootingStars.push({ line, mat, tangent, age: 0, maxAge: 1.1 });
  }

  _buildSunCorona() {
    const tex = this._createRadialGlowTexture('rgba(254, 243, 199, 0.92)', 'rgba(56, 189, 248, 0.22)');
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sunSprite = new THREE.Sprite(mat);
    this.sunSprite.scale.set(220, 220, 1);
    this.group.add(this.sunSprite);
  }

  _buildOrbitalRings() {
    // 1. 赤道主全息刻度环
    const r1 = EARTH_RADIUS * 1.28;
    const eqPts = [];
    const segs = 180;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      eqPts.push(new THREE.Vector3(Math.cos(a) * r1, 0, Math.sin(a) * r1));
    }
    const eqGeom = new THREE.BufferGeometry().setFromPoints(eqPts);
    const eqMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.equatorRing = new THREE.Line(eqGeom, eqMat);
    this.ringMaterials.push({ mat: eqMat, baseOpacity: 0.22 });

    // 赤道外圈刻度短线（每 5° 一根，每 30° 加长）
    const tickVerts = [];
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = (deg * Math.PI) / 180;
      const inner = r1 + 0.8;
      const outer = deg % 30 === 0 ? r1 + 4.2 : r1 + 2.1;
      tickVerts.push(
        Math.cos(rad) * inner, 0, Math.sin(rad) * inner,
        Math.cos(rad) * outer, 0, Math.sin(rad) * outer
      );
    }
    const tickGeom = new THREE.BufferGeometry();
    tickGeom.setAttribute('position', new THREE.Float32BufferAttribute(tickVerts, 3));
    const tickMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.tickRing = new THREE.LineSegments(tickGeom, tickMat);
    this.ringMaterials.push({ mat: tickMat, baseOpacity: 0.34 });

    // 2. 倾斜卫星遥测陀螺轨道环
    const r2 = EARTH_RADIUS * 1.42;
    const tiltPts = [];
    for (let i = 0; i < segs; i += 2) {
      const a1 = (i / segs) * Math.PI * 2;
      const a2 = ((i + 1.1) / segs) * Math.PI * 2;
      tiltPts.push(
        new THREE.Vector3(Math.cos(a1) * r2, 0, Math.sin(a1) * r2),
        new THREE.Vector3(Math.cos(a2) * r2, 0, Math.sin(a2) * r2)
      );
    }
    const tiltGeom = new THREE.BufferGeometry().setFromPoints(tiltPts);
    const tiltMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.tiltedRing = new THREE.LineSegments(tiltGeom, tiltMat);
    this.tiltedRing.rotation.x = THREE.MathUtils.degToRad(24);
    this.tiltedRing.rotation.z = THREE.MathUtils.degToRad(-16);
    this.ringMaterials.push({ mat: tiltMat, baseOpacity: 0.16 });

    // 轨道环上的两颗微型遥测卫星光点
    const satGeom = new THREE.OctahedronGeometry(0.95, 0);
    const satMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.9,
    });
    this.satA = new THREE.Mesh(satGeom, satMat);
    this.satB = new THREE.Mesh(satGeom, satMat);
    this.ringMaterials.push({ mat: satMat, baseOpacity: 0.9 });

    this.orbitalGroup.add(this.equatorRing, this.tickRing, this.tiltedRing, this.satA, this.satB);
  }

  setSunDirection(sunDir) {
    if (this.sunSprite) {
      this.sunSprite.position.copy(sunDir).multiplyScalar(780);
    }
  }

  setLocalFocusMode(isLocal) {
    this.isLocalMode = Boolean(isLocal);
    this._syncRingTarget();
  }

  setEditionAllowsRings(allows) {
    this.editionAllowsRings = Boolean(allows);
    this._syncRingTarget();
  }

  _syncRingTarget() {
    this.targetRingOpacity = !this.isLocalMode && this.editionAllowsRings ? 1.0 : 0.0;
  }

  update(elapsed, delta) {
    this.starsGroup.rotation.y = elapsed * 0.006;

    // 静谧流星偶现
    this.nextMeteorTimer -= delta;
    if (this.nextMeteorTimer <= 0) {
      this._spawnShootingStar();
      this.nextMeteorTimer = 4.5 + Math.random() * 6.5;
    }
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const m = this.shootingStars[i];
      m.age += delta;
      if (m.age >= m.maxAge) {
        this.starsGroup.remove(m.line);
        m.line.geometry.dispose();
        m.mat.dispose();
        this.shootingStars.splice(i, 1);
        continue;
      }
      const p = m.age / m.maxAge;
      m.mat.opacity = Math.sin(Math.PI * p) * 0.72;
      m.line.position.addScaledVector(m.tangent, delta * 120);
    }
    this.equatorRing.rotation.y = elapsed * 0.035;
    this.tickRing.rotation.y = -elapsed * 0.022;
    this.tiltedRing.rotation.y = elapsed * 0.048;

    // 遥测卫星沿赤道环与倾斜环巡航
    const r1 = EARTH_RADIUS * 1.28;
    const a1 = elapsed * 0.28;
    this.satA.position.set(Math.cos(a1) * r1, 0, Math.sin(a1) * r1);
    this.satA.rotation.y = elapsed * 2.0;

    const r2 = EARTH_RADIUS * 1.42;
    const a2 = -elapsed * 0.21 + 1.4;
    const localPos = new THREE.Vector3(Math.cos(a2) * r2, 0, Math.sin(a2) * r2);
    localPos.applyEuler(this.tiltedRing.rotation);
    this.satB.position.copy(localPos);
    this.satB.rotation.x = elapsed * 2.0;

    // 平滑淡入/淡出外围全息星轨环
    this.currentRingOpacity += (this.targetRingOpacity - this.currentRingOpacity) * Math.min(1, delta * 5);
    const visible = this.currentRingOpacity > 0.01;
    this.orbitalGroup.visible = visible;
    if (visible) {
      for (const item of this.ringMaterials) {
        item.mat.opacity = item.baseOpacity * this.currentRingOpacity;
      }
    }
  }
}
