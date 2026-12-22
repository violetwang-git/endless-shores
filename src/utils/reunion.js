import { CITIES_DB } from '../data/cities.js';
import { haversineDistanceKm, normalizeCityName, generateRoutePoints, vector3ToLatLng } from './geo.js';

// 构建离线中英文别名快速索引
const BY_ZH = new Map();
const BY_EN = new Map();
for (const c of CITIES_DB) {
  const baseZh = normalizeCityName(c.name.split('/')[0]);
  if (baseZh && !BY_ZH.has(baseZh)) BY_ZH.set(baseZh, c);
  if (c.nameEn) {
    const baseEn = c.nameEn.trim().toLowerCase();
    if (!BY_EN.has(baseEn)) BY_EN.set(baseEn, c);
  }
}

const STATION_SUFFIX_RE =
  /(国际机场|机场|航站楼|火车站|高铁站|铁路站|客运站|东站|南站|西站|北站|中央车站|车站|\s+Airport|\s+International\s+Airport|\s+Railway\s+Station|\s+Central\s+Station|\s+Station|\s+T\d)$/i;

const CODE_CONTINENT = {
  CHN: 'Asia', JPN: 'Asia', KOR: 'Asia', THA: 'Asia', SGP: 'Asia', MYS: 'Asia', IDN: 'Asia', VNM: 'Asia', ARE: 'Asia', TUR: 'Asia', MDV: 'Asia', NPL: 'Asia', IND: 'Asia',
  GBR: 'Europe', FRA: 'Europe', ITA: 'Europe', CHE: 'Europe', DEU: 'Europe', ESP: 'Europe', PRT: 'Europe', NLD: 'Europe', CZE: 'Europe', AUT: 'Europe', HUN: 'Europe', GRC: 'Europe', FIN: 'Europe', NOR: 'Europe', SWE: 'Europe', ISL: 'Europe', RUS: 'Europe', DNK: 'Europe',
  USA: 'North America', CAN: 'North America', MEX: 'North America',
  BRA: 'South America', ARG: 'South America', CHL: 'South America', PER: 'South America',
  AUS: 'Oceania', NZL: 'Oceania',
  EGY: 'Africa', MAR: 'Africa', KEN: 'Africa', ZAF: 'Africa',
};

const COUNTRY_ZH_CONTINENT = {
  '中国': '亚洲', '日本': '亚洲', '韩国': '亚洲', '泰国': '亚洲', '新加坡': '亚洲', '马来西亚': '亚洲', '印度尼西亚': '亚洲', '越南': '亚洲', '阿联酋': '亚洲', '土耳其': '欧亚', '马尔代夫': '亚洲', '尼泊尔': '亚洲',
  '英国': '欧洲', '法国': '欧洲', '意大利': '欧洲', '瑞士': '欧洲', '德国': '欧洲', '西班牙': '欧洲', '葡萄牙': '欧洲', '荷兰': '欧洲', '捷克': '欧洲', '奥地利': '欧洲', '匈牙利': '欧洲', '希腊': '欧洲', '芬兰': '欧洲', '挪威': '欧洲', '瑞典': '欧洲', '冰岛': '欧洲', '俄罗斯': '欧洲', '丹麦': '欧洲',
  '美国': '北美洲', '加拿大': '北美洲', '墨西哥': '北美洲',
  '巴西': '南美洲', '阿根廷': '南美洲', '智利': '南美洲', '秘鲁': '南美洲',
  '澳大利亚': '大洋洲', '新西兰': '大洋洲',
  '埃及': '非洲', '摩洛哥': '非洲', '肯尼亚': '非洲', '南非': '非洲',
};

export function getLocalTodayStr() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function parseYmd(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

function diffCalendarDays(startStr, endStr) {
  const p1 = parseYmd(startStr);
  const p2 = parseYmd(endStr);
  if (!p1 || !p2) return null;
  const t1 = Date.UTC(p1.y, p1.m - 1, p1.d);
  const t2 = Date.UTC(p2.y, p2.m - 1, p2.d);
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

export function formatIntervalSpanZh(days) {
  if (!days || days <= 0) return '同一天';
  if (days < 60) return `${days} 天`;
  const years = Math.floor(days / 365);
  const remDays = days - years * 365;
  const months = Math.floor(remDays / 30);
  if (years >= 1) {
    return months > 0 ? `${years} 年 ${months} 个月` : `${years} 年`;
  }
  return `${Math.max(1, Math.round(days / 30))} 个月`;
}

/**
 * 统一解析中英文城市别名与同城多机场/车站归属
 */
export function resolveCanonicalCity(rawCity = '', rawCountry = '', lat = null, lng = null) {
  const trimmed = String(rawCity || '').trim();
  let stripped = trimmed.replace(STATION_SUFFIX_RE, '').trim() || trimmed;
  const norm = normalizeCityName(stripped);
  const lower = stripped.toLowerCase();

  let matched = BY_ZH.get(norm) || BY_EN.get(lower) || null;

  // 若名称带有同城站点前缀（如“上海虹桥”、“北京首都”、“Paris CDG”）或坐标紧邻已知城市（<= 38km）
  if (!matched && typeof lat === 'number' && typeof lng === 'number' && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    let bestDist = 38;
    for (const c of CITIES_DB) {
      if (rawCountry && c.country && rawCountry !== c.country) continue;
      const d = haversineDistanceKm(lat, lng, c.lat, c.lng);
      if (d <= bestDist) {
        bestDist = d;
        matched = c;
      }
    }
  }

  if (!matched && norm.length >= 2) {
    for (const c of CITIES_DB) {
      const cZh = normalizeCityName(c.name.split('/')[0]);
      if (cZh.length >= 2 && (norm.startsWith(cZh) || lower.startsWith((c.nameEn || '').toLowerCase() + ' '))) {
        matched = c;
        break;
      }
    }
  }

  if (matched) {
    const zh = normalizeCityName(matched.name.split('/')[0]);
    return {
      key: `${matched.country}:${zh}`,
      cityZh: zh,
      cityEn: matched.nameEn || '',
      country: matched.country || rawCountry || '',
      countryCode: matched.code || '',
      lat: typeof lat === 'number' && !Number.isNaN(lat) ? lat : matched.lat,
      lng: typeof lng === 'number' && !Number.isNaN(lng) ? lng : matched.lng,
    };
  }

  const fallbackName = norm || trimmed || '未知地点';
  const isAscii = /^[A-Za-z\s.'-]+$/.test(fallbackName);
  const keyName = isAscii ? fallbackName.toLowerCase() : fallbackName;
  return {
    key: `${rawCountry || ''}:${keyName}`,
    cityZh: fallbackName,
    cityEn: isAscii ? fallbackName : '',
    country: rawCountry || '',
    countryCode: '',
    lat: typeof lat === 'number' ? lat : 0,
    lng: typeof lng === 'number' ? lng : 0,
  };
}

function extractStationOrTerminal(fp) {
  const explicit = String(fp.stationName || '').trim();
  const textPool = [explicit, fp.transportNote || '', fp.ticket?.code || '', fp.ticket?.seat || '', fp.city || '']
    .filter(Boolean)
    .join(' · ');

  if (fp.transportMode === 'train') {
    if (explicit) return { type: 'station', name: explicit };
    const m = textPool.match(/([\u4e00-\u9fa5A-Za-z]{2,10}(?:高铁站|火车站|中央车站|东站|南站|西站|北站|站)|[A-Za-z\s]{3,18}Station)/i);
    if (m) return { type: 'station', name: m[1].trim() };
  } else if (fp.transportMode === 'flight') {
    if (explicit) return { type: 'terminal', name: explicit };
    const airportZh = textPool.match(/([\u4e00-\u9fa5]{2,10}(?:国际机场|机场)(?:\s*T\d)?)/i);
    if (airportZh) return { type: 'terminal', name: airportZh[1].trim() };
    // 匹配票根或备注中的标准三字机场代码（排除常见航班号前缀后匹配 PVG -> CTU 形式）
    const arrowIata = textPool.match(/\b([A-Z]{3})\s*(?:→|->|-)\s*([A-Z]{3})\b/);
    if (arrowIata) {
      return { type: 'terminal_pair', from: arrowIata[1], to: arrowIata[2] };
    }
    const termMatch = textPool.match(/\b([A-Z]{3}\s*T\d)\b/);
    if (termMatch) return { type: 'terminal', name: termMatch[1].trim() };
  }
  return null;
}

/**
 * 精确生日算龄（严格对比月、日；出生前历史记录绝不返回负数）
 */
export function computeExactAge(birthDateStr, eventDateStr) {
  const b = parseYmd(birthDateStr);
  const e = parseYmd(eventDateStr);
  if (!b || !e) return null;

  if (e.y < b.y || (e.y === b.y && (e.m < b.m || (e.m === b.m && e.d < b.d)))) {
    return { age: null, isPreBirth: true, labelZh: '出生之前', labelEn: 'Before birth' };
  }
  let age = e.y - b.y;
  if (e.m < b.m || (e.m === b.m && e.d < b.d)) {
    age -= 1;
  }
  return {
    age: Math.max(0, age),
    isPreBirth: false,
    labelZh: `${age} 岁`,
    labelEn: `Age ${age}`,
  };
}

const EN_WORDS_0_19 = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function ageToEnglishWord(n) {
  if (typeof n !== 'number' || n < 0) return '';
  if (n < 20) return EN_WORDS_0_19[n];
  if (n < 100) {
    const t = Math.floor(n / 10);
    const r = n % 10;
    return r === 0 ? EN_TENS[t] : `${EN_TENS[t]}-${EN_WORDS_0_19[r]}`;
  }
  return String(n);
}

function ageToChineseWord(n) {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (typeof n !== 'number' || n < 0) return '';
  if (n < 10) return digits[n];
  if (n === 10) return '十';
  if (n < 20) return `十${digits[n % 10]}`;
  if (n < 100) {
    const t = Math.floor(n / 10);
    const r = n % 10;
    return r === 0 ? `${digits[t]}十` : `${digits[t]}十${digits[r]}`;
  }
  return String(n);
}

/**
 * 生成年龄章节极简字幕（如 At eighteen. / 十八岁时的世界。）
 */
export function buildChapterSubtitle(yearNum, refDateStr, birthDateStr, cumulativeStats = null, showStats = true) {
  const dateForAge = refDateStr || `${yearNum}-12-31`;
  const ageInfo = birthDateStr ? computeExactAge(birthDateStr, dateForAge) : null;

  let enItalic = `${yearNum}`;
  let title = `${yearNum} 年，我所抵达的世界。`;

  if (ageInfo) {
    if (ageInfo.isPreBirth) {
      enItalic = `${yearNum} · Before My Time`;
      title = `${yearNum} 年 · 出生之前的记忆坐标。`;
    } else {
      const enWord = ageToEnglishWord(ageInfo.age);
      const zhWord = ageToChineseWord(ageInfo.age);
      enItalic = `At ${enWord}.`;
      title = `${zhWord}岁，我所抵达的世界。`;
    }
  }

  let sub = '';
  if (showStats && cumulativeStats) {
    const parts = [];
    if (cumulativeStats.citiesCount > 0) parts.push(`抵达 ${cumulativeStats.citiesCount} 城`);
    if (cumulativeStats.countriesCount > 0) parts.push(`${cumulativeStats.countriesCount} 国及地区`);
    if (cumulativeStats.totalKm > 0) parts.push(`累计 ${cumulativeStats.totalKm.toLocaleString()} km`);
    if (cumulativeStats.totalDays > 0) parts.push(`${cumulativeStats.totalDays} 天在路上`);
    sub = parts.join(' · ');
  }

  return { enItalic, title, sub };
}

/**
 * 事件驱动构建「重逢 · Reunion」与「故乡 · Where It All Began」完整统计索引
 */
export function buildReunionIndex(footprints = [], trips = [], userProfile = {}) {
  const todayStr = getLocalTodayStr();

  const homeCanon = userProfile?.hometown?.city
    ? resolveCanonicalCity(
        userProfile.hometown.city,
        userProfile.hometown.country,
        userProfile.hometown.lat,
        userProfile.hometown.lng
      )
    : null;
  const resCanon = userProfile?.residence?.city
    ? resolveCanonicalCity(
        userProfile.residence.city,
        userProfile.residence.country,
        userProfile.residence.lat,
        userProfile.residence.lng
      )
    : null;

  // 仅纳入真实已发生的此岸记录（严格排除彼岸、计划中与未来日期）
  const completed = footprints
    .filter((fp) => {
      const isBeyond = fp.shoreType === 'beyond' || fp.status === 'beyond' || fp.status === 'upcoming';
      if (isBeyond) return false;
      if (fp.date && fp.date > todayStr) return false;
      return true;
    })
    .sort((a, b) => {
      const da = a.date || '0000-00-00';
      const db = b.date || '0000-00-00';
      if (da !== db) return da.localeCompare(db);
      const ta = a.departureTime || '';
      const tb = b.departureTime || '';
      if (ta !== tb) return ta.localeCompare(tb);
      return (a.order || 0) - (b.order || 0);
    });

  const citiesMap = new Map();
  const footprintReunionMap = new Map();
  const stationCounts = new Map();
  const terminalCounts = new Map();
  const routeCounts = new Map();
  const unexpectedList = [];

  // 预扫同行程下一站出发日期，辅助推算离开上一座城市的真实日期
  const inferredLeaveByFpId = new Map();
  const byTrip = new Map();
  for (const fp of completed) {
    if (!fp.tripId) continue;
    if (!byTrip.has(fp.tripId)) byTrip.set(fp.tripId, []);
    byTrip.get(fp.tripId).push(fp);
  }
  for (const list of byTrip.values()) {
    for (let i = 0; i < list.length - 1; i++) {
      const cur = list[i];
      const nxt = list[i + 1];
      if (!cur.leaveDate && nxt.date && nxt.date >= (cur.arrivalDate || cur.date || '')) {
        inferredLeaveByFpId.set(cur.id, nxt.date);
      }
    }
  }

  let prevActiveCityKey = null;
  let prevActiveVisit = null;
  let prevTripId = null;

  for (let idx = 0; idx < completed.length; idx++) {
    const fp = completed[idx];
    const canon = resolveCanonicalCity(fp.city, fp.country, fp.lat, fp.lng);

    // 统计火车站台 / 机场航站楼（即便转机经停也可保留交通站点自身记录）
    const stInfo = extractStationOrTerminal(fp);
    if (stInfo) {
      if (stInfo.type === 'station') {
        const entry = stationCounts.get(stInfo.name) || { name: stInfo.name, count: 0, city: canon.cityZh, lat: canon.lat, lng: canon.lng, footprints: [] };
        entry.count++;
        entry.footprints.push(fp);
        stationCounts.set(stInfo.name, entry);
      } else if (stInfo.type === 'terminal') {
        const entry = terminalCounts.get(stInfo.name) || { name: stInfo.name, count: 0, city: canon.cityZh, lat: canon.lat, lng: canon.lng, footprints: [] };
        entry.count++;
        entry.footprints.push(fp);
        terminalCounts.set(stInfo.name, entry);
      } else if (stInfo.type === 'terminal_pair') {
        for (const code of [stInfo.from, stInfo.to]) {
          const entry = terminalCounts.get(code) || { name: code, count: 0, city: canon.cityZh, lat: canon.lat, lng: canon.lng, footprints: [] };
          entry.count++;
          entry.footprints.push(fp);
          terminalCounts.set(code, entry);
        }
      }
    }

    // 统计重复走过的城市间路线
    let originName = fp.originCity || '';
    let originLat = fp.originLat;
    let originLng = fp.originLng;
    if (!originName && fp.tripId) {
      const tList = byTrip.get(fp.tripId) || [];
      const pos = tList.indexOf(fp);
      if (pos > 0) {
        originName = tList[pos - 1].city;
        originLat = tList[pos - 1].lat;
        originLng = tList[pos - 1].lng;
      }
    }
    if (originName) {
      const originCanon = resolveCanonicalCity(originName, fp.originCountry || '', originLat, originLng);
      if (originCanon.key !== canon.key) {
        const rKey = `${originCanon.key} -> ${canon.key}`;
        const rEntry = routeCounts.get(rKey) || {
          key: rKey,
          fromCity: originCanon.cityZh,
          toCity: canon.cityZh,
          fromLat: originCanon.lat,
          fromLng: originCanon.lng,
          toLat: canon.lat,
          toLng: canon.lng,
          count: 0,
          footprints: [],
        };
        rEntry.count++;
        rEntry.footprints.push(fp);
        routeCounts.set(rKey, rEntry);
      }
    }

    if (fp.specialReunion) {
      unexpectedList.push({
        footprint: fp,
        cityZh: canon.cityZh,
        cityEn: canon.cityEn,
        country: canon.country,
        lat: canon.lat,
        lng: canon.lng,
        note: fp.specialReunionNote || fp.notes || '',
        date: fp.date || '',
      });
    }

    // 单纯途经 / 转机经停（用户勾选不计入正式访问）跳过独立访问累计
    if (fp.isTransit) {
      continue;
    }

    const arriveDate = fp.arrivalDate || fp.date || '';
    const leaveDate = fp.leaveDate || inferredLeaveByFpId.get(fp.id) || '';

    if (!citiesMap.has(canon.key)) {
      citiesMap.set(canon.key, {
        key: canon.key,
        cityZh: canon.cityZh,
        cityEn: canon.cityEn,
        country: canon.country,
        lat: canon.lat,
        lng: canon.lng,
        isHometown: Boolean(homeCanon && homeCanon.key === canon.key),
        isResidence: Boolean(resCanon && resCanon.key === canon.key),
        visits: [],
        footprints: [],
        firstVisitDate: arriveDate,
        lastVisitDate: arriveDate,
        totalVisits: 0,
        totalStayDays: 0,
        hasStayData: false,
        maxGapDays: 0,
        maxGapBasis: 'arrive',
      });
    }

    const cityArchive = citiesMap.get(canon.key);
    cityArchive.footprints.push(fp);

    // 连续停留 & 同行程相邻重复录入去重：
    // 若上一条正式访问记录就是同一座城市（尚未离开前往其他城市），合并为同一次连续停留
    const isSameContinuousStay =
      prevActiveCityKey === canon.key &&
      (prevTripId === fp.tripId ||
        (prevActiveVisit &&
          arriveDate &&
          (prevActiveVisit.leaveDate || prevActiveVisit.arriveDate) &&
          (diffCalendarDays(prevActiveVisit.leaveDate || prevActiveVisit.arriveDate, arriveDate) ?? 99) <= 1));

    if (isSameContinuousStay && prevActiveVisit) {
      prevActiveVisit.footprints.push(fp);
      if (leaveDate && (!prevActiveVisit.leaveDate || leaveDate > prevActiveVisit.leaveDate)) {
        prevActiveVisit.leaveDate = leaveDate;
      }
      if (arriveDate && (!cityArchive.lastVisitDate || arriveDate > cityArchive.lastVisitDate)) {
        cityArchive.lastVisitDate = arriveDate;
      }
      footprintReunionMap.set(fp.id, {
        visitNumber: prevActiveVisit.visitNumber,
        isReunion: false, // 同一次连续停留内的后续记录不重复触发重逢提示
        isHometown: cityArchive.isHometown,
        gapDays: 0,
        gapBasis: 'same_stay',
        spanTextZh: '',
        cityZh: canon.cityZh,
        cityEn: canon.cityEn,
        canonicalKey: canon.key,
      });
      continue;
    }

    // 新的独立访问
    const prevVisitOfCity = cityArchive.visits[cityArchive.visits.length - 1] || null;
    const visitNumber = cityArchive.visits.length + 1;
    let gapDays = 0;
    let gapBasis = 'arrive';
    if (prevVisitOfCity && arriveDate) {
      const refPrevDate = prevVisitOfCity.leaveDate || prevVisitOfCity.arriveDate;
      gapBasis = prevVisitOfCity.leaveDate ? 'leave' : 'arrive';
      gapDays = diffCalendarDays(refPrevDate, arriveDate) ?? 0;
      if (gapDays > cityArchive.maxGapDays) {
        cityArchive.maxGapDays = gapDays;
        cityArchive.maxGapBasis = gapBasis;
      }
    }

    const stayDays = arriveDate && leaveDate ? Math.max(1, diffCalendarDays(arriveDate, leaveDate) || 1) : 0;
    if (stayDays > 0) {
      cityArchive.hasStayData = true;
      cityArchive.totalStayDays += stayDays;
    }

    const newVisit = {
      visitNumber,
      arriveDate,
      leaveDate,
      stayDays,
      gapDays,
      gapBasis,
      chronologicalSeq: idx,
      footprints: [fp],
    };
    cityArchive.visits.push(newVisit);
    cityArchive.totalVisits = cityArchive.visits.length;
    if (!cityArchive.firstVisitDate || (arriveDate && arriveDate < cityArchive.firstVisitDate)) {
      cityArchive.firstVisitDate = arriveDate;
    }
    if (arriveDate && (!cityArchive.lastVisitDate || arriveDate > cityArchive.lastVisitDate)) {
      cityArchive.lastVisitDate = arriveDate;
    }

    const isReunion = visitNumber >= 2;
    footprintReunionMap.set(fp.id, {
      visitNumber,
      isReunion,
      isHometown: cityArchive.isHometown,
      gapDays,
      gapBasis,
      spanTextZh: formatIntervalSpanZh(gapDays),
      cityZh: canon.cityZh,
      cityEn: canon.cityEn,
      canonicalKey: canon.key,
    });

    prevActiveCityKey = canon.key;
    prevActiveVisit = newVisit;
    prevTripId = fp.tripId || null;
  }

  // === 计算 7 项重逢统计指标（仅输出可靠结果，不生成虚构或不可靠项） ===
  let mostVisitedAway = null;
  let longestReunion = null;
  let furthestNightFromHome = null;

  for (const arch of citiesMap.values()) {
    // 1. 最常回到的异乡（除故乡与常住地外，独立访问 >= 2 次）
    if (!arch.isHometown && !arch.isResidence && arch.totalVisits >= 2) {
      if (
        !mostVisitedAway ||
        arch.totalVisits > mostVisitedAway.totalVisits ||
        (arch.totalVisits === mostVisitedAway.totalVisits && arch.lastVisitDate > mostVisitedAway.lastVisitDate)
      ) {
        mostVisitedAway = arch;
      }
    }

    // 2. 最漫长的重逢（两次独立访问间隔最长 >= 1 天）
    if (arch.totalVisits >= 2 && arch.maxGapDays >= 1) {
      if (!longestReunion || arch.maxGapDays > longestReunion.maxGapDays) {
        longestReunion = arch;
      }
    }

    // 6. 与故乡最远的一夜（仅当已设置故乡，且该城市有实际非转机停留/过夜记录）
    if (homeCanon && !arch.isHometown && arch.totalVisits >= 1) {
      const hasOvernight = arch.visits.some((v) => v.stayDays >= 1 || !v.footprints[0]?.isTransit);
      if (hasOvernight) {
        const distKm = Math.round(haversineDistanceKm(homeCanon.lat, homeCanon.lng, arch.lat, arch.lng));
        if (distKm > 15 && (!furthestNightFromHome || distKm > furthestNightFromHome.distanceKm)) {
          furthestNightFromHome = {
            archive: arch,
            distanceKm: distKm,
          };
        }
      }
    }
  }

  const pickTopCount = (map, minCount = 2) => {
    let best = null;
    for (const item of map.values()) {
      if (item.count >= minCount && (!best || item.count > best.count)) {
        best = item;
      }
    }
    return best;
  };

  const familiarStation = pickTopCount(stationCounts, 2);
  const familiarTerminal = pickTopCount(terminalCounts, 2);
  const repeatedRoute = pickTopCount(routeCounts, 2);

  // === 检测故乡候选城市（按历史顺序最早达到第 3 次独立访问且未跳过的城市） ===
  let hometownCandidate = null;
  if (!homeCanon && userProfile?.autoAskHometown !== false) {
    const skipped = new Set(Array.isArray(userProfile?.skippedHometownCities) ? userProfile.skippedHometownCities : []);
    const eligible = [];
    for (const arch of citiesMap.values()) {
      if (arch.totalVisits >= 3 && !skipped.has(arch.key)) {
        const thirdVisit = arch.visits[2];
        eligible.push({
          archive: arch,
          thirdDate: thirdVisit.arriveDate || '9999-99-99',
          thirdSeq: thirdVisit.chronologicalSeq,
        });
      }
    }
    eligible.sort((a, b) => {
      if (a.thirdDate !== b.thirdDate) return a.thirdDate.localeCompare(b.thirdDate);
      return a.thirdSeq - b.thirdSeq;
    });
    if (eligible.length > 0) {
      hometownCandidate = eligible[0].archive;
    }
  }

  return {
    todayStr,
    homeCanon,
    resCanon,
    citiesMap,
    footprintReunionMap,
    hometownCandidate,
    stats: {
      mostVisitedAway,
      longestReunion,
      familiarStation,
      familiarTerminal,
      repeatedRoute,
      furthestNightFromHome,
      unexpectedReunions: unexpectedList,
    },
  };
}

/**
 * 构建重逢电影字幕文案（普通城市重逢 vs 故乡回家专属文案）
 */
export function buildReunionSubtitle(reunionMeta) {
  if (!reunionMeta || !reunionMeta.isReunion) return null;

  const days = reunionMeta.gapDays || 0;
  const basisNote = reunionMeta.gapBasis === 'leave' ? '离开这里' : '来到这里';

  if (reunionMeta.isHometown) {
    return {
      enItalic: 'Welcome home.',
      title: '欢迎回家。',
      sub: days > 0 ? `距离上一次${basisNote}，已经过去了 ${days} 天。` : '跨越山海，回到最初出发的地方。',
    };
  }

  const enCity = reunionMeta.cityEn || reunionMeta.cityZh;
  const enItalic = reunionMeta.visitNumber % 2 === 0 ? `${enCity}, again.` : `Back to ${enCity}.`;
  let title = '';
  let sub = '';
  if (days >= 60) {
    title = `时隔 ${reunionMeta.spanTextZh}，再次抵达${reunionMeta.cityZh}。`;
    if (reunionMeta.gapBasis !== 'leave') {
      sub = `距上次抵达 ${days} 天`;
    }
  } else if (days > 0) {
    title = `距离上一次${basisNote}，已经过去了 ${days} 天。`;
  } else {
    title = `再次回到${reunionMeta.cityZh}。`;
  }

  return { enItalic, title, sub };
}

/**
 * 「人生初见 · Firsts」预设类型字典
 */
export const FIRSTS_PRESET_TYPES = [
  { id: 'first_solo', label: '第一次独自旅行', en: 'My first journey alone.', zhSub: '第一次，一个人走向远方。', auto: false },
  { id: 'first_abroad', label: '第一次出国', en: 'Beyond the border, for the first time.', zhSub: '第一次跨越国境，踏入陌生的语言与风里。', auto: true },
  { id: 'first_flight', label: '第一次乘坐飞机', en: 'First time above the clouds.', zhSub: '第一次离开地面，穿过云层俯瞰世界。', auto: true },
  { id: 'first_equator', label: '第一次跨越赤道', en: 'Crossing the Equator.', zhSub: '第一次越过赤道，从熟悉的季节进入另一半地球。', auto: true },
  { id: 'first_dateline', label: '第一次跨越日期变更线', en: 'Across the International Date Line.', zhSub: '第一次跨越国际日期变更线，在时间里多出或少去一天。', auto: true },
  { id: 'first_continent', label: '第一次抵达另一个大洲', en: 'A new continent.', zhSub: '第一次踏上另一片大陆的土地。', auto: true },
  { id: 'first_aurora', label: '第一次见到极光', en: 'Under the northern lights.', zhSub: '第一次在极夜的寒风里仰望极光。', auto: false },
  { id: 'first_sea', label: '第一次见到大海', en: 'The first sight of the ocean.', zhSub: '第一次站在海岸线上，听见潮汐的声音。', auto: false },
  { id: 'first_birthday_away', label: '第一次在异国过生日', en: 'A birthday far from home.', zhSub: '第一次在异国的灯火下度过生日。', auto: true },
  { id: 'first_for_someone', label: '第一次为了某个人或某件事奔赴一座城市', en: 'All this way, just to be there.', zhSub: '第一次只为一个人或一件事，奔赴一座城。', auto: false },
  { id: 'custom', label: '自定义纪念节点', en: 'A moment to remember.', zhSub: '旅途中值得被单独铭记的一刻。', auto: false },
];

/**
 * 基于真实旅行数据自动识别可靠的人生初见建议（绝不推断主观经历；大圆推算明确标注“估算”）
 */
export function detectFirstsSuggestions(footprints = [], userProfile = {}, existingFirsts = []) {
  const todayStr = getLocalTodayStr();
  const existingKeys = new Set(existingFirsts.map((f) => f.autoKey || f.presetType));

  const completed = footprints
    .filter((fp) => {
      const isBeyond = fp.shoreType === 'beyond' || fp.status === 'beyond' || fp.status === 'upcoming';
      return !isBeyond && (!fp.date || fp.date <= todayStr);
    })
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  if (completed.length === 0) return [];

  const baseCountry =
    userProfile?.hometown?.country ||
    userProfile?.residence?.country ||
    completed[0]?.country ||
    '';
  const baseCanon = resolveCanonicalCity(
    userProfile?.hometown?.city || completed[0]?.city,
    baseCountry,
    userProfile?.hometown?.lat ?? completed[0]?.lat,
    userProfile?.hometown?.lng ?? completed[0]?.lng
  );
  const baseContinent =
    COUNTRY_ZH_CONTINENT[baseCountry] || CODE_CONTINENT[baseCanon.countryCode] || '';

  const birthMd = userProfile?.birthDate ? userProfile.birthDate.slice(5, 10) : '';

  const suggestions = [];
  let foundAbroad = false;
  let foundFlight = false;
  let foundContinent = false;
  let foundEquator = false;
  let foundDateline = false;
  let foundBdayAway = false;

  for (let i = 0; i < completed.length; i++) {
    const fp = completed[i];
    const canon = resolveCanonicalCity(fp.city, fp.country, fp.lat, fp.lng);

    // 1. 首次乘坐飞机
    if (!foundFlight && fp.transportMode === 'flight') {
      foundFlight = true;
      if (!existingKeys.has('first_flight')) {
        suggestions.push({
          autoKey: 'first_flight',
          presetType: 'first_flight',
          title: '第一次乘坐飞机',
          date: fp.date || '',
          city: fp.city,
          country: fp.country || '',
          lat: fp.lat,
          lng: fp.lng,
          footprintId: fp.id,
          isEstimate: false,
          note: `${fp.originCity ? `${fp.originCity} → ` : ''}${fp.city}`,
        });
      }
    }

    // 2. 首次出国
    if (!foundAbroad && baseCountry && fp.country && fp.country !== baseCountry) {
      foundAbroad = true;
      if (!existingKeys.has('first_abroad')) {
        suggestions.push({
          autoKey: 'first_abroad',
          presetType: 'first_abroad',
          title: '第一次出国',
          date: fp.date || '',
          city: fp.city,
          country: fp.country,
          lat: fp.lat,
          lng: fp.lng,
          footprintId: fp.id,
          isEstimate: false,
          note: `首次抵达 ${fp.country} · ${fp.city}`,
        });
      }
    }

    // 3. 首次抵达另一个大洲
    const cont = COUNTRY_ZH_CONTINENT[fp.country] || CODE_CONTINENT[canon.countryCode] || '';
    if (!foundContinent && baseContinent && cont && cont !== baseContinent) {
      foundContinent = true;
      if (!existingKeys.has('first_continent')) {
        suggestions.push({
          autoKey: 'first_continent',
          presetType: 'first_continent',
          title: `第一次抵达${cont}`,
          date: fp.date || '',
          city: fp.city,
          country: fp.country || '',
          lat: fp.lat,
          lng: fp.lng,
          footprintId: fp.id,
          isEstimate: false,
          note: `从${baseContinent}首次踏上${cont}（${fp.city}）`,
        });
      }
    }

    // 4. 首次在异国过生日（仅当填写了生日且抵达/停留日期恰好覆盖生日且在异国）
    if (!foundBdayAway && birthMd && baseCountry && fp.country && fp.country !== baseCountry && fp.date) {
      const startMd = fp.date.slice(5, 10);
      const endMd = (fp.leaveDate || fp.date).slice(5, 10);
      if (startMd === birthMd || (startMd <= birthMd && birthMd <= endMd && fp.date.slice(0, 4) === (fp.leaveDate || fp.date).slice(0, 4))) {
        foundBdayAway = true;
        if (!existingKeys.has('first_birthday_away')) {
          suggestions.push({
            autoKey: 'first_birthday_away',
            presetType: 'first_birthday_away',
            title: '第一次在异国过生日',
            date: `${fp.date.slice(0, 4)}-${birthMd}`,
            city: fp.city,
            country: fp.country,
            lat: fp.lat,
            lng: fp.lng,
            footprintId: fp.id,
            isEstimate: false,
            note: `在 ${fp.country} · ${fp.city} 度过生日`,
          });
        }
      }
    }

    // 5. 跨越赤道 & 跨越国际日期变更线（依据起终点或航迹点采样，仅起终点推算时明确标注“估算”）
    const hasOrigin = typeof fp.originLat === 'number' && typeof fp.originLng === 'number' && !Number.isNaN(fp.originLat);
    if (hasOrigin) {
      const hasWaypoints = Array.isArray(fp.waypoints) && fp.waypoints.length > 0;
      const pts = generateRoutePoints(
        { lat: fp.originLat, lng: fp.originLng },
        { lat: fp.lat, lng: fp.lng },
        fp.transportMode || 'flight',
        fp.waypoints || [],
        40
      );
      let prevLL = null;
      for (const v of pts) {
        const ll = vector3ToLatLng(v);
        if (prevLL) {
          if (!foundEquator && ((prevLL.lat > 0 && ll.lat <= 0) || (prevLL.lat < 0 && ll.lat >= 0))) {
            foundEquator = true;
            if (!existingKeys.has('first_equator')) {
              suggestions.push({
                autoKey: 'first_equator',
                presetType: 'first_equator',
                title: '第一次跨越赤道',
                date: fp.date || '',
                city: fp.city,
                country: fp.country || '',
                lat: 0,
                lng: ll.lng,
                footprintId: fp.id,
                isEstimate: !hasWaypoints,
                note: `${fp.originCity || '出发地'} → ${fp.city}${!hasWaypoints ? '（按大圆航线估算）' : ''}`,
              });
            }
          }
          if (!foundDateline && Math.abs(ll.lng - prevLL.lng) > 180) {
            foundDateline = true;
            if (!existingKeys.has('first_dateline')) {
              suggestions.push({
                autoKey: 'first_dateline',
                presetType: 'first_dateline',
                title: '第一次跨越日期变更线',
                date: fp.date || '',
                city: fp.city,
                country: fp.country || '',
                lat: (prevLL.lat + ll.lat) * 0.5,
                lng: 180,
                footprintId: fp.id,
                isEstimate: !hasWaypoints,
                note: `${fp.originCity || '出发地'} → ${fp.city}${!hasWaypoints ? '（按大圆航线估算）' : ''}`,
              });
            }
          }
        }
        prevLL = ll;
      }
    }
  }

  return suggestions;
}
