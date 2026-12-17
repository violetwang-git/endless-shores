/**
 * TerraTrace 自定义 GLSL 着色器集合
 * 包含：
 * 1. 写实卫星 × 科技全息双融合昼夜地表 Shader
 * 2. Fresnel 行星大气散射边缘辉光 Shader
 * 3. 南北极动态流动极光（Aurora Borealis/Australis）Shader
 * 4. 统一冰青白流光轨迹动态生长（uProgress）与彗星脉冲头 Shader
 * 5. 地标底部双环声呐扩散波纹 Shader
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
  uniform vec3 uSunDir;
  uniform float uHoloMix;     // 0.0: 纯写实, 0.28: 融合默认, 0.92: 暗夜全息
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);

    vec3 dayTex = texture2D(uDayMap, vUv).rgb;
    vec3 nightTex = texture2D(uNightMap, vUv).rgb;
    float oceanMask = texture2D(uSpecMap, vUv).r; // 海洋高光掩码（海洋较亮，陆地较暗）
    float landMask = clamp(1.0 - oceanMask * 0.85, 0.0, 1.0);

    // 昼夜晨昏线平滑过渡
    float ndotl = dot(N, L);
    float dayFactor = smoothstep(-0.18, 0.26, ndotl);
    float twilight = exp(-pow((ndotl + 0.02) * 5.2, 2.0));

    // 太阳在海洋表面的镜面高光反射
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 42.0) * oceanMask * dayFactor;
    vec3 specColor = vec3(0.58, 0.82, 1.0) * spec * 0.65;

    // 写实白昼颜色 + 晨昏线暖霞光
    vec3 realisticDay = dayTex * (0.24 + 0.88 * max(ndotl, 0.0)) + specColor;
    realisticDay += vec3(0.95, 0.42, 0.18) * twilight * 0.22;

    // 写实夜晚深海陆地微光 + 璀璨金色城市灯火
    vec3 nightBase = dayTex * vec3(0.05, 0.09, 0.17);
    vec3 cityLights = pow(nightTex, vec3(1.15)) * vec3(1.55, 1.08, 0.52) * 1.45;
    vec3 realisticNight = nightBase + cityLights * (1.0 - dayFactor * 0.88);

    vec3 realisticColor = mix(realisticNight, realisticDay, dayFactor);
    // 即使在白昼阴影交界也保留细腻灯火层次
    realisticColor += cityLights * (1.0 - smoothstep(-0.08, 0.32, ndotl)) * 0.45;

    // 暗夜科技全息图层（深空黑蓝海洋 + 电光青蓝大陆网格 + 神经网络城市金光）
    float lum = dot(dayTex, vec3(0.299, 0.587, 0.114));
    vec3 holoOcean = vec3(0.015, 0.042, 0.095);
    vec3 holoLand = mix(vec3(0.03, 0.14, 0.26), vec3(0.10, 0.42, 0.68), clamp(lum * 1.5, 0.0, 1.0));

    // 细微科技经纬脉冲扫描纹
    float latLines = smoothstep(0.965, 0.998, abs(sin(vUv.y * 3.14159265 * 36.0)));
    float lonLines = smoothstep(0.975, 0.999, abs(sin(vUv.x * 3.14159265 * 72.0)));
    float scanWave = 0.5 + 0.5 * sin(vUv.y * 18.0 - uTime * 1.1);
    float holoGrid = (latLines * 0.45 + lonLines * 0.35) * (0.35 + 0.65 * scanWave);

    vec3 holoColor = mix(holoOcean, holoLand, landMask);
    holoColor += vec3(0.16, 0.68, 0.96) * holoGrid * (0.25 + 0.55 * landMask);
    holoColor += cityLights * vec3(1.1, 0.95, 0.75) * 0.95;

    // 菲涅尔内侧大气蓝色薄雾叠加，增强球体立体体积感
    float rim = 1.0 - max(dot(N, V), 0.0);
    vec3 innerAtmos = vec3(0.18, 0.62, 0.98) * pow(rim, 3.2) * (0.32 + 0.35 * dayFactor + 0.25 * uHoloMix);

    vec3 finalColor = mix(realisticColor, holoColor, uHoloMix) + innerAtmos;
    gl_FragColor = vec4(finalColor, 1.0);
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

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    // BackSide 球壳边缘散射
    float viewDot = dot(N, V);
    float rim = clamp(0.58 + viewDot, 0.0, 1.0);
    float glow = pow(rim, 3.4);

    float sunTint = 0.55 + 0.45 * smoothstep(-0.5, 0.8, dot(-N, normalize(uSunDir)));
    vec3 col = mix(vec3(0.08, 0.38, 0.88), uGlowColor, sunTint);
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
    float absLat = abs(vLocalPos.y);
    // 极光椭圆带集中在南北纬约 62° ~ 79° (sin(62°)≈0.88, sin(79°)≈0.98)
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
    gl_FragColor = vec4(auroraCol * alpha * 1.4, alpha);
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
  uniform float uProgress;   // 0.0 ~ 1.0 动态演播生长进度
  uniform float uTime;
  uniform float uOpacity;
  uniform float uPulseFreq;  // 区分高铁/航船/步行的同色系脉冲频率
  uniform float uDashRatio;  // 虚实占空比
  uniform float uHighlight;  // 聚焦高亮倍率
  uniform float uIsBeyond;   // 0.0: 此岸 (冰青实光), 1.0: 彼岸 (琥珀金虚线引力航线)

  varying vec2 vUv;

  void main() {
    if (vUv.x > uProgress || uProgress <= 0.0005) discard;

    // 此岸：星际冰青 (#38bdf8) -> 亮冰白 (#e0f2fe)
    // 彼岸：星辉琥珀金 (#f59e0b) -> 暖金白 (#fef3c7)
    vec3 thisTail = vec3(0.16, 0.68, 0.98);
    vec3 thisCore = vec3(0.82, 0.95, 1.0);
    vec3 beyondTail = vec3(0.96, 0.62, 0.04);
    vec3 beyondCore = vec3(1.0, 0.95, 0.78);

    vec3 tailColor = mix(thisTail, beyondTail, uIsBeyond);
    vec3 coreColor = mix(thisCore, beyondCore, uIsBeyond);

    // 沿管线截面的中心亮边缘柔化
    float radialCore = 0.55 + 0.45 * abs(sin(vUv.y * 3.14159265));

    // 同色系节拍脉冲（彼岸强制使用优雅的虚线引力节拍）
    float freq = mix(uPulseFreq, max(16.0, uPulseFreq), uIsBeyond);
    float dash = mix(uDashRatio, 0.42, uIsBeyond);
    float dashWave = fract(vUv.x * freq - uTime * 0.85);
    float patternMask = mix(mix(0.32, 0.08, uIsBeyond), 1.0, step(1.0 - dash, dashWave));

    // 持续流动的能量流光波
    float streamFlow = pow(fract(vUv.x * 2.0 - uTime * 0.62), 4.0) * 0.85;

    // 动态生长前端的高亮彗星头（触发 UnrealBloom 光学辉光）
    float distToHead = uProgress - vUv.x;
    float cometHead = uProgress < 0.999 ? exp(-distToHead * 32.0) * 2.2 : 0.0;

    vec3 color = mix(tailColor, coreColor, radialCore * 0.65 + streamFlow * 0.45);
    color = color * (0.75 + 0.55 * streamFlow) * uHighlight + coreColor * cometHead;

    // 起点与终点微小柔化过渡
    float endSoft = smoothstep(0.0, 0.02, vUv.x);
    float baseAlpha = mix(uOpacity, uOpacity * 0.78, uIsBeyond);
    float alpha = baseAlpha * patternMask * endSoft * clamp(0.68 + streamFlow * 0.35 + cometHead, 0.0, 1.0);

    gl_FragColor = vec4(color, alpha);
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

  varying vec2 vUv;

  void main() {
    float d = length(vUv - vec2(0.5)) * 2.0;
    if (d > 1.0) discard;

    float t1 = fract(uTime * 0.65 + uPhase);
    float t2 = fract(uTime * 0.65 + uPhase + 0.5);

    float ring1 = smoothstep(0.09, 0.0, abs(d - t1)) * (1.0 - t1);
    float ring2 = smoothstep(0.08, 0.0, abs(d - t2)) * (1.0 - t2);
    float centerDot = smoothstep(0.24, 0.05, d) * 0.65;

    float intensity = (ring1 + ring2 * 0.8 + centerDot) * uOpacity;
    if (intensity < 0.01) discard;

    gl_FragColor = vec4(uColor * (1.25 + ring1), intensity);
  }
`;
