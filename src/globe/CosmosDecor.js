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

    // 远景彩蛋（A Pale Blue Dot）按需延迟初始化资源
    this.galaxyMesh = null;
    this.galaxyMat = null;
    this.moonGroup = null;
    this.moonMesh = null;
    this.moonUniforms = null;
    this.moonOrbitRing = null;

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

    this.innerStars = createLayer(2000, 3600, 5200, 2.2);
    this.outerStars = createLayer(850, 5200, 7400, 3.6);
    this.brightStars = createLayer(120, 4200, 6600, 5.2);
    this.starsGroup.add(this.innerStars, this.outerStars, this.brightStars);
  }

  _buildMilkyWayDust() {
    // 低亮度、低饱和度的真实风格银道微尘（远景时半径足够包裹相机）
    const count = 1400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const c1 = new THREE.Color('#8eaac7');
    const c2 = new THREE.Color('#b6b2c7');
    const c3 = new THREE.Color('#d8cfbe');

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = 4600 + Math.random() * 1800;
      const spreadY = (Math.random() - 0.5) * 620 * (0.4 + Math.random());
      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = spreadY;
      positions[i * 3 + 2] = Math.sin(angle) * r;

      const mixCol = i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3;
      const b = 0.20 + Math.random() * 0.30;
      colors[i * 3] = mixCol.r * b;
      colors[i * 3 + 1] = mixCol.g * b;
      colors[i * 3 + 2] = mixCol.b * b;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 6.0,
      vertexColors: true,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.milkyWay = new THREE.Points(geom, mat);
    this.milkyWay.rotation.z = THREE.MathUtils.degToRad(34);
    this.milkyWay.rotation.x = THREE.MathUtils.degToRad(18);
    this.starsGroup.add(this.milkyWay);
  }

  /**
   * 仅在进入远景第三阶段 (> 600) 时按需生成低饱和真实感银河背景天球
   */
  _ensureDeepGalaxy() {
    if (this.galaxyMesh) return;
    const geom = new THREE.SphereGeometry(7800, 40, 24);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#020408';
    ctx.fillRect(0, 0, 512, 256);

    // 柔和倾斜低饱和银心微光带（严禁浓重彩色星云）
    const grad = ctx.createLinearGradient(0, 72, 0, 184);
    grad.addColorStop(0.0, 'rgba(10, 16, 28, 0)');
    grad.addColorStop(0.35, 'rgba(72, 86, 114, 0.22)');
    grad.addColorStop(0.5, 'rgba(128, 134, 152, 0.32)');
    grad.addColorStop(0.65, 'rgba(68, 82, 110, 0.20)');
    grad.addColorStop(1.0, 'rgba(10, 16, 28, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 68, 512, 120);

    // 细微尘埃星云斑驳
    for (let i = 0; i < 650; i++) {
      const x = Math.random() * 512;
      const y = 96 + (Math.random() - 0.5) * 64;
      const alpha = 0.04 + Math.random() * 0.14;
      ctx.fillStyle = `rgba(210, 218, 232, ${alpha.toFixed(2)})`;
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.galaxyMat = new THREE.MeshBasicMaterial({
      map: tex,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.galaxyMesh = new THREE.Mesh(geom, this.galaxyMat);
    this.galaxyMesh.rotation.z = THREE.MathUtils.degToRad(34);
    this.galaxyMesh.rotation.x = THREE.MathUtils.degToRad(18);
    this.galaxyMesh.visible = false;
    this.scene.add(this.galaxyMesh);
  }

  /**
   * 仅在接近远景第四阶段 (> 1050) 时按需实例化月球（含程序化月海纹理与月相照明）
   */
  _ensureMoon() {
    if (this.moonGroup) return;
    this.moonGroup = new THREE.Group();
    const geom = new THREE.SphereGeometry(14.5, 36, 28); // 展示比例尺寸，真实月径约为地球 0.27 倍
    this.moonUniforms = {
      uSunDir: { value: new THREE.Vector3(1, 0.2, 0.6).normalize() },
      uOpacity: { value: 0.0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.moonUniforms,
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        void main() {
          vPos = position;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform float uOpacity;
        varying vec3 vNormal;
        varying vec3 vPos;
        void main() {
          vec3 N = normalize(vNormal);
          float maria = 0.5 + 0.5 * sin(vPos.x * 0.24) * cos(vPos.y * 0.28 + vPos.z * 0.19);
          vec3 albedo = mix(vec3(0.46, 0.47, 0.50), vec3(0.76, 0.77, 0.79), smoothstep(0.25, 0.78, maria));
          float diff = max(dot(N, normalize(uSunDir)), 0.0);
          vec3 col = albedo * (0.04 + 0.96 * diff);
          gl_FragColor = vec4(col, uOpacity);
        }
      `,
      transparent: true,
    });
    this.moonMesh = new THREE.Mesh(geom, mat);

    // 极细月道虚线（展示比例：340 半径）
    const orbitPts = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      orbitPts.push(new THREE.Vector3(Math.cos(a) * 340, 0, Math.sin(a) * 340));
    }
    const orbitGeom = new THREE.BufferGeometry().setFromPoints(orbitPts);
    this.moonOrbitMat = new THREE.LineBasicMaterial({
      color: 0x969ea9,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.moonOrbitRing = new THREE.Line(orbitGeom, this.moonOrbitMat);
    this.moonGroup.rotation.z = THREE.MathUtils.degToRad(5.1); // 黄白交角 ~5.1°
    this.moonGroup.add(this.moonMesh, this.moonOrbitRing);
    this.moonGroup.visible = false;
    this.scene.add(this.moonGroup);
  }

  updateDeepSpaceView(camDist, sunDir, moonState, elapsed) {
    // 1. 银河随远景第三阶段 (560 -> 1100) 缓慢显现
    const galaxyTarget = THREE.MathUtils.clamp((camDist - 560) / 520, 0, 1);
    if (galaxyTarget > 0.02) {
      this._ensureDeepGalaxy();
      this.galaxyMesh.visible = true;
      this.galaxyMat.opacity = galaxyTarget * 0.72;
    } else if (this.galaxyMesh) {
      this.galaxyMesh.visible = false;
    }

    // 2. 月球随远景第四阶段 (1050 -> 1500) 渐现并随真实日期月相绕地公转
    const moonTarget = THREE.MathUtils.clamp((camDist - 1050) / 450, 0, 1);
    if (moonTarget > 0.02) {
      this._ensureMoon();
      this.moonGroup.visible = true;
      this.moonUniforms.uSunDir.value.copy(sunDir);
      this.moonUniforms.uOpacity.value = moonTarget;
      this.moonOrbitMat.opacity = moonTarget * 0.14;

      // 基于真实太阳方向与当前日期月相角定位月球方位，保障照明与月相一致
      const sunAzimuth = Math.atan2(sunDir.z, sunDir.x);
      const angle = sunAzimuth + Math.PI + (moonState?.orbitAngleRad || 0) + elapsed * 0.012;
      this.moonMesh.position.set(Math.cos(angle) * 340, 0, Math.sin(angle) * 340);
    } else if (this.moonGroup) {
      this.moonGroup.visible = false;
    }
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
    const tex = this._createRadialGlowTexture('rgba(254, 232, 185, 0.95)', 'rgba(245, 166, 85, 0.26)');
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
      color: 0x91c5db,
      transparent: true,
      opacity: 0.10,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.equatorRing = new THREE.Line(eqGeom, eqMat);
    this.ringMaterials.push({ mat: eqMat, baseOpacity: 0.10 });

    // 精简辅助刻度：仅保留 4 个象限的极简定位短刻度
    const tickVerts = [];
    for (let deg = 0; deg < 360; deg += 90) {
      const rad = (deg * Math.PI) / 180;
      const inner = r1 + 0.8;
      const outer = r1 + 3.2;
      tickVerts.push(
        Math.cos(rad) * inner, 0, Math.sin(rad) * inner,
        Math.cos(rad) * outer, 0, Math.sin(rad) * outer
      );
    }
    const tickGeom = new THREE.BufferGeometry();
    tickGeom.setAttribute('position', new THREE.Float32BufferAttribute(tickVerts, 3));
    const tickMat = new THREE.LineBasicMaterial({
      color: 0x91c5db,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.tickRing = new THREE.LineSegments(tickGeom, tickMat);
    this.ringMaterials.push({ mat: tickMat, baseOpacity: 0.16 });

    // 2. 倾斜极细轨道环
    const r2 = EARTH_RADIUS * 1.42;
    const tiltPts = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      tiltPts.push(new THREE.Vector3(Math.cos(a) * r2, 0, Math.sin(a) * r2));
    }
    const tiltGeom = new THREE.BufferGeometry().setFromPoints(tiltPts);
    const tiltMat = new THREE.LineBasicMaterial({
      color: 0x91c5db,
      transparent: true,
      opacity: 0.06,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.tiltedRing = new THREE.Line(tiltGeom, tiltMat);
    this.tiltedRing.rotation.x = THREE.MathUtils.degToRad(24);
    this.tiltedRing.rotation.z = THREE.MathUtils.degToRad(-16);
    this.ringMaterials.push({ mat: tiltMat, baseOpacity: 0.06 });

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
      this.sunSprite.position.copy(sunDir).multiplyScalar(4200);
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
