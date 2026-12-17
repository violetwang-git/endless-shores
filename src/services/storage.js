import { haversineDistanceKm, EARTH_CIRCUMFERENCE_KM, TRANSPORT_MODES } from '../utils/geo.js';
import { getDemoDataset } from '../data/cities.js';

const DB_NAME = 'TerraTraceDB';
const DB_VERSION = 1;

/**
 * 打开或升级原生 IndexedDB
 */
function openDatabase() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('footprints')) {
        db.createObjectStore('footprints', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('trips')) {
        db.createObjectStore('trips', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllFromStore(storeName) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function putToStore(storeName, item) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve(item);
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName, key) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function clearStore(storeName) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * 读取完整数据集（首次启动若未初始化则写入精选多交通演示数据）
 */
export async function loadAllData() {
  const metas = await getAllFromStore('meta');
  const initMeta = metas.find((m) => m.key === 'initialized');
  let trips = await getAllFromStore('trips');
  let footprints = await getAllFromStore('footprints');

  if (!initMeta && footprints.length === 0) {
    const demo = getDemoDataset();
    for (const t of demo.trips) await putToStore('trips', t);
    for (const f of demo.footprints) await putToStore('footprints', f);
    await putToStore('meta', { key: 'initialized', value: true, updatedAt: Date.now() });
    trips = demo.trips;
    footprints = demo.footprints;
  }

  const settingsMeta = metas.find((m) => m.key === 'settings');
  const settings = settingsMeta?.value || {
    visualMode: 'fusion', // 'fusion' | 'realistic' | 'holo'
    bloomStrength: 0.92,
    autoRotate: true,
    showClouds: true,
    sunAngle: 35,
  };

  // 按日期与行程内序号稳定排序
  footprints.sort((a, b) => {
    const da = a.date || '0000-00-00';
    const db = b.date || '0000-00-00';
    if (da !== db) return da.localeCompare(db);
    return (a.order || 0) - (b.order || 0);
  });

  trips.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
  return { trips, footprints, settings };
}

export async function saveSettings(settings) {
  await putToStore('meta', { key: 'settings', value: settings, updatedAt: Date.now() });
}

export async function saveFootprint(fp) {
  const record = {
    ...fp,
    id: fp.id || `fp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    updatedAt: Date.now(),
  };
  return putToStore('footprints', record);
}

export async function removeFootprint(id) {
  return deleteFromStore('footprints', id);
}

export async function saveTrip(trip) {
  const record = {
    ...trip,
    id: trip.id || `trip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    updatedAt: Date.now(),
  };
  return putToStore('trips', record);
}

export async function removeTrip(tripId, deleteStops = false) {
  await deleteFromStore('trips', tripId);
  const fps = await getAllFromStore('footprints');
  for (const fp of fps) {
    if (fp.tripId === tripId) {
      if (deleteStops) {
        await deleteFromStore('footprints', fp.id);
      } else {
        await putToStore('footprints', { ...fp, tripId: '' });
      }
    }
  }
}

export async function resetWithDemoData() {
  await clearStore('trips');
  await clearStore('footprints');
  const demo = getDemoDataset();
  for (const t of demo.trips) await putToStore('trips', t);
  for (const f of demo.footprints) await putToStore('footprints', f);
  await putToStore('meta', { key: 'initialized', value: true, updatedAt: Date.now() });
}

export async function clearAllUserData() {
  await clearStore('trips');
  await clearStore('footprints');
  await putToStore('meta', { key: 'initialized', value: true, updatedAt: Date.now() });
}

/**
 * 客户端智能压缩上传图片（最长边 1500px，WebP/JPEG 质量 0.82），确保存入数百张照片依然极速流畅
 */
export function compressImageFile(file, maxDim = 1500, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('解码图片失败'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/webp', quality);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        resolve({
          id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name || 'photo.webp',
          dataUrl,
          width,
          height,
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * 一键导出完整 JSON 备份包
 */
export async function exportBackupJson() {
  const { trips, footprints, settings } = await loadAllData();
  const payload = {
    app: 'EndlessShores-3D-Earth',
    version: '2.0.0',
    exportedAt: new Date().toISOString(),
    settings,
    trips,
    footprints,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `无尽的彼岸-足迹分享包-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * 从备份 JSON 文件恢复数据
 */
export async function importBackupJson(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!parsed || !Array.isArray(parsed.footprints)) {
    throw new Error('无效的备份文件格式：缺少 footprints 数组');
  }
  await clearStore('trips');
  await clearStore('footprints');
  for (const t of parsed.trips || []) {
    await putToStore('trips', t);
  }
  for (const fp of parsed.footprints) {
    await putToStore('footprints', fp);
  }
  if (parsed.settings) {
    await saveSettings(parsed.settings);
  }
  await putToStore('meta', { key: 'initialized', value: true, updatedAt: Date.now() });
}

/**
 * 计算所有有效路段、分类交通方式里程、总体统计与「旅行护照成就勋章」
 */
export function computeAnalytics(footprints, trips = []) {
  const countriesSet = new Set();
  const citiesSet = new Set();
  let thisShoreCount = 0;
  let beyondShoreCount = 0;
  let photoCount = 0;
  let maxLat = -90;
  let minLat = 90;

  const byModeKm = {};
  const byModeCount = {};
  Object.keys(TRANSPORT_MODES).forEach((k) => {
    byModeKm[k] = 0;
    byModeCount[k] = 0;
  });

  // 解析所有轨迹路段（此岸与彼岸分别标记，仅将此岸实际里程计入总里程）
  const legs = [];
  const tripPrevMap = new Map();

  for (const fp of footprints) {
    const isBeyond = fp.shoreType === 'beyond';
    if (isBeyond) {
      beyondShoreCount++;
    } else {
      thisShoreCount++;
      if (fp.country) countriesSet.add(fp.country);
      if (fp.city) citiesSet.add(`${fp.country || ''}:${fp.city}`);
      if (typeof fp.lat === 'number') {
        if (fp.lat > maxLat) maxLat = fp.lat;
        if (fp.lat < minLat) minLat = fp.lat;
      }
    }
    photoCount += Array.isArray(fp.photos) ? fp.photos.length : 0;

    let fromLat = typeof fp.originLat === 'number' && !Number.isNaN(fp.originLat) ? fp.originLat : null;
    let fromLng = typeof fp.originLng === 'number' && !Number.isNaN(fp.originLng) ? fp.originLng : null;
    let fromCity = fp.originCity || '';

    if ((fromLat === null || fromLng === null) && fp.tripId && tripPrevMap.has(fp.tripId)) {
      const prev = tripPrevMap.get(fp.tripId);
      fromLat = prev.lat;
      fromLng = prev.lng;
      fromCity = prev.city;
    }

    if (fp.tripId) {
      tripPrevMap.set(fp.tripId, fp);
    }

    if (fromLat !== null && fromLng !== null) {
      const distKm = haversineDistanceKm(fromLat, fromLng, fp.lat, fp.lng);
      if (distKm > 1.0) {
        const mode = TRANSPORT_MODES[fp.transportMode] ? fp.transportMode : 'flight';
        if (!isBeyond) {
          byModeKm[mode] = (byModeKm[mode] || 0) + distKm;
          byModeCount[mode] = (byModeCount[mode] || 0) + 1;
        }
        legs.push({
          id: `leg-${fp.id}`,
          footprintId: fp.id,
          tripId: fp.tripId || '',
          isBeyond,
          mode,
          transportNote: fp.transportNote || '',
          fromCity: fromCity || '出发地',
          toCity: fp.city,
          from: { lat: fromLat, lng: fromLng },
          to: { lat: fp.lat, lng: fp.lng },
          waypoints: fp.waypoints || [],
          distanceKm: Math.round(distKm),
          date: fp.date || '',
        });
      }
    }
  }

  const totalKm = Math.round(Object.values(byModeKm).reduce((s, v) => s + v, 0));
  const earthCircles = Number((totalKm / EARTH_CIRCUMFERENCE_KM).toFixed(2));
  const groundKm = Math.round(
    (byModeKm.train || 0) + (byModeKm.car || 0) + (byModeKm.bike || 0) + (byModeKm.walk || 0)
  );

  // 自动判定 8 枚炫酷旅行护照成就勋章
  const achievements = [
    {
      id: 'ach-first-step',
      icon: '🌍',
      title: '初探星球',
      desc: '在 3D 地球上点亮你的第一处人生足迹',
      unlocked: footprints.length >= 1,
      progress: `${Math.min(1, footprints.length)} / 1 处足迹`,
    },
    {
      id: 'ach-sky-voyager',
      icon: '✈️',
      title: '云端巡航者',
      desc: '累计航空飞行轨迹突破 8,000 公里',
      unlocked: (byModeKm.flight || 0) >= 8000,
      progress: `${Math.round(byModeKm.flight || 0).toLocaleString()} / 8,000 km`,
    },
    {
      id: 'ach-land-cruiser',
      icon: '🚄',
      title: '陆地巡洋舰',
      desc: '体验高铁、自驾或骑行贴地探索超过 1,000 公里',
      unlocked: groundKm >= 1000,
      progress: `${groundKm.toLocaleString()} / 1,000 km`,
    },
    {
      id: 'ach-multi-modal',
      icon: '🧭',
      title: '全地形旅人',
      desc: '解锁至少 3 种不同的交通出行方式',
      unlocked: Object.values(byModeCount).filter((c) => c > 0).length >= 3,
      progress: `${Object.values(byModeCount).filter((c) => c > 0).length} / 3 种交通`,
    },
    {
      id: 'ach-globetrotter',
      icon: '🛂',
      title: '无界环球家',
      desc: '点亮 4 个及以上不同国家或地区版图',
      unlocked: countriesSet.size >= 4,
      progress: `${countriesSet.size} / 4 个国家地区`,
    },
    {
      id: 'ach-polar-aurora',
      icon: '🌌',
      title: '极境追光者',
      desc: '足迹抵达北纬 60° 或南纬 50° 以上的高纬极境',
      unlocked: footprints.length > 0 && (maxLat >= 60 || minLat <= -50),
      progress: footprints.length > 0 ? `最高纬度 ${maxLat.toFixed(1)}°` : '尚未出发',
    },
    {
      id: 'ach-earth-orbit',
      icon: '🪐',
      title: '行星环游记',
      desc: '累计旅行里程突破 20,000 公里（半圈地球赤道）',
      unlocked: totalKm >= 20000,
      progress: `${totalKm.toLocaleString()} / 20,000 km`,
    },
    {
      id: 'ach-memory-keeper',
      icon: '📸',
      title: '光影手账师',
      desc: '创建至少 2 个专题行程专辑或上传珍藏旅行照片',
      unlocked: trips.length >= 2 || photoCount >= 1,
      progress: `${trips.length} 个行程 · ${photoCount} 张照片`,
    },
  ];

  return {
    countriesCount: countriesSet.size,
    countriesList: Array.from(countriesSet),
    citiesCount: citiesSet.size,
    footprintsCount: footprints.length,
    thisShoreCount,
    beyondShoreCount,
    tripsCount: trips.length,
    photoCount,
    totalKm,
    earthCircles,
    byModeKm,
    byModeCount,
    legs,
    achievements,
    unlockedAchievements: achievements.filter((a) => a.unlocked).length,
  };
}
