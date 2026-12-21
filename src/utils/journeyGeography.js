import * as THREE from 'three';
import {
  latLngToVector3,
  slerpUnitVectors,
  haversineDistanceKm,
  vector3ToLatLng,
} from './geo.js';
import { computeSubsolarPoint } from './astronomy.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371;

// 轻量化全球主要自然地貌/海域/山脉/沙漠索引（仅在点击「沿途地理」时按需加载）
const LANDMARK_REGIONS = [
  { name: '长江三角洲', kind: '平原/河口', lat: 31.2, lng: 120.5, rKm: 260 },
  { name: '四川盆地', kind: '盆地', lat: 30.6, lng: 105.0, rKm: 320 },
  { name: '横断山脉', kind: '山脉', lat: 29.0, lng: 99.5, rKm: 360 },
  { name: '青藏高原', kind: '高原', lat: 32.5, lng: 88.0, rKm: 950 },
  { name: '喜马拉雅山脉', kind: '山脉', lat: 28.2, lng: 86.0, rKm: 620 },
  { name: '塔克拉玛干沙漠', kind: '沙漠', lat: 39.0, lng: 83.0, rKm: 480 },
  { name: '天山山脉', kind: '山脉', lat: 42.5, lng: 82.0, rKm: 520 },
  { name: '蒙古高原', kind: '高原', lat: 46.5, lng: 103.0, rKm: 780 },
  { name: '华北平原', kind: '平原', lat: 37.0, lng: 116.5, rKm: 420 },
  { name: '西西伯利亚平原', kind: '平原', lat: 60.0, lng: 74.0, rKm: 980 },
  { name: '贝加尔湖水域', kind: '湖泊', lat: 53.5, lng: 108.0, rKm: 280 },
  { name: '东欧平原', kind: '平原', lat: 55.0, lng: 38.0, rKm: 880 },
  { name: '斯堪的纳维亚山脉', kind: '山脉', lat: 64.5, lng: 14.5, rKm: 580 },
  { name: '波罗的海', kind: '海域', lat: 58.0, lng: 19.5, rKm: 460 },
  { name: '北海', kind: '海域', lat: 56.5, lng: 3.5, rKm: 440 },
  { name: '阿尔卑斯山脉', kind: '山脉', lat: 46.5, lng: 9.5, rKm: 360 },
  { name: '地中海', kind: '海域', lat: 35.5, lng: 18.0, rKm: 950 },
  { name: '黑海', kind: '海域', lat: 43.3, lng: 34.0, rKm: 420 },
  { name: '红海', kind: '海域', lat: 21.0, lng: 38.5, rKm: 450 },
  { name: '阿拉伯沙漠', kind: '沙漠', lat: 23.0, lng: 46.0, rKm: 820 },
  { name: '波斯湾', kind: '海域', lat: 26.5, lng: 52.0, rKm: 340 },
  { name: '扎格罗斯山脉', kind: '山脉', lat: 32.5, lng: 50.0, rKm: 440 },
  { name: '撒哈拉沙漠', kind: '沙漠', lat: 23.0, lng: 13.0, rKm: 1650 },
  { name: '尼罗河谷地', kind: '河流', lat: 26.0, lng: 32.5, rKm: 350 },
  { name: '阿拉伯海', kind: '海域', lat: 15.0, lng: 64.0, rKm: 920 },
  { name: '孟加拉湾', kind: '海域', lat: 14.5, lng: 88.0, rKm: 750 },
  { name: '东海 / 黄海', kind: '海域', lat: 31.0, lng: 125.0, rKm: 520 },
  { name: '日本海', kind: '海域', lat: 40.0, lng: 135.0, rKm: 480 },
  { name: '南中国海', kind: '海域', lat: 14.0, lng: 114.0, rKm: 820 },
  { name: '北冰洋边缘海', kind: '海域', lat: 73.0, lng: 30.0, rKm: 1150 },
  { name: '北大西洋', kind: '大洋', lat: 44.0, lng: -35.0, rKm: 2100 },
  { name: '北太平洋', kind: '大洋', lat: 38.0, lng: -165.0, rKm: 2600 },
  { name: '落基山脉', kind: '山脉', lat: 44.0, lng: -110.0, rKm: 820 },
  { name: '安第斯山脉', kind: '山脉', lat: -18.0, lng: -68.5, rKm: 950 },
  { name: '南大洋 / 塔斯曼海', kind: '海域', lat: -42.0, lng: 158.0, rKm: 850 },
];

function localDateTimeToUtcMs(dateStr, timeStr, lng) {
  if (!dateStr || !timeStr) return null;
  const parts = dateStr.split('-').map(Number);
  const tParts = timeStr.split(':').map(Number);
  if (parts.length < 3 || tParts.length < 2) return null;
  const [y, m, d] = parts;
  const [hh, mm] = tParts;
  if ([y, m, d, hh, mm].some((n) => Number.isNaN(n))) return null;
  const tzHours = Math.round(lng / 15);
  return Date.UTC(y, m - 1, d, hh, mm, 0) - tzHours * 3600 * 1000;
}

function solarElevationDeg(lat, lng, subsolarLat, subsolarLng) {
  const phi1 = lat * DEG2RAD;
  const phi2 = subsolarLat * DEG2RAD;
  const dLambda = (lng - subsolarLng) * DEG2RAD;
  const sinAlt =
    Math.sin(phi1) * Math.sin(phi2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD2DEG;
}

function azimuthCardinal(fromLat, fromLng, toLat, toLng) {
  const y = Math.sin((toLng - fromLng) * DEG2RAD) * Math.cos(toLat * DEG2RAD);
  const x =
    Math.cos(fromLat * DEG2RAD) * Math.sin(toLat * DEG2RAD) -
    Math.sin(fromLat * DEG2RAD) * Math.cos(toLat * DEG2RAD) * Math.cos((toLng - fromLng) * DEG2RAD);
  const brng = ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;
  const labels = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  return labels[Math.round(brng / 45) % 8];
}

function formatHmInTz(utcMs, tzHours) {
  const d = new Date(utcMs + tzHours * 3600 * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * 按需计算「航迹地理探索」：
 * - 大圆航迹明确标注为「模拟航迹」
 * - 缺少精确起降时间时不伪造日出日落结果
 * - 具备起降时间时按巡航高度地球曲率俯角修正（~10km -> -3.2°）推算高空日出/日落与昼夜比例
 */
export function analyzeJourneyGeography({ footprint, leg }) {
  const startLat = leg?.from?.lat ?? footprint.originLat;
  const startLng = leg?.from?.lng ?? footprint.originLng;
  const endLat = leg?.to?.lat ?? footprint.lat;
  const endLng = leg?.to?.lng ?? footprint.lng;
  const fromCity = leg?.fromCity || footprint.originCity || '出发地';
  const toCity = leg?.toCity || footprint.city;

  if (typeof startLat !== 'number' || typeof startLng !== 'number') {
    return null;
  }

  const distanceKm = Math.round(haversineDistanceKm(startLat, startLng, endLat, endLng));
  const mode = footprint.transportMode || leg?.mode || 'flight';
  const isFlight = mode === 'flight';
  const hasWaypoints = Array.isArray(footprint.waypoints) && footprint.waypoints.length > 0;
  const trackLabel = hasWaypoints ? '记录途经轨迹' : '大圆模拟航迹（无实际航路记录）';

  const startTz = Math.round(startLng / 15);
  const endTz = Math.round(endLng / 15);
  const tzDiff = endTz - startTz;
  const tzDiffText =
    tzDiff === 0 ? '同属相近时区' : `跨越 ${Math.abs(tzDiff)} 个时区（${tzDiff > 0 ? `+${tzDiff}h` : `${tzDiff}h`}）`;
  const heading = azimuthCardinal(startLat, startLng, endLat, endLng);

  // 采样大圆航迹沿途经过的自然地貌/海域（按路径先后去重）
  const u0 = latLngToVector3(startLat, startLng, 1).normalize();
  const u1 = latLngToVector3(endLat, endLng, 1).normalize();
  const passedLandmarks = [];
  const seen = new Set();
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const dir = slerpUnitVectors(u0, u1, i / steps);
    const { lat, lng } = vector3ToLatLng(dir);
    for (const lm of LANDMARK_REGIONS) {
      if (seen.has(lm.name)) continue;
      if (haversineDistanceKm(lat, lng, lm.lat, lm.lng) <= lm.rKm) {
        seen.add(lm.name);
        passedLandmarks.push(lm);
      }
    }
  }

  // 太阳与高空日出/日落严格依赖精确起飞与到达时刻，缺省不伪造
  const depUtc = localDateTimeToUtcMs(footprint.date, footprint.departureTime, startLng);
  let arrUtc = localDateTimeToUtcMs(footprint.arrivalDate || footprint.date, footprint.arrivalTime, endLng);
  if (depUtc !== null && arrUtc !== null && arrUtc <= depUtc) {
    // 同一天填写的跨零点到达时刻顺延一日
    arrUtc += 86400000;
  }

  let solarReport = {
    hasTimeData: false,
    note: '未填写出发/到达精确时刻，不推算具体日出日落及太阳高度。',
  };

  if (depUtc !== null && arrUtc !== null && arrUtc > depUtc) {
    const cruiseAltKm = isFlight ? 10.2 : 0.0;
    const dipDeg = Math.acos(EARTH_RADIUS_KM / (EARTH_RADIUS_KM + cruiseAltKm)) * RAD2DEG;
    const horizonThresholdDeg = -0.833 - dipDeg; // 大气折射 + 高空曲率俯角

    const depAstro = computeSubsolarPoint(new Date(depUtc));
    const arrAstro = computeSubsolarPoint(new Date(arrUtc));
    const depSunElev = solarElevationDeg(startLat, startLng, depAstro.lat, depAstro.lng);
    const arrSunElev = solarElevationDeg(endLat, endLng, arrAstro.lat, arrAstro.lng);

    let daySamples = 0;
    let twilightSamples = 0;
    let nightSamples = 0;
    const events = [];
    let prevElev = depSunElev;

    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const tMs = depUtc + (arrUtc - depUtc) * f;
      const dir = slerpUnitVectors(u0, u1, f);
      const { lat, lng } = vector3ToLatLng(dir);
      const astro = computeSubsolarPoint(new Date(tMs));
      const elev = solarElevationDeg(lat, lng, astro.lat, astro.lng);

      if (elev > 2) daySamples++;
      else if (elev >= -6) twilightSamples++;
      else nightSamples++;

      if (i > 0) {
        if (prevElev < horizonThresholdDeg && elev >= horizonThresholdDeg) {
          events.push({
            type: isFlight ? '高空日出' : '途中日出',
            depLocal: formatHmInTz(tMs, startTz),
            latLng: `${lat.toFixed(1)}°, ${lng.toFixed(1)}°`,
          });
        } else if (prevElev >= horizonThresholdDeg && elev < horizonThresholdDeg) {
          events.push({
            type: isFlight ? '高空日落' : '途中日落',
            depLocal: formatHmInTz(tMs, startTz),
            latLng: `${lat.toFixed(1)}°, ${lng.toFixed(1)}°`,
          });
        }
      }
      prevElev = elev;
    }

    const totalS = daySamples + twilightSamples + nightSamples;
    solarReport = {
      hasTimeData: true,
      cruiseAltKm,
      horizonThresholdDeg: Number(horizonThresholdDeg.toFixed(1)),
      depSunElev: Number(depSunElev.toFixed(1)),
      arrSunElev: Number(arrSunElev.toFixed(1)),
      dayPct: Math.round((daySamples / totalS) * 100),
      twilightPct: Math.round((twilightSamples / totalS) * 100),
      nightPct: Math.round((nightSamples / totalS) * 100),
      events,
      durationHours: Number(((arrUtc - depUtc) / 3600000).toFixed(1)),
    };
  }

  // 生成克制、自然的地理纪行短文
  const geoPhrase =
    passedLandmarks.length > 0
      ? `依次掠过${passedLandmarks.slice(0, 4).map((l) => l.name).join('、')}`
      : `沿${heading}向大圆航线行进`;

  let lightPhrase = '';
  if (solarReport.hasTimeData) {
    if (solarReport.events.length > 0) {
      const evNames = solarReport.events.map((e) => e.type).join('与');
      lightPhrase = `，在约 ${solarReport.durationHours} 小时行程中穿过晨昏线，见证了${evNames}`;
    } else if (solarReport.dayPct >= 75) {
      lightPhrase = '，全程沐浴在白昼日光下';
    } else if (solarReport.nightPct >= 75) {
      lightPhrase = '，全程行进于静谧的星夜之中';
    } else {
      lightPhrase = '，伴随着明暗交界的暮色延展';
    }
  }

  const essay = `从${fromCity}出发，向${heading}方行进约 ${distanceKm.toLocaleString()} 公里前往${toCity}，${geoPhrase}，${tzDiffText}${lightPhrase}。`;

  return {
    fromCity,
    toCity,
    distanceKm,
    heading,
    trackLabel,
    tzDiffText,
    passedLandmarks,
    solarReport,
    essay,
  };
}
