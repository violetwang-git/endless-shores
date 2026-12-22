import { haversineDistanceKm, EARTH_CIRCUMFERENCE_KM, TRANSPORT_MODES, normalizeCityName } from '../utils/geo.js';
import { getDemoDataset } from '../data/cities.js';

const DB_NAME = 'TerraTraceDB';
const DB_VERSION = 2;

/**
 * 打开或升级原生 IndexedDB (v2: 地图数据、media 独立原图库、snapshots 自动快照库)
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
      if (!db.objectStoreNames.contains('media')) {
        db.createObjectStore('media', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('snapshots')) {
        db.createObjectStore('snapshots', { keyPath: 'id' });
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
 * 规范化历史数据字段（确保五态、造访次数、票根、音乐与照片引用向后兼容）
 */
function normalizeFootprint(fp, mediaMap) {
  const status = fp.status || (fp.shoreType === 'beyond' ? 'beyond' : 'arrived');
  const shoreType = status === 'beyond' || status === 'upcoming' ? 'beyond' : 'this';

  // 将分离存储的 media 还原或兼容内嵌 photos
  let photos = Array.isArray(fp.photos) ? fp.photos : [];
  if (Array.isArray(fp.photoIds) && fp.photoIds.length > 0 && mediaMap) {
    const hydrated = fp.photoIds
      .map((pid) => mediaMap.get(pid))
      .filter(Boolean);
    if (hydrated.length > 0) {
      photos = hydrated;
    }
  }

  return {
    ...fp,
    status,
    shoreType,
    arrivalDate: fp.arrivalDate || '',
    leaveDate: fp.leaveDate || '',
    departureTime: fp.departureTime || '',
    arrivalTime: fp.arrivalTime || '',
    isTransit: Boolean(fp.isTransit),
    stationName: fp.stationName || '',
    specialReunion: Boolean(fp.specialReunion),
    specialReunionNote: fp.specialReunionNote || '',
    pinned: Boolean(fp.pinned),
    createdAt: fp.createdAt || fp.updatedAt || Date.now(),
    visitCount: Math.max(1, Number(fp.visitCount) || 1),
    wishCreatedAt: fp.wishCreatedAt || fp.date || new Date().toISOString().slice(0, 10),
    wishNote: fp.wishNote || (shoreType === 'beyond' ? fp.notes || '' : ''),
    song: fp.song || '',
    ambientSound: fp.ambientSound || '',
    ticket: fp.ticket || null,
    photos,
  };
}

/**
 * 将足迹中的照片分离写入独立的 media ObjectStore，返回轻量索引记录
 */
async function persistFootprintWithMediaSplit(fp) {
  const photos = Array.isArray(fp.photos) ? fp.photos : [];
  const photoIds = [];
  for (const p of photos) {
    const pid = p.id || `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    photoIds.push(pid);
    await putToStore('media', {
      id: pid,
      name: p.name || 'photo.webp',
      dataUrl: p.dataUrl,
      width: p.width || 0,
      height: p.height || 0,
      updatedAt: Date.now(),
    });
  }

  const lightweightRecord = {
    ...fp,
    id: fp.id || `fp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    status: fp.status || (fp.shoreType === 'beyond' ? 'beyond' : 'arrived'),
    shoreType:
      fp.status === 'beyond' || fp.status === 'upcoming'
        ? 'beyond'
        : fp.shoreType === 'beyond'
          ? 'beyond'
          : 'this',
    photoIds,
    // 在 IndexedDB 主记录中不重复冗余存储大图 DataURL，真正实现图数分离
    photos: [],
    createdAt: fp.createdAt || Date.now(),
    updatedAt: Date.now(),
  };

  await putToStore('footprints', lightweightRecord);
  return { ...lightweightRecord, photos };
}

/**
 * 读取完整数据集（自动合并 media 原图库 + 历史快照列表）
 */
export async function loadAllData() {
  const metas = await getAllFromStore('meta');
  const initMeta = metas.find((m) => m.key === 'initialized');
  let trips = await getAllFromStore('trips');
  let rawFootprints = await getAllFromStore('footprints');

  if (!initMeta && rawFootprints.length === 0) {
    const demo = getDemoDataset();
    for (const t of demo.trips) await putToStore('trips', t);
    for (const f of demo.footprints) {
      await persistFootprintWithMediaSplit(f);
    }
    await putToStore('meta', { key: 'initialized', value: true, updatedAt: Date.now() });
    trips = demo.trips;
    rawFootprints = await getAllFromStore('footprints');
  }

  const mediaItems = await getAllFromStore('media');
  const mediaMap = new Map(mediaItems.map((m) => [m.id, m]));

  // 自动迁移老版本内嵌照片到独立 media store
  const footprints = [];
  for (const raw of rawFootprints) {
    if (Array.isArray(raw.photos) && raw.photos.length > 0 && (!raw.photoIds || raw.photoIds.length === 0)) {
      const migrated = await persistFootprintWithMediaSplit(raw);
      footprints.push(normalizeFootprint(migrated, mediaMap));
    } else {
      footprints.push(normalizeFootprint(raw, mediaMap));
    }
  }

  const settingsMeta = metas.find((m) => m.key === 'settings');
  const settings = {
    edition: 'splendid', // 'splendid' | 'physical' | 'political'
    bloomStrength: 0.92,
    autoRotate: true,
    showClouds: true,
    sunAngle: 35,
    gistToken: '',
    gistId: '',
    ...(settingsMeta?.value || {}),
  };

  const profileMeta = metas.find((m) => m.key === 'userProfile');
  const userProfile = {
    birthDate: '',
    hometown: null, // { city, cityEn, country, lat, lng } | null
    residence: null, // { city, cityEn, country, lat, lng } | null
    timelineStartYear: null,
    autoAskHometown: true,
    skippedHometownCities: [],
    timelineViewMode: 'yearly', // 'yearly' | 'cumulative'
    timelineAxisMode: 'year', // 'year' | 'age'
    showReunionSubtitles: true,
    showChapterSubtitles: true,
    showChapterStats: true,
    showFirstsSubtitles: true,
    enableHometownPrologue: true,
    enableAutoEpilogue: true,
    ignoredAutoFirstKeys: [],
    ...(profileMeta?.value || {}),
  };

  const firstsMeta = metas.find((m) => m.key === 'firsts');
  const firsts = Array.isArray(firstsMeta?.value) ? firstsMeta.value : [];

  footprints.sort((a, b) => {
    const da = a.date || '0000-00-00';
    const db = b.date || '0000-00-00';
    if (da !== db) return da.localeCompare(db);
    return (a.order || 0) - (b.order || 0);
  });

  trips.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));

  const snapshots = await getAllFromStore('snapshots');
  snapshots.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return { trips, footprints, settings, userProfile, firsts, snapshots };
}

export async function saveSettings(settings) {
  await putToStore('meta', { key: 'settings', value: settings, updatedAt: Date.now() });
}

export async function saveUserProfile(userProfile) {
  await putToStore('meta', { key: 'userProfile', value: userProfile, updatedAt: Date.now() });
}

export async function saveFirstsList(firsts) {
  await putToStore('meta', { key: 'firsts', value: Array.isArray(firsts) ? firsts : [], updatedAt: Date.now() });
}

/**
 * 检测同日期、同起点、同终点的同向重复路线（允许往返与不同中转，编辑时排除自身）
 */
export function findDuplicateRouteFootprint(footprints, { date, originCity, city, excludeId = '' }) {
  const normOrigin = normalizeCityName(originCity || '');
  const normCity = normalizeCityName(city || '');
  const targetDate = (date || '').trim();
  if (!normOrigin || !normCity || !targetDate) return null;

  return (
    footprints.find((f) => {
      if (excludeId && f.id === excludeId) return false;
      const fOrigin = normalizeCityName(f.originCity || '');
      const fCity = normalizeCityName(f.city || '');
      return (f.date || '').trim() === targetDate && fOrigin === normOrigin && fCity === normCity;
    }) || null
  );
}

/**
 * 自动计算行程开始与结束日期（跨日/跨年份支持；尊重手动日期锁定）
 */
export async function recalculateTripDates(tripId, forceAuto = false) {
  if (!tripId) return null;
  const trips = await getAllFromStore('trips');
  const trip = trips.find((t) => t.id === tripId);
  if (!trip) return null;
  if (!forceAuto && trip.manualDateLocked) return trip;

  const fps = (await getAllFromStore('footprints')).filter((f) => f.tripId === tripId);
  if (fps.length === 0) {
    if (forceAuto && trip.manualDateLocked) {
      const unlocked = { ...trip, manualDateLocked: false, updatedAt: Date.now() };
      await putToStore('trips', unlocked);
      return unlocked;
    }
    return trip;
  }

  let minStart = '';
  let maxEnd = '';
  for (const f of fps) {
    const dep = (f.date || '').trim();
    const arr = (f.arrivalDate || f.date || '').trim();
    if (dep && (!minStart || dep < minStart)) minStart = dep;
    if (arr && (!maxEnd || arr > maxEnd)) maxEnd = arr;
  }

  const nextTrip = {
    ...trip,
    startDate: minStart || trip.startDate || '',
    endDate: maxEnd || minStart || trip.endDate || '',
    manualDateLocked: forceAuto ? false : Boolean(trip.manualDateLocked),
    updatedAt: Date.now(),
  };
  await putToStore('trips', nextTrip);
  return nextTrip;
}

export async function saveFootprint(fp) {
  const saved = await persistFootprintWithMediaSplit(fp);
  if (saved.tripId) {
    await recalculateTripDates(saved.tripId, false);
  }
  await scheduleAutoSnapshot('更新足迹');
  return saved;
}

export async function removeFootprint(id) {
  const fps = await getAllFromStore('footprints');
  const existing = fps.find((f) => f.id === id);
  await deleteFromStore('footprints', id);
  if (existing?.tripId) {
    await recalculateTripDates(existing.tripId, false);
  }
  await scheduleAutoSnapshot('移除足迹');
}

export async function saveTrip(trip) {
  const record = {
    ...trip,
    id: trip.id || `trip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    updatedAt: Date.now(),
  };
  await putToStore('trips', record);
  await scheduleAutoSnapshot('更新行程');
  return record;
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
  await scheduleAutoSnapshot('移除行程');
}

let snapshotTimer = null;
async function scheduleAutoSnapshot(reason = '自动备份') {
  clearTimeout(snapshotTimer);
  snapshotTimer = setTimeout(async () => {
    try {
      await createSnapshotNow(reason);
    } catch (e) {
      console.warn('[Snapshot] 自动快照提示:', e);
    }
  }, 1200);
}

/**
 * 创建轻量级地理数据自动快照（保留最近 10 份历史版本，秒级恢复）
 */
export async function createSnapshotNow(reason = '手动快照') {
  const trips = await getAllFromStore('trips');
  const footprints = await getAllFromStore('footprints');
  const metas = await getAllFromStore('meta');
  const userProfile = metas.find((m) => m.key === 'userProfile')?.value || null;
  const firsts = metas.find((m) => m.key === 'firsts')?.value || [];
  const snap = {
    id: `snap-${Date.now()}`,
    createdAt: Date.now(),
    reason,
    tripsCount: trips.length,
    footprintsCount: footprints.length,
    trips,
    footprints,
    userProfile,
    firsts,
  };
  await putToStore('snapshots', snap);

  const all = await getAllFromStore('snapshots');
  all.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  for (let i = 10; i < all.length; i++) {
    await deleteFromStore('snapshots', all[i].id);
  }
  return snap;
}

export async function restoreSnapshotById(snapId) {
  const all = await getAllFromStore('snapshots');
  const target = all.find((s) => s.id === snapId);
  if (!target) throw new Error('未找到指定的历史快照');
  await clearStore('trips');
  await clearStore('footprints');
  for (const t of target.trips || []) await putToStore('trips', t);
  for (const f of target.footprints || []) await putToStore('footprints', f);
  if (target.userProfile) await saveUserProfile(target.userProfile);
  if (Array.isArray(target.firsts)) await saveFirstsList(target.firsts);
}

export async function resetWithDemoData() {
  await clearStore('trips');
  await clearStore('footprints');
  const demo = getDemoDataset();
  for (const t of demo.trips) await putToStore('trips', t);
  for (const f of demo.footprints) {
    await persistFootprintWithMediaSplit(f);
  }
  await putToStore('meta', { key: 'initialized', value: true, updatedAt: Date.now() });
}

export async function clearAllUserData() {
  await clearStore('trips');
  await clearStore('footprints');
  await clearStore('media');
  await deleteFromStore('meta', 'userProfile');
  await deleteFromStore('meta', 'firsts');
  await putToStore('meta', { key: 'initialized', value: true, updatedAt: Date.now() });
}

/**
 * 客户端智能压缩上传图片
 */
export function compressImageFile(file, maxDim = 1600, quality = 0.84) {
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
 * 导出完整私人档案或公开脱敏分享包
 * @param {boolean} publicMode 为 true 时隐藏精确坐标小数位、隐藏未来彼岸计划与私人随笔
 */
export async function exportBackupJson(publicMode = false) {
  const { trips, footprints, settings, userProfile, firsts } = await loadAllData();

  let exportedFootprints = footprints;
  let exportedProfile = userProfile;
  let exportedFirsts = firsts;
  if (publicMode) {
    exportedFootprints = footprints
      .filter((fp) => fp.shoreType !== 'beyond')
      .map((fp) => ({
        ...fp,
        lat: Number(fp.lat.toFixed(1)), // 模糊至城市级，隐藏精确地址坐标
        lng: Number(fp.lng.toFixed(1)),
        notes: '',
        wishNote: '',
        specialReunionNote: '',
        ticket: null,
        photos: [],
        photoIds: [],
      }));
    exportedProfile = {
      ...userProfile,
      birthDate: '',
      hometown: null,
      residence: null,
    };
    exportedFirsts = (firsts || []).map((item) => ({
      ...item,
      note: '',
      photoDataUrl: '',
    }));
  }

  const payload = {
    app: 'EndlessShores-DigitalMuseum',
    version: '3.2.0',
    publicShare: publicMode,
    exportedAt: new Date().toISOString(),
    settings: publicMode ? { ...settings, gistToken: '', gistId: '' } : settings,
    userProfile: exportedProfile,
    firsts: exportedFirsts,
    trips,
    footprints: exportedFootprints,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = publicMode
    ? `无尽的彼岸-公开分享版-${stamp}.json`
    : `无尽的彼岸-完整私人档案-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * 从 JSON 备份文件导入恢复（兼容 v1/v2/v3 所有历史格式）
 */
export async function importBackupJson(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!parsed || !Array.isArray(parsed.footprints)) {
    throw new Error('无效的档案文件格式：缺少 footprints 数据');
  }
  await clearStore('trips');
  await clearStore('footprints');
  for (const t of parsed.trips || []) {
    await putToStore('trips', t);
  }
  for (const fp of parsed.footprints) {
    await persistFootprintWithMediaSplit(fp);
  }
  if (parsed.settings) {
    await saveSettings(parsed.settings);
  }
  if (parsed.userProfile) {
    await saveUserProfile(parsed.userProfile);
  }
  if (Array.isArray(parsed.firsts)) {
    await saveFirstsList(parsed.firsts);
  }
  await putToStore('meta', { key: 'initialized', value: true, updatedAt: Date.now() });
  await createSnapshotNow('导入档案前/后存档');
}

/**
 * 可选：直连用户私有 GitHub Gist 进行跨设备云同步（零第三方服务器）
 */
export async function syncToGitHubGist(token, existingGistId = '') {
  if (!token) throw new Error('请先填写 GitHub Personal Access Token (需 gist 权限)');
  const { trips, footprints, settings, userProfile, firsts } = await loadAllData();
  // 轻量云同步默认同步地理索引与故事文字（避免超出 Gist 单文件大小限制）
  const lightFootprints = footprints.map((fp) => ({ ...fp, photos: [] }));
  const lightFirsts = (firsts || []).map((item) => ({ ...item, photoDataUrl: '' }));
  const content = JSON.stringify(
    {
      app: 'EndlessShores-DigitalMuseum',
      version: '3.2.0',
      syncedAt: new Date().toISOString(),
      trips,
      footprints: lightFootprints,
      userProfile,
      firsts: lightFirsts,
      settings: { ...settings, gistToken: '' },
    },
    null,
    2
  );

  const method = existingGistId ? 'PATCH' : 'POST';
  const endpoint = existingGistId
    ? `https://api.github.com/gists/${existingGistId}`
    : 'https://api.github.com/gists';

  const resp = await fetch(endpoint, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      description: 'Endless Shores · 无尽的彼岸 旅行数字博物馆云端存档',
      public: false,
      files: {
        'endless-shores-archive.json': { content },
      },
    }),
  });
  if (!resp.ok) {
    throw new Error(`GitHub Gist 同步失败 (${resp.status})`);
  }
  const data = await resp.json();
  return data.id;
}

export async function pullFromGitHubGist(token, gistId) {
  if (!gistId) throw new Error('请填写要拉取的 Gist ID');
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const resp = await fetch(`https://api.github.com/gists/${gistId}`, { headers });
  if (!resp.ok) throw new Error(`拉取 Gist 失败 (${resp.status})`);
  const data = await resp.json();
  const fileObj = data.files?.['endless-shores-archive.json'] || Object.values(data.files || {})[0];
  if (!fileObj?.content) throw new Error('Gist 中未找到有效存档文件');
  const parsed = JSON.parse(fileObj.content);
  if (!Array.isArray(parsed.footprints)) throw new Error('存档格式无效');

  await clearStore('trips');
  await clearStore('footprints');
  for (const t of parsed.trips || []) await putToStore('trips', t);
  for (const fp of parsed.footprints) await persistFootprintWithMediaSplit(fp);
  if (parsed.userProfile) await saveUserProfile(parsed.userProfile);
  if (Array.isArray(parsed.firsts)) await saveFirstsList(parsed.firsts);
}

/**
 * 计算两日期之间相差天数（用于「你用了 N 天，抵达了曾经向往的地方」）
 */
export function daysBetweenDates(startDateStr, endDateStr) {
  const t1 = Date.parse(startDateStr || '');
  const t2 = Date.parse(endDateStr || '');
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 1;
  return Math.max(1, Math.round(Math.abs(t2 - t1) / (1000 * 60 * 60 * 24)));
}

/**
 * 计算所有有效路段、分类交通方式里程、总体统计与成就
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

  const legs = [];
  const tripPrevMap = new Map();

  for (const fp of footprints) {
    const isBeyond = fp.status === 'beyond' || fp.status === 'upcoming' || fp.shoreType === 'beyond';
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
          status: fp.status || (isBeyond ? 'beyond' : 'arrived'),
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

  const achievements = [
    {
      id: 'ach-first-step',
      icon: '◈',
      title: '初探星球',
      desc: '点亮你的第一处此岸记忆',
      unlocked: thisShoreCount >= 1,
      progress: `${Math.min(1, thisShoreCount)} / 1 处`,
    },
    {
      id: 'ach-sky-voyager',
      icon: '✈',
      title: '云端巡航者',
      desc: '累计航空飞行轨迹突破 8,000 公里',
      unlocked: (byModeKm.flight || 0) >= 8000,
      progress: `${Math.round(byModeKm.flight || 0).toLocaleString()} / 8,000 km`,
    },
    {
      id: 'ach-land-cruiser',
      icon: '〰',
      title: '陆地巡洋舰',
      desc: '高铁、自驾或骑行贴地探索超过 1,000 公里',
      unlocked: groundKm >= 1000,
      progress: `${groundKm.toLocaleString()} / 1,000 km`,
    },
    {
      id: 'ach-multi-modal',
      icon: '◎',
      title: '全地形旅人',
      desc: '体验至少 3 种不同的交通出行方式',
      unlocked: Object.values(byModeCount).filter((c) => c > 0).length >= 3,
      progress: `${Object.values(byModeCount).filter((c) => c > 0).length} / 3 种`,
    },
    {
      id: 'ach-globetrotter',
      icon: '✧',
      title: '无界环球家',
      desc: '点亮 4 个及以上不同国家或地区版图',
      unlocked: countriesSet.size >= 4,
      progress: `${countriesSet.size} / 4 国`,
    },
    {
      id: 'ach-polar-aurora',
      icon: '✦',
      title: '极境追光者',
      desc: '足迹抵达北纬 60° 或南纬 50° 极境',
      unlocked: thisShoreCount > 0 && (maxLat >= 60 || minLat <= -50),
      progress: thisShoreCount > 0 ? `极纬 ${maxLat.toFixed(1)}°` : '尚未出发',
    },
  ];

  // 按标准化地名聚合「此岸」城市（合并重复地名如 成都 / 成都市，累计总造访次数）
  const cityAggMap = new Map();
  for (const fp of footprints) {
    if (fp.status === 'beyond' || fp.status === 'upcoming' || fp.shoreType === 'beyond') continue;
    const norm = normalizeCityName(fp.city) || fp.city;
    if (!cityAggMap.has(norm)) {
      cityAggMap.set(norm, {
        normCity: norm,
        displayCity: norm,
        country: fp.country,
        latest: fp,
        visits: [],
        totalVisits: 0,
      });
    }
    const entry = cityAggMap.get(norm);
    entry.visits.push(fp);
    entry.totalVisits += Math.max(1, Number(fp.visitCount) || 1);
    entry.latest = fp; // footprints 已按时间升序排列，最后一个即最近一次
    if (!entry.country && fp.country) entry.country = fp.country;
  }
  const aggregatedThisShores = Array.from(cityAggMap.values());

  return {
    countriesCount: countriesSet.size,
    countriesList: Array.from(countriesSet),
    citiesCount: citiesSet.size,
    footprintsCount: footprints.length,
    thisShoreCount,
    beyondShoreCount,
    aggregatedThisShores,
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
