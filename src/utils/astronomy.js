import { latLngToVector3 } from './geo.js';

const RAD2DEG = 180 / Math.PI;

const SEASON_LABELS = [
  '北半球隆冬 · 南半球盛夏',
  '北半球深冬 · 南半球夏末',
  '北半球初春 · 南半球初秋',
  '北半球仲春 · 南半球仲秋',
  '北半球暮春 · 南半球深秋',
  '北半球夏至 · 南半球冬至',
  '北半球盛夏 · 南半球隆冬',
  '北半球夏末 · 南半球深冬',
  '北半球初秋 · 南半球初春',
  '北半球仲秋 · 南半球仲春',
  '北半球深秋 · 南半球暮春',
  '北半球冬至 · 南半球夏至',
];

/**
 * 根据系统 UTC 时间（或用户手动指定的月份与 UTC 时刻）计算真实太阳直射点与日照方向
 * 地轴倾角 ε = 23.439°，正确体现四季昼夜长短与极昼/极夜
 */
export function computeSubsolarPoint(date = new Date(), manualMonth = null, manualUtcHours = null) {
  const utcYearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const exactDayOfYear =
    (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - utcYearStart) / 86400000 +
    1;

  const monthFloat =
    manualMonth !== null && manualMonth !== undefined
      ? Math.max(1, Math.min(12.99, Number(manualMonth)))
      : date.getUTCMonth() + 1 + (date.getUTCDate() - 1) / 30.4375;

  const dayOfYear =
    manualMonth !== null && manualMonth !== undefined
      ? (Number(manualMonth) - 0.5) * 30.4375
      : exactDayOfYear;

  const utcHours =
    manualUtcHours !== null && manualUtcHours !== undefined
      ? ((Number(manualUtcHours) % 24) + 24) % 24
      : date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;

  // 太阳黄经近似 & 太阳赤纬（地轴倾角 23.439°）
  const gamma = ((2 * Math.PI) / 365.2422) * (dayOfYear - 1 + (utcHours - 12) / 24);
  const declRad =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  // 均时差（分钟）
  const eqTimeMin =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const subsolarLat = declRad * RAD2DEG;
  let subsolarLng = (12 - utcHours) * 15 - eqTimeMin * 0.25;
  subsolarLng = ((((subsolarLng + 180) % 360) + 360) % 360) - 180;

  const sunDir = latLngToVector3(subsolarLat, subsolarLng, 1).normalize();
  const monthIdx = Math.max(0, Math.min(11, Math.floor(monthFloat - 1)));

  return {
    lat: Number(subsolarLat.toFixed(2)),
    lng: Number(subsolarLng.toFixed(2)),
    sunDir,
    utcHours,
    dayOfYear,
    monthFloat,
    seasonLabel: SEASON_LABELS[monthIdx],
  };
}

export function formatUtcHours(utcHours) {
  const totalMin = Math.round((((utcHours % 24) + 24) % 24) * 60) % 1440;
  const h = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const m = String(totalMin % 60).padStart(2, '0');
  return `${h}:${m} UTC`;
}

/**
 * 根据日期计算真实月龄与绕地相位角（朔望月 29.53058867 天）
 */
export function computeMoonState(date = new Date()) {
  const knownNewMoonMs = Date.UTC(2000, 0, 6, 18, 14, 0);
  const synodicDays = 29.53058867;
  const diffDays = (date.getTime() - knownNewMoonMs) / 86400000;
  const phase = ((diffDays / synodicDays) % 1 + 1) % 1;
  const illumination = 0.5 * (1 - Math.cos(phase * Math.PI * 2));
  const orbitAngleRad = phase * Math.PI * 2;
  return {
    phase,
    illumination: Number(illumination.toFixed(2)),
    orbitAngleRad,
    ageDays: Number((phase * synodicDays).toFixed(1)),
  };
}
