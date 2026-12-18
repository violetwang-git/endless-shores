import * as THREE from 'three';

export const EARTH_RADIUS = 100;
export const EARTH_CIRCUMFERENCE_KM = 40075;

/**
 * 六大交通方式定义（统一星际冰青白轨迹色系，以空间高度、脉冲节拍与载体标牌区分）
 */
export const TRANSPORT_MODES = {
  flight: {
    id: 'flight',
    label: '飞机',
    icon: '✈️',
    badgeText: '航空飞线',
    isAerial: true,
    altitudeScale: 1.0,
    surfaceOffset: 0.35,
    pulseFreq: 2.0,
    dashRatio: 1.0, // 连续流光能量束
    tubeRadius: 0.24,
  },
  train: {
    id: 'train',
    label: '高铁/火车',
    icon: '🚄',
    badgeText: '铁道专线',
    isAerial: false,
    surfaceOffset: 0.34,
    pulseFreq: 18.0,
    dashRatio: 0.72, // 高频轨道节拍线
    tubeRadius: 0.20,
  },
  car: {
    id: 'car',
    label: '自驾/汽车',
    icon: '🚗',
    badgeText: '公路自驾',
    isAerial: false,
    surfaceOffset: 0.28,
    pulseFreq: 6.0,
    dashRatio: 1.0, // 饱满实线导引带
    tubeRadius: 0.21,
  },
  ship: {
    id: 'ship',
    label: '轮船/邮轮',
    icon: '🚢',
    badgeText: '海上航线',
    isAerial: false,
    surfaceOffset: 0.25,
    pulseFreq: 10.0,
    dashRatio: 0.55, // 海上长划波纹线
    tubeRadius: 0.20,
  },
  bike: {
    id: 'bike',
    label: '骑行',
    icon: '🚴',
    badgeText: '骑行漫游',
    isAerial: false,
    surfaceOffset: 0.24,
    pulseFreq: 24.0,
    dashRatio: 0.62,
    tubeRadius: 0.16,
  },
  walk: {
    id: 'walk',
    label: '徒步',
    icon: '🚶',
    badgeText: '徒步探索',
    isAerial: false,
    surfaceOffset: 0.22,
    pulseFreq: 32.0,
    dashRatio: 0.48,
    tubeRadius: 0.15,
  },
};

/**
 * 常用国家英文名 / ISO -> 中文名映射表
 */
export const COUNTRY_ZH_MAP = {
  China: '中国', CHN: '中国', Taiwan: '中国台湾', TWN: '中国台湾',
  Japan: '日本', JPN: '日本',
  'South Korea': '韩国', Korea: '韩国', KOR: '韩国',
  Thailand: '泰国', THA: '泰国',
  Singapore: '新加坡', SGP: '新加坡',
  Malaysia: '马来西亚', MYS: '马来西亚',
  Vietnam: '越南', VNM: '越南',
  Indonesia: '印度尼西亚', IDN: '印度尼西亚',
  Philippines: '菲律宾', PHL: '菲律宾',
  India: '印度', IND: '印度',
  Nepal: '尼泊尔', NPL: '尼泊尔',
  'Sri Lanka': '斯里兰卡', LKA: '斯里兰卡',
  Maldives: '马尔代夫',
  'United Arab Emirates': '阿联酋', ARE: '阿联酋',
  Turkey: '土耳其', TUR: '土耳其',
  Russia: '俄罗斯', RUS: '俄罗斯',
  'United Kingdom': '英国', England: '英国', GBR: '英国',
  France: '法国', FRA: '法国',
  Germany: '德国', DEU: '德国',
  Italy: '意大利', ITA: '意大利',
  Spain: '西班牙', ESP: '西班牙',
  Portugal: '葡萄牙', PRT: '葡萄牙',
  Switzerland: '瑞士', CHE: '瑞士',
  Austria: '奥地利', AUT: '奥地利',
  Netherlands: '荷兰', NLD: '荷兰',
  Belgium: '比利时', BEL: '比利时',
  Greece: '希腊', GRC: '希腊',
  Iceland: '冰岛', ISL: '冰岛',
  Norway: '挪威', NOR: '挪威',
  Sweden: '瑞典', SWE: '瑞典',
  Finland: '芬兰', FIN: '芬兰',
  Denmark: '丹麦', DNK: '丹麦',
  Czechia: '捷克', 'Czech Republic': '捷克', CZE: '捷克',
  Hungary: '匈牙利', HUN: '匈牙利',
  Poland: '波兰', POL: '波兰',
  Egypt: '埃及', EGY: '埃及',
  Morocco: '摩洛哥', MAR: '摩洛哥',
  Kenya: '肯尼亚', KEN: '肯尼亚',
  Tanzania: '坦桑尼亚', TZA: '坦桑尼亚',
  'South Africa': '南非', ZAF: '南非',
  USA: '美国', 'United States': '美国', 'United States of America': '美国',
  Canada: '加拿大', CAN: '加拿大',
  Mexico: '墨西哥', MEX: '墨西哥',
  Brazil: '巴西', BRA: '巴西',
  Argentina: '阿根廷', ARG: '阿根廷',
  Peru: '秘鲁', PER: '秘鲁',
  Chile: '智利', CHL: '智利',
  Australia: '澳大利亚', AUS: '澳大利亚',
  'New Zealand': '新西兰', NZL: '新西兰',
  Kazakhstan: '哈萨克斯坦', KAZ: '哈萨克斯坦',
  Uzbekistan: '乌兹别克斯坦', UZB: '乌兹别克斯坦',
  Cambodia: '柬埔寨', KHM: '柬埔寨',
  Laos: '老挝', LAO: '老挝',
  Myanmar: '缅甸', MMR: '缅甸',
  Mongolia: '蒙古', MNG: '蒙古',
  'Saudi Arabia': '沙特阿拉伯', SAU: '沙特阿拉伯',
  Qatar: '卡塔尔', QAT: '卡塔尔',
  Israel: '以色列', ISR: '以色列',
  Ireland: '爱尔兰', IRL: '爱尔兰',
  Croatia: '克罗地亚', HRV: '克罗地亚',
};

/**
 * 经纬度 -> Three.js 球面笛卡尔坐标（与 SphereGeometry UV 严格对齐）
 */
export function latLngToVector3(lat, lng, radius = EARTH_RADIUS) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

/**
 * Three.js 球面坐标 -> 经纬度 { lat, lng }
 */
export function vector3ToLatLng(vec) {
  const r = vec.length();
  if (r === 0) return { lat: 0, lng: 0 };
  const clampedY = Math.max(-1, Math.min(1, vec.y / r));
  const lat = Math.asin(clampedY) * (180 / Math.PI);
  const lng = Math.atan2(-vec.z, vec.x) * (180 / Math.PI);
  return {
    lat: Number(lat.toFixed(4)),
    lng: Number(lng.toFixed(4)),
  };
}

/**
 * Haversine 球面大圆距离（单位：km）
 */
export function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return R * c;
}

/**
 * 单位向量球面线性插值（SLERP）
 */
export function slerpUnitVectors(u0, u1, t) {
  let dot = Math.max(-1, Math.min(1, u0.dot(u1)));
  if (dot > 0.99995) {
    return new THREE.Vector3().lerpVectors(u0, u1, t).normalize();
  }
  // 处理近似对跖点（相隔 180°）
  if (dot < -0.9995) {
    const ortho = Math.abs(u0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const mid = new THREE.Vector3().crossVectors(u0, ortho).normalize();
    if (t < 0.5) return slerpUnitVectors(u0, mid, t * 2);
    return slerpUnitVectors(mid, u1, (t - 0.5) * 2);
  }
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const s0 = Math.sin((1 - t) * omega) / sinOmega;
  const s1 = Math.sin(t * omega) / sinOmega;
  return new THREE.Vector3(
    u0.x * s0 + u1.x * s1,
    u0.y * s0 + u1.y * s1,
    u0.z * s0 + u1.z * s1
  ).normalize();
}

/**
 * 根据交通方式生成 3D 轨迹采样点序列
 * - flight: 高空 3D 抛物飞线（弧顶随距离自适应抬升）
 * - train / car / ship / bike / walk: 紧贴球面曲率的多段平滑曲线（支持途经点 waypoints）
 */
export function generateRoutePoints(
  start,
  end,
  mode = 'flight',
  waypoints = [],
  radius = EARTH_RADIUS,
  flatRoutes = false
) {
  const cfg = TRANSPORT_MODES[mode] || TRANSPORT_MODES.flight;
  const distKm = haversineDistanceKm(start.lat, start.lng, end.lat, end.lng);

  if (cfg.isAerial) {
    const u0 = latLngToVector3(start.lat, start.lng, 1).normalize();
    const u1 = latLngToVector3(end.lat, end.lng, 1).normalize();
    const steps = Math.max(56, Math.min(140, Math.round(distKm / 45) + 56));
    // 扁平制图模式(自然/行政版)取消高空抛物抬升，紧贴球面大圆弧线；华丽版保留高空弧度
    const maxArcAlt = flatRoutes ? 0 : Math.max(1.8, Math.min(32, Math.pow(distKm, 0.62) * 0.145));
    const baseOffset = flatRoutes ? 0.24 : cfg.surfaceOffset;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const dir = slerpUnitVectors(u0, u1, t);
      const lift = Math.pow(Math.sin(Math.PI * t), 0.82) * maxArcAlt;
      pts.push(dir.multiplyScalar(radius + baseOffset + lift));
    }
    return pts;
  }

  // 地面 / 海面贴地模式：支持途经点，若无途经点则对公路/骑行加入轻微自然曲率偏移以避免完全僵硬直线
  const chain = [start, ...(Array.isArray(waypoints) ? waypoints : []), end];
  const rawSurfacePts = [];

  for (let seg = 0; seg < chain.length - 1; seg++) {
    const pA = chain[seg];
    const pB = chain[seg + 1];
    const segDist = haversineDistanceKm(pA.lat, pA.lng, pB.lat, pB.lng);
    const segSteps = Math.max(32, Math.min(96, Math.round(segDist / 25) + 32));
    const uA = latLngToVector3(pA.lat, pA.lng, 1).normalize();
    const uB = latLngToVector3(pB.lat, pB.lng, 1).normalize();

    // 自驾 / 骑行在没有手动途经点时加极轻微的侧向蜿蜒感，但严格贴合球面半径
    const lateralAxis = new THREE.Vector3().crossVectors(uA, uB);
    const hasLateral = lateralAxis.lengthSq() > 1e-8;
    if (hasLateral) lateralAxis.normalize();
    const meanderAmp =
      waypoints.length === 0 && (mode === 'car' || mode === 'bike')
        ? Math.min(0.012, segDist * 0.000008)
        : 0;

    const startIdx = seg === 0 ? 0 : 1;
    for (let i = startIdx; i <= segSteps; i++) {
      const t = i / segSteps;
      const dir = slerpUnitVectors(uA, uB, t);
      if (meanderAmp > 0 && hasLateral) {
        const wave = Math.sin(Math.PI * 2 * t) * Math.sin(Math.PI * t) * meanderAmp;
        dir.addScaledVector(lateralAxis, wave).normalize();
      }
      rawSurfacePts.push(dir.multiplyScalar(radius + cfg.surfaceOffset));
    }
  }

  return rawSurfacePts.length >= 2
    ? rawSurfacePts
    : [
        latLngToVector3(start.lat, start.lng, radius + cfg.surfaceOffset),
        latLngToVector3(end.lat, end.lng, radius + cfg.surfaceOffset),
      ];
}

/**
 * 计算单次行程（多站点）的球面局部包围盒、地表质心与最佳沙盘微距相机位置
 */
export function computeTripBounds(stops, radius = EARTH_RADIUS) {
  if (!stops || stops.length === 0) {
    return null;
  }
  const unitVecs = stops.map((s) => latLngToVector3(s.lat, s.lng, 1).normalize());
  const centroidDir = new THREE.Vector3();
  unitVecs.forEach((v) => centroidDir.add(v));
  if (centroidDir.lengthSq() < 1e-6) {
    centroidDir.copy(unitVecs[0]);
  } else {
    centroidDir.normalize();
  }

  let maxAngleRad = 0;
  for (const v of unitVecs) {
    const angle = Math.acos(Math.max(-1, Math.min(1, centroidDir.dot(v))));
    if (angle > maxAngleRad) maxAngleRad = angle;
  }

  // 最小张角兜底（单城市或同城多点微距，约 ~80km 视野半径）
  const effectiveHalfAngle = Math.max(0.018, maxAngleRad * 1.42);
  const surfaceTarget = centroidDir.clone().multiplyScalar(radius);

  // 根据包围张角计算距离局部地表质心的相机偏移距离
  const fovRad = (45 * Math.PI) / 180;
  const spanChord = 2 * radius * Math.sin(Math.min(Math.PI * 0.48, effectiveHalfAngle));
  const rawDist = (spanChord * 0.82) / Math.tan(fovRad / 2);
  const localDist = Math.max(9.5, Math.min(210, rawDist));

  // 构造局部切平面正北与正东向量，赋予相机 36° 立体沙盘倾斜俯视角（从偏南向北俯瞰）
  const worldUp = new THREE.Vector3(0, 1, 0);
  let east = new THREE.Vector3().crossVectors(worldUp, centroidDir);
  if (east.lengthSq() < 1e-5) {
    east = new THREE.Vector3(1, 0, 0);
  } else {
    east.normalize();
  }
  const north = new THREE.Vector3().crossVectors(centroidDir, east).normalize();

  // 跨洲超长行程自动退回偏正视角度，区域短途行程采用微距倾斜沙盘角
  const tiltFactor = maxAngleRad > 0.55 ? 0.16 : 0.52;
  const camOffsetDir = centroidDir
    .clone()
    .multiplyScalar(1.0)
    .addScaledVector(north, -tiltFactor)
    .addScaledVector(east, 0.12)
    .normalize();

  const cameraPosition = surfaceTarget.clone().addScaledVector(camOffsetDir, localDist);
  // 确保相机永远在地球表面安全高度之上
  if (cameraPosition.length() < radius + 5.5) {
    cameraPosition.normalize().multiplyScalar(radius + 5.5);
  }

  return {
    centroidDir,
    surfaceTarget,
    cameraPosition,
    localDist,
    maxAngleRad,
    centerLatLng: vector3ToLatLng(surfaceTarget),
  };
}

/**
 * 2D 射线法判断点 (lng, lat) 是否在单个多边形环内
 */
function pointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygonCoords(lng, lat, polyCoords) {
  if (!polyCoords || !polyCoords.length) return false;
  if (!pointInRing(lng, lat, polyCoords[0])) return false;
  // 排除内部孔洞
  for (let h = 1; h < polyCoords.length; h++) {
    if (pointInRing(lng, lat, polyCoords[h])) return false;
  }
  return true;
}

/**
 * 在 GeoJSON FeatureCollection 中查找 (lat, lng) 命中的要素
 */
export function findGeoFeatureAtLatLng(lat, lng, geojson) {
  if (!geojson || !Array.isArray(geojson.features)) return null;
  for (const feat of geojson.features) {
    const geom = feat.geometry;
    if (!geom) continue;
    if (geom.type === 'Polygon') {
      if (pointInPolygonCoords(lng, lat, geom.coordinates)) return feat;
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates) {
        if (pointInPolygonCoords(lng, lat, poly)) return feat;
      }
    }
  }
  return null;
}

/**
 * 提取 GeoJSON 国家要素的标准化标识与中文名
 */
export function resolveCountryInfo(feature) {
  if (!feature) return { code: '', nameEn: '', nameZh: '公海 / 未知区域' };
  const props = feature.properties || {};
  const code = feature.id || props.ISO_A3 || props.iso_a3 || props.adm0_a3 || props.name || '';
  const nameEn = props.name || props.NAME || props.admin || code;
  const nameZh =
    props.name_zh ||
    COUNTRY_ZH_MAP[nameEn] ||
    COUNTRY_ZH_MAP[code] ||
    nameEn;
  return { code: String(code), nameEn: String(nameEn), nameZh: String(nameZh) };
}

/**
 * 标准化城市名称：合并「成都 / 成都市」「北京 / 北京市」「香港特别行政区 / 香港」等重名后缀
 */
export function normalizeCityName(name) {
  const s = String(name || '').trim();
  if (!s) return '';
  if (s.includes('/')) {
    return normalizeCityName(s.split('/')[0]);
  }
  // 英文地名转小写去空格
  if (/^[a-zA-Z0-9\s\-.,']+$/.test(s)) {
    return s.toLowerCase().replace(/\s+/g, ' ').trim();
  }
  // 中文地名长度>=3时去掉常见行政区划后缀（保留如「沙市」「津市」等固有双字名）
  if (s.length >= 3) {
    return s
      .replace(/(特别行政区|自治州|地区|市|区|县|盟)$/u, '')
      .trim();
  }
  return s;
}

/**
 * 格式化经纬度遥测读数（如 30.6586° N, 104.0648° E）
 */
export function formatLatLngTelemetry(lat, lng) {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}° ${ns} · ${Math.abs(lng).toFixed(2)}° ${ew}`;
}
