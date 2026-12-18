/**
 * 无尽的彼岸 · Endless Shores 自定义 GLSL 着色器集合
 * - 真实 3D 顶点地形突起建模 (uDemMap + uReliefScale)
 * - 校准北极高光 (-35%)、城市灯光泛光 (-15%) 与通透大气边缘
 * - 此岸香槟金 (#D8BD88) & 彼岸冰川蓝 (#91C5DB) 统一配色
 */

export const EARTH_SURFACE_VERTEX = /* glsl */ `
  uniform sampler2D uDemMap;
  uniform float uReliefScale; // 自然版开启强立体突起, 华丽版柔和起伏, 行政版平坦

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vElevation;

  void main() {
    vUv = uv;
    float dem = texture2D(uDemMap, uv).r;
    vElevation = dem;

    // 沿球面法线做真实 3D 顶点位移突起
    vec3 displaced = position + normal * (dem * uReliefScale);
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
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
  uniform sampler2D uCloudMap;
  uniform vec3 uSunDir;
  uniform float uPhysicalMix;
  uniform float uPoliticalMix;
  uniform float uSeasonPhase; // -1.0 (北半球隆冬) ~ +1.0 (北半球盛夏)
  uniform float uCloudShadowStrength;
  uniform float uCityLightsOpacity;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vElevation;

  vec3 perturbBallNormal(vec3 N, vec2 uv, float reliefBoost) {
    vec3 mapN = texture2D(uNormalMap, uv).xyz * 2.0 - 1.0;
    mapN.xy *= (0.72 + reliefBoost * 0.45);
    vec3 up = abs(N.y) < 0.999 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 T = normalize(cross(up, N));
    vec3 B = cross(N, T);
    return normalize(T * mapN.x + B * mapN.y + N * mapN.z);
  }

  void main() {
    vec3 baseN = normalize(vWorldNormal);
    vec3 N = perturbBallNormal(baseN, vUv, uPhysicalMix);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);

    vec3 dayTex = texture2D(uDayMap, vUv).rgb;
    vec3 nightTex = texture2D(uNightMap, vUv).rgb;
    float oceanMask = texture2D(uSpecMap, vUv).r;
    float landMask = clamp(1.0 - oceanMask * 0.85, 0.0, 1.0);

    // 1. 季节与积雪演替（结合纬度、真实 DEM 海拔与南北半球反向季节律）
    float latDeg = asin(clamp(baseN.y, -1.0, 1.0)) * 57.29578;
    float hemiSeason = latDeg >= 0.0 ? -uSeasonPhase : uSeasonPhase; // +1=该半球隆冬, -1=盛夏
    float snowLineLat = 60.0 - hemiSeason * 21.0 - vElevation * 36.0;
    float snowNoise = sin(vUv.x * 95.0) * cos(vUv.y * 65.0) * 3.5;
    float seasonalSnow = smoothstep(snowLineLat - 6.0, snowLineLat + 8.0, abs(latDeg) + snowNoise) * landMask;
    // 极地海冰随季节扩张与退缩
    float iceLineLat = 76.0 - hemiSeason * 7.5;
    float seaIce = smoothstep(iceLineLat - 3.0, iceLineLat + 4.0, abs(latDeg) + snowNoise * 0.5) * oceanMask;

    // 植被季节色调（温带返青/繁茂/秋黄冬褐）
    float temperateZone = smoothstep(18.0, 32.0, abs(latDeg)) * (1.0 - smoothstep(56.0, 72.0, abs(latDeg)));
    float vegGreen = clamp((dayTex.g - max(dayTex.r, dayTex.b) * 0.82) * 3.2, 0.0, 1.0) * landMask * temperateZone;
    vec3 autumnTint = dayTex * vec3(1.06, 0.88, 0.68);
    vec3 seasonalDayTex = mix(dayTex, autumnTint, clamp(hemiSeason, 0.0, 1.0) * vegGreen * 0.55);

    // 保留真实山脊纹理阴影的积雪与海冰融合
    float ridgeDetail = clamp(0.76 + dot(N, baseN) * 0.24 + vElevation * 0.16, 0.68, 1.0);
    vec3 snowCol = vec3(0.84, 0.88, 0.94) * ridgeDetail;
    seasonalDayTex = mix(seasonalDayTex, snowCol, seasonalSnow * 0.72);
    seasonalDayTex = mix(seasonalDayTex, vec3(0.76, 0.84, 0.91), seaIce * 0.68);

    // 北极高光柔和衰减 (-35%)
    float polarDamp = mix(1.0, 0.65, smoothstep(0.74, 0.95, abs(baseN.y)));

    float ndotl = dot(N, L);
    float baseNdotL = dot(baseN, L);
    float dayFactor = smoothstep(-0.18, 0.25, baseNdotL);
    float twilight = exp(-pow((baseNdotL + 0.01) * 5.0, 2.0));

    // 云层投射柔和阴影
    vec2 cloudShadowUv = vUv + vec2(0.0045, -0.0025) * clamp(1.0 - max(baseNdotL, 0.0), 0.15, 1.0);
    float cloudSample = texture2D(uCloudMap, cloudShadowUv).a;
    float cloudShadow = 1.0 - cloudSample * 0.24 * uCloudShadowStrength * dayFactor;

    // 海洋 Sun Glint（太阳水面反射高光）
    vec3 H = normalize(L + V);
    float specSharp = pow(max(dot(N, H), 0.0), 54.0) * oceanMask * dayFactor * (1.0 - seaIce * 0.85);
    float specBroad = pow(max(dot(N, H), 0.0), 14.0) * oceanMask * dayFactor * 0.18 * (1.0 - seaIce * 0.85);
    vec3 specColor = vec3(0.76, 0.88, 1.0) * (specSharp * 0.72 + specBroad);

    // 1. 华丽版 (Splendid)
    vec3 splendidDay = seasonalDayTex * (0.24 + 0.86 * max(ndotl, 0.0)) * polarDamp * cloudShadow + specColor;
    splendidDay += mix(vec3(0.94, 0.50, 0.22), vec3(0.48, 0.28, 0.70), smoothstep(-0.08, 0.12, baseNdotL)) * twilight * 0.28;

    float twinkle = 0.94 + 0.06 * sin(uTime * 2.0 + vUv.x * 160.0 + vUv.y * 95.0);
    vec3 nightBase = seasonalDayTex * vec3(0.035, 0.065, 0.13);
    vec3 cityLights = pow(nightTex, vec3(1.18)) * vec3(1.42, 1.06, 0.56) * 1.24 * twinkle * uCityLightsOpacity;
    vec3 splendidNight = nightBase + cityLights * (1.0 - dayFactor * 0.88);

    vec3 splendidCol = mix(splendidNight, splendidDay, dayFactor);
    splendidCol += cityLights * (1.0 - smoothstep(-0.08, 0.32, baseNdotL)) * 0.36;

    // 2. 自然地理版 (Physical)：真实昼夜 + 四季积雪 + 山脉立体突起 + 云影
    float physDay = (0.14 + 0.92 * max(ndotl, 0.0)) * polarDamp * cloudShadow;
    vec3 physDayCol = seasonalDayTex * physDay + specColor * 0.9;
    physDayCol += mix(vec3(0.92, 0.48, 0.22), vec3(0.44, 0.28, 0.68), smoothstep(-0.08, 0.12, baseNdotL)) * twilight * 0.26;
    vec3 physNightCol = nightBase + cityLights * 0.52 * (1.0 - dayFactor * 0.9);
    float valleyAO = mix(0.86, 1.12, clamp(vElevation * 1.4, 0.0, 1.0));
    vec3 physicalCol = mix(physNightCol, physDayCol * valleyAO, dayFactor);

    // 3. 行政区划版 (Political)：克制深邃的暗石板海陆底色
    float lum = dot(dayTex, vec3(0.299, 0.587, 0.114));
    vec3 polOcean = vec3(0.022, 0.042, 0.085);
    vec3 polLand = mix(vec3(0.055, 0.095, 0.155), vec3(0.095, 0.15, 0.225), clamp(lum * 1.3, 0.0, 1.0));
    vec3 politicalCol = mix(polOcean, polLand, landMask) * (0.85 + 0.18 * max(ndotl, 0.0)) * polarDamp;

    vec3 col = mix(splendidCol, physicalCol, clamp(uPhysicalMix, 0.0, 1.0));
    col = mix(col, politicalCol, clamp(uPoliticalMix, 0.0, 1.0));

    float rim = 1.0 - max(dot(baseN, V), 0.0);
    vec3 innerAtmos = vec3(0.24, 0.60, 0.94) * pow(rim, 3.6) * mix(0.28, 0.16, uPoliticalMix);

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
    float rim = clamp(0.56 + viewDot, 0.0, 1.0);
    float glow = pow(rim, uRimPower);

    float sunTint = 0.50 + 0.50 * smoothstep(-0.5, 0.85, dot(-N, normalize(uSunDir)));
    vec3 col = mix(vec3(0.08, 0.30, 0.72), uGlowColor, sunTint);
    float alpha = glow * uStrength * smoothstep(0.0, 0.45, rim);
    gl_FragColor = vec4(col * alpha, alpha);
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

    vec3 greenCyan = vec3(0.16, 0.90, 0.68);
    vec3 violetBlue = vec3(0.42, 0.46, 0.95);
    vec3 auroraCol = mix(greenCyan, violetBlue, 0.5 + 0.5 * sin(angle * 4.0 + uTime * 0.5));

    vec3 V = normalize(cameraPosition - vWorldPos);
    float limbFade = 0.35 + 0.65 * abs(dot(normalize(vWorldNormal), V));

    float alpha = polarBand * curtain * limbFade * uIntensity;
    gl_FragColor = vec4(auroraCol * alpha * 1.25, alpha);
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
  uniform float uIsBeyond;   // 0.0: 此岸 (#D8BD88 香槟金), 1.0: 彼岸 (#91C5DB 冰川蓝)
  uniform float uPlainMode;  // 1.0: 自然/行政版扁平朴素细线
  uniform float uYearFade;   // 1.0: 当年高亮, 0.14: 非当年淡化

  varying vec2 vUv;

  void main() {
    if (vUv.x > uProgress || uProgress <= 0.0005) discard;

    // 此岸香槟金 #D8BD88 -> #F3E5C8; 彼岸冰川蓝 #91C5DB -> #D4ECF7
    vec3 thisTail = vec3(0.847, 0.741, 0.533);
    vec3 thisCore = vec3(0.953, 0.898, 0.784);
    vec3 beyondTail = vec3(0.569, 0.773, 0.859);
    vec3 beyondCore = vec3(0.831, 0.925, 0.969);

    vec3 tailColor = mix(thisTail, beyondTail, uIsBeyond);
    vec3 coreColor = mix(thisCore, beyondCore, uIsBeyond);

    float radialCore = 0.55 + 0.45 * abs(sin(vUv.y * 3.14159265));
    float freq = mix(uPulseFreq, max(16.0, uPulseFreq), uIsBeyond);
    float dash = mix(uDashRatio, 0.42, uIsBeyond);
    float dashWave = fract(vUv.x * freq - uTime * 0.85 * (1.0 - uPlainMode));
    float patternMask = mix(mix(0.35, 0.06, uIsBeyond), 1.0, step(1.0 - dash, dashWave));

    float streamFlow = pow(fract(vUv.x * 2.0 - uTime * 0.62), 4.0) * 0.75 * (1.0 - uPlainMode);
    float distToHead = uProgress - vUv.x;
    float cometHead = uProgress < 0.999 ? exp(-distToHead * 30.0) * 0.95 * (1.0 - uPlainMode * 0.82) : 0.0;

    vec3 vividCol = mix(tailColor, coreColor, radialCore * 0.62 + streamFlow * 0.42);
    vividCol = vividCol * (0.76 + 0.48 * streamFlow) * uHighlight + coreColor * cometHead;

    vec3 plainCol = mix(thisTail, beyondTail, uIsBeyond);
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
  uniform float uRingCount;
  uniform float uSlowExpand;
  uniform float uPlainMode;
  uniform float uYearFade;

  varying vec2 vUv;

  void main() {
    float d = length(vUv - vec2(0.5)) * 2.0;
    if (d > 1.0) discard;

    float speed = mix(0.62, 0.28, uSlowExpand);
    float t1 = fract(uTime * speed + uPhase);
    float t2 = fract(uTime * speed + uPhase + 0.5);

    float ring1 = smoothstep(0.09, 0.0, abs(d - t1)) * (1.0 - t1) * (1.0 - uPlainMode);
    float ring2 = smoothstep(0.08, 0.0, abs(d - t2)) * (1.0 - t2) * (1.0 - uPlainMode);
    float centerDot = smoothstep(0.22, 0.05, d) * mix(0.65, 0.88, uPlainMode);

    float concentric = 0.0;
    if (uRingCount > 1.5) {
      float rings = min(5.0, floor(uRingCount));
      for (int i = 1; i <= 5; i++) {
        if (float(i) <= rings) {
          float rad = 0.22 + float(i) * 0.14;
          concentric += smoothstep(0.025, 0.0, abs(d - rad)) * mix(0.52, 0.40, uPlainMode);
        }
      }
    }

    float intensity = (ring1 + ring2 * 0.8 + centerDot + concentric) * uOpacity * uYearFade;
    if (intensity < 0.01) discard;

    vec3 outCol = uColor * mix(1.15 + ring1 + concentric * 0.5, 0.95, uPlainMode);
    gl_FragColor = vec4(outCol, clamp(intensity, 0.0, 1.0));
  }
`;
