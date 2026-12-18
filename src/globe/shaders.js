/**
 * 无尽的彼岸 · Endless Shores 自定义 GLSL 着色器集合
 * 1. 华丽(Splendid) / 自然地理(Physical) / 行政区划(Political) 三版地球表面 Shader
 *    - 挂载 2K 地形法线贴图（山脉立体浮雕）
 *    - 晨昏线瑞利散射霞光（暖金 -> 微紫红 -> 深空蓝）
 *    - 夜半球城市灯火微闪烁
 * 2. 双层 Fresnel 大气散射边缘辉光 Shader
 * 3. 南北极动态流动极光（Aurora）Shader
 * 4. 此岸(暖金白微光) / 彼岸(冰蓝呼吸虚线) 动态生长轨迹 Shader
 * 5. 五态地面波纹 & 重复造访同心圆（visitCount）Shader
 */

export const EARTH_SURFACE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const EARTH_SURFACE_FRAGMENT = /* glsl */ `
  uniform sampler2D uDayMap;
  uniform sampler2D uNightMap;
  uniform sampler2D uSpecMap;
  uniform sampler2D uNormalMap;
  uniform vec3 uSunDir;
  uniform float uPhysicalMix;  // 1.0 = 纯粹自然地理版
  uniform float uPoliticalMix; // 1.0 = 克制行政区划图鉴版
  uniform float uZoomDetail;   // 0.0 远景 -> 1.0 近地放大（叠加微地形与 0.5° 经纬细网格）
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  // 在球面切空间中应用法线贴图 + 放大高频微地形细节扰动
  vec3 perturbBallNormal(vec3 N, vec2 uv, float zoomDetail, float landMask) {
    vec3 mapN = texture2D(uNormalMap, uv).xyz * 2.0 - 1.0;
    float microRidge = sin(uv.x * 1600.0 + sin(uv.y * 900.0) * 2.0) * cos(uv.y * 1100.0);
    float microBoost = zoomDetail * landMask * 0.24;
    mapN.xy = mapN.xy * (0.68 + zoomDetail * 0.35) + vec2(microRidge, -microRidge) * microBoost;
    vec3 up = abs(N.y) < 0.999 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 T = normalize(cross(up, N));
    vec3 B = cross(N, T);
    return normalize(T * mapN.x + B * mapN.y + N * mapN.z);
  }

  void main() {
    vec3 baseN = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);

    vec3 dayTex = texture2D(uDayMap, vUv).rgb;
    vec3 nightTex = texture2D(uNightMap, vUv).rgb;
    float oceanMask = texture2D(uSpecMap, vUv).r;
    float landMask = clamp(1.0 - oceanMask * 0.85, 0.0, 1.0);
    vec3 N = perturbBallNormal(baseN, vUv, uZoomDetail, landMask);

    // 放大时对陆地纹理做轻度微地形明暗锐化，消除 2K 贴图近看柔和感
    float microTex = sin(vUv.x * 1800.0) * cos(vUv.y * 900.0) * 0.035 * uZoomDetail * landMask;
    dayTex = clamp(dayTex + vec3(microTex), 0.0, 1.0);

    // 1. 华丽版 (Splendid)：昼夜晨昏 + 山脉法线浮雕 + 瑞利散射霞光 + 闪烁城市万家灯火
    float ndotl = dot(N, L);
    float baseNdotL = dot(baseN, L);
    float dayFactor = smoothstep(-0.18, 0.25, baseNdotL);
    float twilight = exp(-pow((baseNdotL + 0.01) * 5.0, 2.0));

    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 46.0) * oceanMask * dayFactor;
    vec3 specColor = vec3(0.65, 0.86, 1.0) * spec * 0.72;

    vec3 splendidDay = dayTex * (0.26 + 0.92 * max(ndotl, 0.0)) + specColor;
    // 晨昏线琥珀金 -> 玫瑰紫瑞利散射过渡霞光
    splendidDay += mix(vec3(0.98, 0.48, 0.16), vec3(0.56, 0.28, 0.76), smoothstep(-0.08, 0.12, baseNdotL)) * twilight * 0.28;

    // 夜半球城市灯火微闪烁（模拟人类灯火宝石感）
    float twinkle = 0.92 + 0.08 * sin(uTime * 2.2 + vUv.x * 160.0 + vUv.y * 95.0);
    vec3 nightBase = dayTex * vec3(0.04, 0.075, 0.15);
    vec3 cityLights = pow(nightTex, vec3(1.1)) * vec3(1.65, 1.15, 0.56) * 1.55 * twinkle;
    vec3 splendidNight = nightBase + cityLights * (1.0 - dayFactor * 0.86);

    vec3 splendidCol = mix(splendidNight, splendidDay, dayFactor);
    splendidCol += cityLights * (1.0 - smoothstep(-0.08, 0.34, baseNdotL)) * 0.45;

    // 2. 自然地理版 (Physical)：柔和全域自然日光，山脉法线立体凹凸与海洋真实高光清晰可见
    float physLight = 0.48 + 0.62 * max(ndotl, 0.0);
    float physSpec = pow(max(dot(N, H), 0.0), 34.0) * oceanMask;
    vec3 physicalCol = dayTex * physLight + vec3(0.62, 0.84, 1.0) * physSpec * 0.55;

    // 3. 行政区划版 (Political)：克制深邃的暗石板海陆底色 + 精密经纬刻度，突出 177 国与 35 省区边界
    float lum = dot(dayTex, vec3(0.299, 0.587, 0.114));
    vec3 polOcean = vec3(0.025, 0.05, 0.105);
    vec3 polLand = mix(vec3(0.065, 0.115, 0.185), vec3(0.11, 0.18, 0.27), clamp(lum * 1.4, 0.0, 1.0));
    float latLines = smoothstep(0.975, 0.999, abs(sin(vUv.y * 3.14159265 * 18.0)));
    float lonLines = smoothstep(0.982, 0.999, abs(sin(vUv.x * 3.14159265 * 36.0)));
    vec3 politicalCol = mix(polOcean, polLand, landMask) * (0.82 + 0.22 * max(ndotl, 0.0));
    politicalCol += vec3(0.18, 0.42, 0.68) * (latLines + lonLines) * 0.28;

    // 三版本平滑插值混合
    vec3 col = mix(splendidCol, physicalCol, clamp(uPhysicalMix, 0.0, 1.0));
    col = mix(col, politicalCol, clamp(uPoliticalMix, 0.0, 1.0));

    // 近距离放大时平滑浮现 0.5° 精密经纬细网格 (180°/0.5°=360, 360°/0.5°=720)
    if (uZoomDetail > 0.02) {
      float latHalfDeg = smoothstep(0.986, 0.9995, abs(sin(vUv.y * 3.14159265 * 360.0)));
      float lonHalfDeg = smoothstep(0.988, 0.9995, abs(sin(vUv.x * 3.14159265 * 720.0)));
      float fineGrid = max(latHalfDeg, lonHalfDeg) * uZoomDetail;
      float gridAlpha = mix(0.18, 0.07, uPhysicalMix);
      col += vec3(0.45, 0.78, 0.98) * fineGrid * gridAlpha;
    }

    // 球体边缘菲涅尔蓝调大气薄雾
    float rim = 1.0 - max(dot(baseN, V), 0.0);
    float rimPower = mix(3.1, 3.6, uPoliticalMix);
    vec3 innerAtmos = vec3(0.22, 0.64, 0.98) * pow(rim, rimPower) * mix(0.42, 0.22, uPoliticalMix);

    gl_FragColor = vec4(col + innerAtmos, 1.0);
  }
`;

export const ATMOSPHERE_VERTEX = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const ATMOSPHERE_FRAGMENT = /* glsl */ `
  uniform vec3 uGlowColor;
  uniform vec3 uSunDir;
  uniform float uStrength;
  uniform float uRimPower;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float viewDot = dot(N, V);
    float rim = clamp(0.60 + viewDot, 0.0, 1.0);
    float glow = pow(rim, uRimPower);

    float sunTint = 0.52 + 0.48 * smoothstep(-0.5, 0.85, dot(-N, normalize(uSunDir)));
    vec3 col = mix(vec3(0.08, 0.34, 0.82), uGlowColor, sunTint);
    gl_FragColor = vec4(col * glow * uStrength, glow * uStrength);
  }
`;

export const AURORA_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vLocalPos = normalize(position);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const AURORA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;

  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    if (uIntensity <= 0.005) discard;
    float absLat = abs(vLocalPos.y);
    float polarBand = smoothstep(0.84, 0.92, absLat) * (1.0 - smoothstep(0.96, 0.996, absLat));
    if (polarBand < 0.005) discard;

    float angle = atan(vLocalPos.z, vLocalPos.x);
    float wave1 = sin(angle * 7.0 + uTime * 0.75 + sin(angle * 3.0 - uTime * 0.4) * 1.6);
    float wave2 = sin(angle * 13.0 - uTime * 1.15 + cos(absLat * 24.0) * 2.0);
    float curtain = smoothstep(-0.2, 0.95, 0.55 * wave1 + 0.45 * wave2);

    vec3 greenCyan = vec3(0.15, 0.95, 0.72);
    vec3 violetBlue = vec3(0.42, 0.45, 1.0);
    vec3 auroraCol = mix(greenCyan, violetBlue, 0.5 + 0.5 * sin(angle * 4.0 + uTime * 0.5));

    vec3 V = normalize(cameraPosition - vWorldPos);
    float limbFade = 0.35 + 0.65 * abs(dot(normalize(vWorldNormal), V));

    float alpha = polarBand * curtain * limbFade * uIntensity;
    gl_FragColor = vec4(auroraCol * alpha * 1.45, alpha);
  }
`;

export const ROUTE_TUBE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const ROUTE_TUBE_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uPulseFreq;
  uniform float uDashRatio;
  uniform float uHighlight;
  uniform float uIsBeyond;   // 0.0: 此岸(温暖金白), 1.0: 彼岸(冰蓝)
  uniform float uPlainMode;  // 1.0: 自然/行政版扁平朴素制图细线（关闭强泛光与脉冲）
  uniform float uYearFade;   // 1.0: 当年高亮, 0.15: 非当年淡化背景

  varying vec2 vUv;

  void main() {
    if (vUv.x > uProgress || uProgress <= 0.0005) discard;

    // 华丽版配色
    vec3 thisTail = vec3(0.95, 0.74, 0.28);
    vec3 thisCore = vec3(1.0, 0.96, 0.84);
    vec3 beyondTail = vec3(0.22, 0.74, 0.98);
    vec3 beyondCore = vec3(0.84, 0.95, 1.0);

    // 朴素制图版配色（低饱和哑光细线）
    vec3 plainThis = vec3(0.90, 0.78, 0.52);
    vec3 plainBeyond = vec3(0.48, 0.76, 0.92);

    vec3 tailColor = mix(thisTail, beyondTail, uIsBeyond);
    vec3 coreColor = mix(thisCore, beyondCore, uIsBeyond);

    float radialCore = 0.55 + 0.45 * abs(sin(vUv.y * 3.14159265));
    float freq = mix(uPulseFreq, max(16.0, uPulseFreq), uIsBeyond);
    float dash = mix(uDashRatio, 0.42, uIsBeyond);
    float dashWave = fract(vUv.x * freq - uTime * 0.85 * (1.0 - uPlainMode));
    float patternMask = mix(mix(0.35, 0.06, uIsBeyond), 1.0, step(1.0 - dash, dashWave));

    float streamFlow = pow(fract(vUv.x * 2.0 - uTime * 0.62), 4.0) * 0.85 * (1.0 - uPlainMode);
    float distToHead = uProgress - vUv.x;
    float cometHead = uProgress < 0.999 ? exp(-distToHead * 32.0) * 2.2 * (1.0 - uPlainMode * 0.8) : 0.0;

    vec3 vividCol = mix(tailColor, coreColor, radialCore * 0.65 + streamFlow * 0.45);
    vividCol = vividCol * (0.76 + 0.52 * streamFlow) * uHighlight + coreColor * cometHead;

    vec3 plainCol = mix(plainThis, plainBeyond, uIsBeyond);
    float plainPattern = uIsBeyond > 0.5 ? step(0.45, fract(vUv.x * 26.0)) : 1.0;

    vec3 finalCol = mix(vividCol, plainCol, uPlainMode);
    float finalPattern = mix(patternMask, plainPattern, uPlainMode);

    float endSoft = smoothstep(0.0, 0.02, vUv.x);
    float baseAlpha = mix(uOpacity, uOpacity * 0.76, uIsBeyond);
    float alpha = baseAlpha * finalPattern * endSoft * uYearFade * mix(clamp(0.68 + streamFlow * 0.35 + cometHead, 0.0, 1.0), 0.78, uPlainMode);

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

export const SONAR_RIPPLE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SONAR_RIPPLE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform float uRingCount;   // 重复造访同心圆数量 (1.0 ~ 5.0)
  uniform float uSlowExpand;  // 1.0 = 即将出发缓慢扩散光环
  uniform float uPlainMode;   // 1.0 = 扁平朴素制图（关闭脉冲，仅保留克制静态圆点/同心环）
  uniform float uYearFade;    // 1.0 = 当年高亮, 0.15 = 非当年淡化

  varying vec2 vUv;

  void main() {
    float d = length(vUv - vec2(0.5)) * 2.0;
    if (d > 1.0) discard;

    float speed = mix(0.62, 0.28, uSlowExpand);
    float t1 = fract(uTime * speed + uPhase);
    float t2 = fract(uTime * speed + uPhase + 0.5);

    float ring1 = smoothstep(0.09, 0.0, abs(d - t1)) * (1.0 - t1) * (1.0 - uPlainMode);
    float ring2 = smoothstep(0.08, 0.0, abs(d - t2)) * (1.0 - t2) * (1.0 - uPlainMode);
    float centerDot = smoothstep(0.22, 0.05, d) * mix(0.68, 0.9, uPlainMode);

    // 重复造访：绘制随次数增加的静态精密同心细圆环
    float concentric = 0.0;
    if (uRingCount > 1.5) {
      float rings = min(5.0, floor(uRingCount));
      for (int i = 1; i <= 5; i++) {
        if (float(i) <= rings) {
          float rad = 0.22 + float(i) * 0.14;
          concentric += smoothstep(0.025, 0.0, abs(d - rad)) * mix(0.55, 0.42, uPlainMode);
        }
      }
    }

    float intensity = (ring1 + ring2 * 0.8 + centerDot + concentric) * uOpacity * uYearFade;
    if (intensity < 0.01) discard;

    vec3 outCol = uColor * mix(1.2 + ring1 + concentric * 0.6, 0.95, uPlainMode);
    gl_FragColor = vec4(outCol, clamp(intensity, 0.0, 1.0));
  }
`;
