/**
 * 轻量化多维排序与中英城市拼音 A–Z 索引工具（零外部依赖）
 */

const zhCollator = new Intl.Collator('zh-Hans-CN', { sensitivity: 'base' });

// 汉语拼音 A-Z 首字母边界汉字锚点（无 I/U/V 声母）
const PINYIN_ANCHORS = [
  ['A', '阿'], ['B', '八'], ['C', '嚓'], ['D', '哒'], ['E', '妸'],
  ['F', '发'], ['G', '旮'], ['H', '哈'], ['J', '击'], ['K', '喀'],
  ['L', '垃'], ['M', '妈'], ['N', '拿'], ['O', '哦'], ['P', '啪'],
  ['Q', '期'], ['R', '然'], ['S', '撒'], ['T', '塌'], ['W', '挖'],
  ['X', '昔'], ['Y', '压'], ['Z', '匝'],
];

// 常见多音字地名修正映射
const CITY_INITIAL_OVERRIDES = {
  重庆: 'C',
  长沙: 'C',
  长春: 'C',
  长治: 'C',
  厦: 'X',
  厦门: 'X',
  成都: 'C',
  西安: 'X',
  拉萨: 'L',
  齐齐哈尔: 'Q',
};

export function getCityInitial(name = '') {
  const s = String(name).trim();
  if (!s) return '#';
  for (const [k, v] of Object.entries(CITY_INITIAL_OVERRIDES)) {
    if (s.startsWith(k)) return v;
  }
  const ch = s[0];
  if (/[A-Za-z]/.test(ch)) return ch.toUpperCase();
  if (/[\u4e00-\u9fff]/.test(ch)) {
    for (let i = PINYIN_ANCHORS.length - 1; i >= 0; i--) {
      if (zhCollator.compare(ch, PINYIN_ANCHORS[i][1]) >= 0) {
        return PINYIN_ANCHORS[i][0];
      }
    }
    return 'A';
  }
  return '#';
}

export function compareLocale(a = '', b = '') {
  return zhCollator.compare(String(a), String(b));
}

export function sortTripsList(trips, statsMap, mode = 'start_desc') {
  const list = [...trips];
  list.sort((a, b) => {
    if (mode === 'start_asc') {
      return (a.startDate || '9999').localeCompare(b.startDate || '9999');
    }
    if (mode === 'name_asc') {
      return compareLocale(a.title, b.title);
    }
    if (mode === 'km_desc') {
      const ka = statsMap.get(a.id)?.km || 0;
      const kb = statsMap.get(b.id)?.km || 0;
      if (kb !== ka) return kb - ka;
    }
    // 默认 start_desc
    return (b.startDate || '').localeCompare(a.startDate || '');
  });
  return list;
}

export function sortThisShoresList(aggList, mode = 'pinyin_asc') {
  const list = [...aggList];
  list.sort((a, b) => {
    if (mode === 'date_desc') {
      return (b.latest?.date || '').localeCompare(a.latest?.date || '');
    }
    if (mode === 'visits_desc') {
      if (b.totalVisits !== a.totalVisits) return b.totalVisits - a.totalVisits;
      return compareLocale(a.displayCity, b.displayCity);
    }
    if (mode === 'country_asc') {
      const c = compareLocale(a.country || 'zzz', b.country || 'zzz');
      if (c !== 0) return c;
    }
    // 默认 pinyin_asc：先比拼音首字母，再本地语言排序
    const ia = getCityInitial(a.displayCity);
    const ib = getCityInitial(b.displayCity);
    if (ia !== ib) return ia.localeCompare(ib);
    return compareLocale(a.displayCity, b.displayCity);
  });
  return list;
}

export function sortBeyondShoresList(list, mode = 'added_desc') {
  const copy = [...list];
  copy.sort((a, b) => {
    // 置顶的特别向往目的地永远排在最前
    const pinA = a.pinned ? 1 : 0;
    const pinB = b.pinned ? 1 : 0;
    if (pinB !== pinA) return pinB - pinA;

    const ta = a.createdAt || a.updatedAt || 0;
    const tb = b.createdAt || b.updatedAt || 0;

    if (mode === 'added_asc') {
      return ta - tb;
    }
    if (mode === 'name_asc') {
      return compareLocale(a.city, b.city);
    }
    if (mode === 'plan_date_asc') {
      return (a.date || '9999').localeCompare(b.date || '9999');
    }
    // 默认 added_desc
    if (tb !== ta) return tb - ta;
    return (b.date || '').localeCompare(a.date || '');
  });
  return copy;
}
