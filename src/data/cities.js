import { haversineDistanceKm, normalizeCityName } from '../utils/geo.js';

/**
 * 离线全球与中国热门城市索引库（支持中文、英文、拼音/缩写检索）
 */
export const CITIES_DB = [
  // === 中国直辖市 / 省会 / 特别行政区 ===
  { name: '北京', nameEn: 'Beijing', kw: 'beijing bj', country: '中国', code: 'CHN', region: '北京市', lat: 39.9042, lng: 116.4074 },
  { name: '上海', nameEn: 'Shanghai', kw: 'shanghai sh', country: '中国', code: 'CHN', region: '上海市', lat: 31.2304, lng: 121.4737 },
  { name: '广州', nameEn: 'Guangzhou', kw: 'guangzhou gz', country: '中国', code: 'CHN', region: '广东省', lat: 23.1291, lng: 113.2644 },
  { name: '深圳', nameEn: 'Shenzhen', kw: 'shenzhen sz', country: '中国', code: 'CHN', region: '广东省', lat: 22.5431, lng: 114.0579 },
  { name: '成都', nameEn: 'Chengdu', kw: 'chengdu cd', country: '中国', code: 'CHN', region: '四川省', lat: 30.5728, lng: 104.0668 },
  { name: '重庆', nameEn: 'Chongqing', kw: 'chongqing cq', country: '中国', code: 'CHN', region: '重庆市', lat: 29.5630, lng: 106.5516 },
  { name: '杭州', nameEn: 'Hangzhou', kw: 'hangzhou hz', country: '中国', code: 'CHN', region: '浙江省', lat: 30.2741, lng: 120.1551 },
  { name: '南京', nameEn: 'Nanjing', kw: 'nanjing nj', country: '中国', code: 'CHN', region: '江苏省', lat: 32.0603, lng: 118.7969 },
  { name: '苏州', nameEn: 'Suzhou', kw: 'suzhou sz', country: '中国', code: 'CHN', region: '江苏省', lat: 31.2989, lng: 120.5853 },
  { name: '武汉', nameEn: 'Wuhan', kw: 'wuhan wh', country: '中国', code: 'CHN', region: '湖北省', lat: 30.5928, lng: 114.3055 },
  { name: '西安', nameEn: 'Xian', kw: 'xian xa', country: '中国', code: 'CHN', region: '陕西省', lat: 34.3416, lng: 108.9398 },
  { name: '长沙', nameEn: 'Changsha', kw: 'changsha cs', country: '中国', code: 'CHN', region: '湖南省', lat: 28.2282, lng: 112.9388 },
  { name: '天津', nameEn: 'Tianjin', kw: 'tianjin tj', country: '中国', code: 'CHN', region: '天津市', lat: 39.3434, lng: 117.3616 },
  { name: '青岛', nameEn: 'Qingdao', kw: 'qingdao qd', country: '中国', code: 'CHN', region: '山东省', lat: 36.0671, lng: 120.3826 },
  { name: '济南', nameEn: 'Jinan', kw: 'jinan jn', country: '中国', code: 'CHN', region: '山东省', lat: 36.6512, lng: 117.1201 },
  { name: '厦门', nameEn: 'Xiamen', kw: 'xiamen xm', country: '中国', code: 'CHN', region: '福建省', lat: 24.4798, lng: 118.0894 },
  { name: '福州', nameEn: 'Fuzhou', kw: 'fuzhou fz', country: '中国', code: 'CHN', region: '福建省', lat: 26.0745, lng: 119.2965 },
  { name: '昆明', nameEn: 'Kunming', kw: 'kunming km', country: '中国', code: 'CHN', region: '云南省', lat: 24.8801, lng: 102.8329 },
  { name: '贵阳', nameEn: 'Guiyang', kw: 'guiyang gy', country: '中国', code: 'CHN', region: '贵州省', lat: 26.6470, lng: 106.6302 },
  { name: '南宁', nameEn: 'Nanning', kw: 'nanning nn', country: '中国', code: 'CHN', region: '广西', lat: 22.8170, lng: 108.3665 },
  { name: '桂林', nameEn: 'Guilin', kw: 'guilin gl', country: '中国', code: 'CHN', region: '广西', lat: 25.2742, lng: 110.2991 },
  { name: '海口', nameEn: 'Haikou', kw: 'haikou hk', country: '中国', code: 'CHN', region: '海南省', lat: 20.0440, lng: 110.1999 },
  { name: '三亚', nameEn: 'Sanya', kw: 'sanya sy', country: '中国', code: 'CHN', region: '海南省', lat: 18.2528, lng: 109.5120 },
  { name: '郑州', nameEn: 'Zhengzhou', kw: 'zhengzhou zz', country: '中国', code: 'CHN', region: '河南省', lat: 34.7466, lng: 113.6253 },
  { name: '洛阳', nameEn: 'Luoyang', kw: 'luoyang ly', country: '中国', code: 'CHN', region: '河南省', lat: 34.6197, lng: 112.4540 },
  { name: '合肥', nameEn: 'Hefei', kw: 'hefei hf', country: '中国', code: 'CHN', region: '安徽省', lat: 31.8206, lng: 117.2272 },
  { name: '黄山', nameEn: 'Huangshan', kw: 'huangshan hs', country: '中国', code: 'CHN', region: '安徽省', lat: 29.7147, lng: 118.3375 },
  { name: '南昌', nameEn: 'Nanchang', kw: 'nanchang nc', country: '中国', code: 'CHN', region: '江西省', lat: 28.6820, lng: 115.8579 },
  { name: '太原', nameEn: 'Taiyuan', kw: 'taiyuan ty', country: '中国', code: 'CHN', region: '山西省', lat: 37.8706, lng: 112.5489 },
  { name: '石家庄', nameEn: 'Shijiazhuang', kw: 'shijiazhuang sjz', country: '中国', code: 'CHN', region: '河北省', lat: 38.0428, lng: 114.5149 },
  { name: '沈阳', nameEn: 'Shenyang', kw: 'shenyang sy', country: '中国', code: 'CHN', region: '辽宁省', lat: 41.8057, lng: 123.4315 },
  { name: '大连', nameEn: 'Dalian', kw: 'dalian dl', country: '中国', code: 'CHN', region: '辽宁省', lat: 38.9140, lng: 121.6147 },
  { name: '长春', nameEn: 'Changchun', kw: 'changchun cc', country: '中国', code: 'CHN', region: '吉林省', lat: 43.8171, lng: 125.3235 },
  { name: '哈尔滨', nameEn: 'Harbin', kw: 'harbin heb', country: '中国', code: 'CHN', region: '黑龙江省', lat: 45.8038, lng: 126.5349 },
  { name: '呼和浩特', nameEn: 'Hohhot', kw: 'huhehaote hhht', country: '中国', code: 'CHN', region: '内蒙古', lat: 40.8426, lng: 111.7492 },
  { name: '呼伦贝尔', nameEn: 'Hulunbuir', kw: 'hulunbeier hlbe', country: '中国', code: 'CHN', region: '内蒙古', lat: 49.2153, lng: 119.7581 },
  { name: '银川', nameEn: 'Yinchuan', kw: 'yinchuan yc', country: '中国', code: 'CHN', region: '宁夏', lat: 38.4872, lng: 106.2309 },
  { name: '兰州', nameEn: 'Lanzhou', kw: 'lanzhou lz', country: '中国', code: 'CHN', region: '甘肃省', lat: 36.0611, lng: 103.8343 },
  { name: '敦煌', nameEn: 'Dunhuang', kw: 'dunhuang dh', country: '中国', code: 'CHN', region: '甘肃省', lat: 40.1421, lng: 94.6620 },
  { name: '张掖', nameEn: 'Zhangye', kw: 'zhangye zy', country: '中国', code: 'CHN', region: '甘肃省', lat: 38.9259, lng: 100.4498 },
  { name: '西宁', nameEn: 'Xining', kw: 'xining xn', country: '中国', code: 'CHN', region: '青海省', lat: 36.6171, lng: 101.7782 },
  { name: '乌鲁木齐', nameEn: 'Urumqi', kw: 'wulumuqi wlmq', country: '中国', code: 'CHN', region: '新疆', lat: 43.8256, lng: 87.6168 },
  { name: '阿勒泰', nameEn: 'Altay', kw: 'aletai alt', country: '中国', code: 'CHN', region: '新疆', lat: 47.8484, lng: 88.1396 },
  { name: '伊宁', nameEn: 'Yining', kw: 'yining yili yl', country: '中国', code: 'CHN', region: '新疆', lat: 43.9169, lng: 81.3242 },
  { name: '喀什', nameEn: 'Kashgar', kw: 'kashi ks', country: '中国', code: 'CHN', region: '新疆', lat: 39.4677, lng: 75.9898 },
  { name: '拉萨', nameEn: 'Lhasa', kw: 'lasa ls', country: '中国', code: 'CHN', region: '西藏', lat: 29.6500, lng: 91.1409 },
  { name: '林芝', nameEn: 'Nyingchi', kw: 'linzhi lz', country: '中国', code: 'CHN', region: '西藏', lat: 29.6491, lng: 94.3615 },
  { name: '日喀则', nameEn: 'Shigatse', kw: 'rikaze rkz', country: '中国', code: 'CHN', region: '西藏', lat: 29.2669, lng: 88.8806 },

  // === 川西 / 滇西北等局部自驾热门目的地 ===
  { name: '乐山', nameEn: 'Leshan', kw: 'leshan ls', country: '中国', code: 'CHN', region: '四川省', lat: 29.5521, lng: 103.7656 },
  { name: '雅安', nameEn: 'Yaan', kw: 'yaan ya', country: '中国', code: 'CHN', region: '四川省', lat: 29.9805, lng: 103.0133 },
  { name: '康定', nameEn: 'Kangding', kw: 'kangding kd', country: '中国', code: 'CHN', region: '四川省', lat: 30.0513, lng: 101.9625 },
  { name: '理塘', nameEn: 'Litang', kw: 'litang lt', country: '中国', code: 'CHN', region: '四川省', lat: 29.9964, lng: 100.2700 },
  { name: '稻城亚丁', nameEn: 'Daocheng Yading', kw: 'daocheng yading dcyd', country: '中国', code: 'CHN', region: '四川省', lat: 28.4581, lng: 100.3514 },
  { name: '九寨沟', nameEn: 'Jiuzhaigou', kw: 'jiuzhaigou jzg', country: '中国', code: 'CHN', region: '四川省', lat: 33.2600, lng: 103.9186 },
  { name: '大理', nameEn: 'Dali', kw: 'dali dl', country: '中国', code: 'CHN', region: '云南省', lat: 25.6065, lng: 100.2676 },
  { name: '丽江', nameEn: 'Lijiang', kw: 'lijiang lj', country: '中国', code: 'CHN', region: '云南省', lat: 26.8721, lng: 100.2299 },
  { name: '香格里拉', nameEn: 'Shangri-La', kw: 'xianggelila xgll', country: '中国', code: 'CHN', region: '云南省', lat: 27.8268, lng: 99.7065 },
  { name: '西双版纳', nameEn: 'Xishuangbanna', kw: 'xishuangbanna xsbn', country: '中国', code: 'CHN', region: '云南省', lat: 22.0088, lng: 100.7972 },
  { name: '张家界', nameEn: 'Zhangjiajie', kw: 'zhangjiajie zjj', country: '中国', code: 'CHN', region: '湖南省', lat: 29.1171, lng: 110.4792 },
  { name: '威海', nameEn: 'Weihai', kw: 'weihai wh', country: '中国', code: 'CHN', region: '山东省', lat: 37.5131, lng: 122.1204 },
  { name: '舟山', nameEn: 'Zhoushan', kw: 'zhoushan zs', country: '中国', code: 'CHN', region: '浙江省', lat: 29.9853, lng: 122.2072 },
  { name: '香港', nameEn: 'Hong Kong', kw: 'hongkong xianggang xg', country: '中国', code: 'CHN', region: '香港', lat: 22.3193, lng: 114.1694 },
  { name: '澳门', nameEn: 'Macau', kw: 'macau aomen am', country: '中国', code: 'CHN', region: '澳门', lat: 22.1987, lng: 113.5439 },
  { name: '台北', nameEn: 'Taipei', kw: 'taipei taibei tb', country: '中国', code: 'CHN', region: '台湾', lat: 25.0330, lng: 121.5654 },

  // === 亚洲国际旅行目的地 ===
  { name: '东京', nameEn: 'Tokyo', kw: 'tokyo dongjing', country: '日本', code: 'JPN', region: '关东', lat: 35.6762, lng: 139.6503 },
  { name: '大阪', nameEn: 'Osaka', kw: 'osaka daban', country: '日本', code: 'JPN', region: '关西', lat: 34.6937, lng: 135.5023 },
  { name: '京都', nameEn: 'Kyoto', kw: 'kyoto jingdu', country: '日本', code: 'JPN', region: '关西', lat: 35.0116, lng: 135.7681 },
  { name: '奈良', nameEn: 'Nara', kw: 'nara nailiang', country: '日本', code: 'JPN', region: '关西', lat: 34.6851, lng: 135.8048 },
  { name: '札幌', nameEn: 'Sapporo', kw: 'sapporo zahuang hokkaido', country: '日本', code: 'JPN', region: '北海道', lat: 43.0618, lng: 141.3545 },
  { name: '那霸/冲绳', nameEn: 'Okinawa', kw: 'okinawa chongsheng naha', country: '日本', code: 'JPN', region: '冲绳', lat: 26.2124, lng: 127.6809 },
  { name: '首尔', nameEn: 'Seoul', kw: 'seoul shouer', country: '韩国', code: 'KOR', region: '首尔', lat: 37.5665, lng: 126.9780 },
  { name: '济州岛', nameEn: 'Jeju', kw: 'jeju jizhoudao', country: '韩国', code: 'KOR', region: '济州', lat: 33.4996, lng: 126.5312 },
  { name: '曼谷', nameEn: 'Bangkok', kw: 'bangkok mangu', country: '泰国', code: 'THA', region: '曼谷', lat: 13.7563, lng: 100.5018 },
  { name: '清迈', nameEn: 'Chiang Mai', kw: 'chiangmai qingmai', country: '泰国', code: 'THA', region: '泰北', lat: 18.7883, lng: 98.9853 },
  { name: '普吉岛', nameEn: 'Phuket', kw: 'phuket pujidao', country: '泰国', code: 'THA', region: '泰南', lat: 7.8804, lng: 98.3923 },
  { name: '新加坡', nameEn: 'Singapore', kw: 'singapore xinjiapo', country: '新加坡', code: 'SGP', region: '新加坡', lat: 1.3521, lng: 103.8198 },
  { name: '吉隆坡', nameEn: 'Kuala Lumpur', kw: 'kuala lumpur jilongpo', country: '马来西亚', code: 'MYS', region: '雪兰莪', lat: 3.1390, lng: 101.6869 },
  { name: '巴厘岛', nameEn: 'Bali', kw: 'bali balidao', country: '印度尼西亚', code: 'IDN', region: '巴厘省', lat: -8.4095, lng: 115.1889 },
  { name: '河内', nameEn: 'Hanoi', kw: 'hanoi henei', country: '越南', code: 'VNM', region: '河内', lat: 21.0278, lng: 105.8342 },
  { name: '迪拜', nameEn: 'Dubai', kw: 'dubai dibai', country: '阿联酋', code: 'ARE', region: '迪拜', lat: 25.2048, lng: 55.2708 },
  { name: '伊斯坦布尔', nameEn: 'Istanbul', kw: 'istanbul yisitanbuer', country: '土耳其', code: 'TUR', region: '马尔马拉', lat: 41.0082, lng: 28.9784 },
  { name: '马累', nameEn: 'Male', kw: 'male maldives maerdaifu', country: '马尔代夫', code: 'MDV', region: '马累', lat: 4.1755, lng: 73.5093 },
  { name: '加德满都', nameEn: 'Kathmandu', kw: 'kathmandu jiademandu', country: '尼泊尔', code: 'NPL', region: '巴格马蒂', lat: 27.7172, lng: 85.3240 },

  // === 欧洲热门目的地 ===
  { name: '伦敦', nameEn: 'London', kw: 'london lundun', country: '英国', code: 'GBR', region: '英格兰', lat: 51.5072, lng: -0.1276 },
  { name: '爱丁堡', nameEn: 'Edinburgh', kw: 'edinburgh aidingbao', country: '英国', code: 'GBR', region: '苏格兰', lat: 55.9533, lng: -3.1883 },
  { name: '巴黎', nameEn: 'Paris', kw: 'paris bali', country: '法国', code: 'FRA', region: '法兰西岛', lat: 48.8566, lng: 2.3522 },
  { name: '尼斯', nameEn: 'Nice', kw: 'nice nisi', country: '法国', code: 'FRA', region: '蔚蓝海岸', lat: 43.7102, lng: 7.2620 },
  { name: '罗马', nameEn: 'Rome', kw: 'rome luoma', country: '意大利', code: 'ITA', region: '拉齐奥', lat: 41.9028, lng: 12.4964 },
  { name: '佛罗伦萨', nameEn: 'Florence', kw: 'florence foluolunsa', country: '意大利', code: 'ITA', region: '托斯卡纳', lat: 43.7696, lng: 11.2558 },
  { name: '威尼斯', nameEn: 'Venice', kw: 'venice weinisi', country: '意大利', code: 'ITA', region: '威尼托', lat: 45.4408, lng: 12.3155 },
  { name: '米兰', nameEn: 'Milan', kw: 'milan milan', country: '意大利', code: 'ITA', region: '伦巴第', lat: 45.4642, lng: 9.1900 },
  { name: '苏黎世', nameEn: 'Zurich', kw: 'zurich sulishi', country: '瑞士', code: 'CHE', region: '苏黎世', lat: 47.3769, lng: 8.5417 },
  { name: '因特拉肯', nameEn: 'Interlaken', kw: 'interlaken yintelaken', country: '瑞士', code: 'CHE', region: '伯尔尼高地', lat: 46.6863, lng: 7.8632 },
  { name: '柏林', nameEn: 'Berlin', kw: 'berlin bolin', country: '德国', code: 'DEU', region: '柏林', lat: 52.5200, lng: 13.4050 },
  { name: '慕尼黑', nameEn: 'Munich', kw: 'munich munihei', country: '德国', code: 'DEU', region: '巴伐利亚', lat: 48.1351, lng: 11.5820 },
  { name: '巴塞罗那', nameEn: 'Barcelona', kw: 'barcelona basailuona', country: '西班牙', code: 'ESP', region: '加泰罗尼亚', lat: 41.3874, lng: 2.1686 },
  { name: '马德里', nameEn: 'Madrid', kw: 'madrid madeli', country: '西班牙', code: 'ESP', region: '马德里', lat: 40.4168, lng: -3.7038 },
  { name: '里斯本', nameEn: 'Lisbon', kw: 'lisbon lisiben', country: '葡萄牙', code: 'PRT', region: '里斯本', lat: 38.7223, lng: -9.1393 },
  { name: '阿姆斯特丹', nameEn: 'Amsterdam', kw: 'amsterdam amusitedan', country: '荷兰', code: 'NLD', region: '北荷兰', lat: 52.3676, lng: 4.9041 },
  { name: '布拉格', nameEn: 'Prague', kw: 'prague bulage', country: '捷克', code: 'CZE', region: '布拉格', lat: 50.0755, lng: 14.4378 },
  { name: '维也纳', nameEn: 'Vienna', kw: 'vienna weiyena', country: '奥地利', code: 'AUT', region: '维也纳', lat: 48.2082, lng: 16.3738 },
  { name: '布达佩斯', nameEn: 'Budapest', kw: 'budapest budapeisi', country: '匈牙利', code: 'HUN', region: '布达佩斯', lat: 47.4979, lng: 19.0402 },
  { name: '雅典', nameEn: 'Athens', kw: 'athens yadian', country: '希腊', code: 'GRC', region: '阿提卡', lat: 37.9838, lng: 23.7275 },
  { name: '圣托里尼', nameEn: 'Santorini', kw: 'santorini shengtuolini', country: '希腊', code: 'GRC', region: '爱琴海', lat: 36.3932, lng: 25.4615 },
  { name: '赫尔辛基', nameEn: 'Helsinki', kw: 'helsinki heerxinji', country: '芬兰', code: 'FIN', region: '新地省', lat: 60.1699, lng: 24.9384 },
  { name: '罗瓦涅米', nameEn: 'Rovaniemi', kw: 'rovaniemi luowaniemi', country: '芬兰', code: 'FIN', region: '拉普兰', lat: 66.5039, lng: 25.7294 },
  { name: '特罗姆瑟', nameEn: 'Tromso', kw: 'tromso teluomuse', country: '挪威', code: 'NOR', region: '北极圈', lat: 69.6492, lng: 18.9553 },
  { name: '奥斯陆', nameEn: 'Oslo', kw: 'oslo aosilu', country: '挪威', code: 'NOR', region: '奥斯陆', lat: 59.9139, lng: 10.7522 },
  { name: '斯德哥尔摩', nameEn: 'Stockholm', kw: 'stockholm sidegeermo', country: '瑞典', code: 'SWE', region: '斯德哥尔摩', lat: 59.3293, lng: 18.0686 },
  { name: '雷克雅未克', nameEn: 'Reykjavik', kw: 'reykjavik leikeyaweike iceland', country: '冰岛', code: 'ISL', region: '首都区', lat: 64.1466, lng: -21.9426 },
  { name: '莫斯科', nameEn: 'Moscow', kw: 'moscow mosike', country: '俄罗斯', code: 'RUS', region: '莫斯科', lat: 55.7558, lng: 37.6173 },

  // === 美洲 / 大洋洲 / 非洲 ===
  { name: '纽约', nameEn: 'New York', kw: 'new york nyc niuyue', country: '美国', code: 'USA', region: '纽约州', lat: 40.7128, lng: -74.0060 },
  { name: '旧金山', nameEn: 'San Francisco', kw: 'san francisco jiujinshan sf', country: '美国', code: 'USA', region: '加利福尼亚', lat: 37.7749, lng: -122.4194 },
  { name: '洛杉矶', nameEn: 'Los Angeles', kw: 'los angeles luoshanji la', country: '美国', code: 'USA', region: '加利福尼亚', lat: 34.0522, lng: -118.2437 },
  { name: '西雅图', nameEn: 'Seattle', kw: 'seattle xiyatu', country: '美国', code: 'USA', region: '华盛顿州', lat: 47.6062, lng: -122.3321 },
  { name: '温哥华', nameEn: 'Vancouver', kw: 'vancouver wengehua', country: '加拿大', code: 'CAN', region: '不列颠哥伦比亚', lat: 49.2827, lng: -123.1207 },
  { name: '多伦多', nameEn: 'Toronto', kw: 'toronto duolunduo', country: '加拿大', code: 'CAN', region: '安大略', lat: 43.6532, lng: -79.3832 },
  { name: '班夫', nameEn: 'Banff', kw: 'banff banfu', country: '加拿大', code: 'CAN', region: '艾伯塔', lat: 51.1784, lng: -115.5708 },
  { name: '悉尼', nameEn: 'Sydney', kw: 'sydney xini', country: '澳大利亚', code: 'AUS', region: '新南威尔士', lat: -33.8688, lng: 151.2093 },
  { name: '墨尔本', nameEn: 'Melbourne', kw: 'melbourne moerben', country: '澳大利亚', code: 'AUS', region: '维多利亚', lat: -37.8136, lng: 144.9631 },
  { name: '皇后镇', nameEn: 'Queenstown', kw: 'queenstown huanghouzhen', country: '新西兰', code: 'NZL', region: '奥塔哥', lat: -45.0312, lng: 168.6626 },
  { name: '奥克兰', nameEn: 'Auckland', kw: 'auckland aokelan', country: '新西兰', code: 'NZL', region: '奥克兰', lat: -36.8509, lng: 174.7645 },
  { name: '开罗', nameEn: 'Cairo', kw: 'cairo kailuo', country: '埃及', code: 'EGY', region: '开罗', lat: 30.0444, lng: 31.2357 },
  { name: '卡萨布兰卡', nameEn: 'Casablanca', kw: 'casablanca kasabulanka', country: '摩洛哥', code: 'MAR', region: '大卡萨布兰卡', lat: 33.5731, lng: -7.5898 },
  { name: '内罗毕', nameEn: 'Nairobi', kw: 'nairobi neiluobi', country: '肯尼亚', code: 'KEN', region: '内罗毕', lat: -1.2921, lng: 36.8219 },
  { name: '里约热内卢', nameEn: 'Rio de Janeiro', kw: 'rio liyuereneilu', country: '巴西', code: 'BRA', region: '里约州', lat: -22.9068, lng: -43.1729 },
  { name: '乌斯怀亚', nameEn: 'Ushuaia', kw: 'ushuaia wusihuaiya', country: '阿根廷', code: 'ARG', region: '火地岛', lat: -54.8019, lng: -68.3030 },
];

/**
 * 离线模糊检索城市
 */
export function searchCitiesOffline(query, limit = 10) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return CITIES_DB.slice(0, 8);

  const scored = [];
  for (const city of CITIES_DB) {
    const hay = `${city.name} ${city.nameEn} ${city.kw} ${city.country} ${city.region || ''}`.toLowerCase();
    if (city.name.toLowerCase() === q || city.nameEn.toLowerCase() === q) {
      scored.push({ city, score: 100 });
    } else if (city.name.toLowerCase().startsWith(q) || city.nameEn.toLowerCase().startsWith(q)) {
      scored.push({ city, score: 80 });
    } else if (hay.includes(q)) {
      scored.push({ city, score: 50 });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.city);
}

/**
 * 联网 Nominatim 地理编码检索（有网时可搜索全球任意小城或景点，失败静默返回空数组）
 */
export async function searchCitiesOnline(query) {
  const q = (query || '').trim();
  if (q.length < 2) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=8&accept-language=zh-CN&q=${encodeURIComponent(q)}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!resp.ok) return [];
    const list = await resp.json();
    return list.map((item) => {
      const parts = (item.display_name || '').split(',').map((s) => s.trim());
      const rawName = item.name || parts[0] || q;
      return {
        name: normalizeCityName(rawName) || rawName,
        nameEn: item.name || '',
        country: parts[parts.length - 1] || '',
        code: '',
        region: parts[1] || '',
        lat: Number(parseFloat(item.lat).toFixed(4)),
        lng: Number(parseFloat(item.lon).toFixed(4)),
        isOnline: true,
      };
    });
  } catch {
    return [];
  }
}

/**
 * 合并离线与联网城市检索结果，自动按标准化地名与 35km 距离去重（告别「成都 / 成都市」重复）
 */
export function mergeDeduplicatedCities(offlineList = [], onlineList = [], limit = 10) {
  const merged = [];
  const seenKeys = new Set();

  for (const item of [...offlineList, ...onlineList]) {
    const norm = normalizeCityName(item.name);
    const key = `${norm}|${item.country || ''}`;
    const isNearDuplicate = merged.some(
      (m) =>
        normalizeCityName(m.name) === norm ||
        (haversineDistanceKm(m.lat, m.lng, item.lat, item.lng) < 35 &&
          (normalizeCityName(m.name).includes(norm) || norm.includes(normalizeCityName(m.name))))
    );
    if (!seenKeys.has(key) && !isNearDuplicate) {
      seenKeys.add(key);
      merged.push(item);
    }
    if (merged.length >= limit) break;
  }
  return merged;
}

/**
 * 查找球面上距离给定 (lat, lng) 最近的已知城市（阈值默认 180 km）
 */
export function findNearestCity(lat, lng, maxDistKm = 180) {
  let best = null;
  let bestDist = Infinity;
  for (const c of CITIES_DB) {
    const d = haversineDistanceKm(lat, lng, c.lat, c.lng);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  if (best && bestDist <= maxDistKm) {
    return { ...best, distanceKm: Math.round(bestDist) };
  }
  return null;
}

/**
 * 首次启动演示行程与多交通方式足迹（包含局部微距自驾环线、铁道漫游与极光远征，支持一键清空）
 */
export function getDemoDataset() {
  const trips = [
    {
      id: 'trip-chuanxi-loop',
      title: '2025 川西雪山 318 自驾环线',
      subtitle: '飞机落地天府 · 高铁转自驾翻越折多山直抵稻城亚丁',
      startDate: '2025-10-02',
      endDate: '2025-10-08',
      isDemo: true,
    },
    {
      id: 'trip-japan-autumn',
      title: '2026 关西·关东红叶铁道纪行',
      subtitle: '跨海飞行 + 新干线疾驰与古都徒步漫游',
      startDate: '2026-04-10',
      endDate: '2026-04-16',
      isDemo: true,
    },
    {
      id: 'trip-arctic-aurora',
      title: '2026 北极圈追光破冰远征',
      subtitle: '跨越欧亚大陆架 · 深入北纬 69° 极光峡湾邮轮航线',
      startDate: '2026-11-18',
      endDate: '2026-11-26',
      isDemo: true,
    },
  ];

  const footprints = [
    // --- 行程 1：川西雪山自驾环线（专为测试局部省内微距放大 + 飞机/高铁/自驾切换） ---
    {
      id: 'fp-cx-1',
      tripId: 'trip-chuanxi-loop',
      order: 1,
      city: '成都',
      country: '中国',
      countryCode: 'CHN',
      region: '四川省',
      lat: 30.5728,
      lng: 104.0668,
      originCity: '上海',
      originLat: 31.2304,
      originLng: 121.4737,
      transportMode: 'flight',
      transportNote: 'MU5401 虹桥→双流',
      status: 'arrived',
      visitCount: 3,
      song: '成都 · 赵雷',
      ambientSound: 'rain',
      ticket: { kind: '登机牌', code: 'MU5401 · 12A', seat: 'PVG → CTU' },
      date: '2025-10-02',
      tags: ['美食', '集结出发'],
      rating: 5,
      notes: '第 3 次回到天府之国，夜游锦里在微雨中吃一顿地道牛油火锅，为进藏线高原自驾蓄满能量。',
      photos: [],
      isDemo: true,
    },
    {
      id: 'fp-cx-2',
      tripId: 'trip-chuanxi-loop',
      order: 2,
      city: '乐山',
      country: '中国',
      countryCode: 'CHN',
      region: '四川省',
      lat: 29.5521,
      lng: 103.7656,
      originCity: '成都',
      originLat: 30.5728,
      originLng: 104.0668,
      transportMode: 'train',
      transportNote: 'C6615 成贵城际高铁',
      date: '2025-10-03',
      tags: ['世界遗产', '高铁短途'],
      rating: 5,
      notes: '搭乘城际高铁 50 分钟直达乐山，在三江汇流处仰望千年摩崖大佛，提车开启川西公路之旅。',
      photos: [],
      isDemo: true,
    },
    {
      id: 'fp-cx-3',
      tripId: 'trip-chuanxi-loop',
      order: 3,
      city: '康定',
      country: '中国',
      countryCode: 'CHN',
      region: '四川省',
      lat: 30.0513,
      lng: 101.9625,
      originCity: '乐山',
      originLat: 29.5521,
      originLng: 103.7656,
      transportMode: 'car',
      transportNote: 'G318 雅康高速+折多山',
      waypoints: [{ lat: 29.9805, lng: 103.0133 }],
      date: '2025-10-04',
      tags: ['自驾', '雪山垭口'],
      rating: 5,
      notes: '沿雅安一路向西驶入大渡河峡谷，翻越海拔 4298 米的折多山垭口，贡嘎群峰在夕阳下日照金山。',
      photos: [],
      isDemo: true,
    },
    {
      id: 'fp-cx-4',
      tripId: 'trip-chuanxi-loop',
      order: 4,
      city: '理塘',
      country: '中国',
      countryCode: 'CHN',
      region: '四川省',
      lat: 29.9964,
      lng: 100.2700,
      originCity: '康定',
      originLat: 30.0513,
      originLng: 101.9625,
      transportMode: 'car',
      transportNote: 'G318 天路十八弯',
      date: '2025-10-06',
      tags: ['天空之城', '高原公路'],
      rating: 5,
      notes: '驰骋在毛垭大草原笔直的景观大道上，抵达海拔 4014 米的“世界高城”理塘，流云仿佛触手可及。',
      photos: [],
      isDemo: true,
    },
    {
      id: 'fp-cx-5',
      tripId: 'trip-chuanxi-loop',
      order: 5,
      city: '稻城亚丁',
      country: '中国',
      countryCode: 'CHN',
      region: '四川省',
      lat: 28.4581,
      lng: 100.3514,
      originCity: '理塘',
      originLat: 29.9964,
      originLng: 100.2700,
      transportMode: 'walk',
      transportNote: 'S217 + 牛奶海冰川徒步',
      date: '2025-10-07',
      tags: ['徒步', '神山海子'],
      rating: 5,
      notes: '穿过海子山古冰帽遗迹后徒步攀登牛奶海与五色海，仙乃日、央迈勇三座雪峰倒映在碧蓝冰川湖中。',
      photos: [],
      isDemo: true,
    },

    // --- 行程 2：日本关西·关东铁道纪行 ---
    {
      id: 'fp-jp-1',
      tripId: 'trip-japan-autumn',
      order: 1,
      city: '大阪',
      country: '日本',
      countryCode: 'JPN',
      region: '关西',
      lat: 34.6937,
      lng: 135.5023,
      originCity: '北京',
      originLat: 39.9042,
      originLng: 116.4074,
      transportMode: 'flight',
      transportNote: 'CA927 首都→关西国际',
      date: '2026-04-10',
      tags: ['跨海飞行', '城市霓虹'],
      rating: 5,
      notes: '飞跃渤海与濑户内海降落关西海上机场，夜晚在道顿堀霓虹灯牌下感受热气腾腾的市井烟火。',
      photos: [],
      isDemo: true,
    },
    {
      id: 'fp-jp-2',
      tripId: 'trip-japan-autumn',
      order: 2,
      city: '京都',
      country: '日本',
      countryCode: 'JPN',
      region: '关西',
      lat: 35.0116,
      lng: 135.7681,
      originCity: '大阪',
      originLat: 34.6937,
      originLng: 135.5023,
      transportMode: 'train',
      transportNote: 'JR 京都线新快速',
      status: 'arrived',
      visitCount: 2,
      song: 'Merry Christmas Mr. Lawrence',
      ambientSound: 'breeze',
      ticket: { kind: 'JR Pass', code: 'KANSAI-0412', seat: '自由席' },
      date: '2026-04-12',
      tags: ['古都', '铁道'],
      rating: 5,
      notes: '清晨搭乘 JR 抵达京都，在岚山竹林与鸭川河畔骑行散步，傍晚看清水寺暮色浸染山谷。',
      photos: [],
      isDemo: true,
    },
    {
      id: 'fp-jp-3',
      tripId: 'trip-japan-autumn',
      order: 3,
      city: '奈良',
      country: '日本',
      countryCode: 'JPN',
      region: '关西',
      lat: 34.6851,
      lng: 135.8048,
      originCity: '京都',
      originLat: 35.0116,
      originLng: 135.7681,
      transportMode: 'bike',
      transportNote: '木津川单车绿道漫游',
      date: '2026-04-13',
      tags: ['骑行', '若草山'],
      rating: 5,
      notes: '沿着奈良公园与若草山缓坡一路骑行，小鹿在樱花与古杉树影间悠闲踱步。',
      photos: [],
      isDemo: true,
    },
    {
      id: 'fp-jp-4',
      tripId: 'trip-japan-autumn',
      order: 4,
      city: '东京',
      country: '日本',
      countryCode: 'JPN',
      region: '关东',
      lat: 35.6762,
      lng: 139.6503,
      originCity: '奈良',
      originLat: 34.6851,
      originLng: 135.8048,
      transportMode: 'train',
      transportNote: '东海道新干线 Nozomi 24',
      date: '2026-04-15',
      tags: ['新干线', '富士山车窗'],
      rating: 5,
      notes: '新干线贴着静冈海岸高速掠过富士山雪顶，两小时后驶入繁华璀璨的东京湾夜景。',
      photos: [],
      isDemo: true,
    },

    // --- 行程 3：北极圈追光远征 ---
    {
      id: 'fp-arc-1',
      tripId: 'trip-arctic-aurora',
      order: 1,
      city: '赫尔辛基',
      country: '芬兰',
      countryCode: 'FIN',
      region: '北欧',
      lat: 60.1699,
      lng: 24.9384,
      originCity: '上海',
      originLat: 31.2304,
      originLng: 121.4737,
      transportMode: 'flight',
      transportNote: 'AY088 洲际极地航线',
      date: '2026-11-18',
      tags: ['洲际航线', '波罗的海'],
      rating: 5,
      notes: '横跨八千公里飞抵波罗的海女儿赫尔辛基，白色大教堂在冬日初雪下格外静谧。',
      photos: [],
      isDemo: true,
    },
    {
      id: 'fp-arc-2',
      tripId: 'trip-arctic-aurora',
      order: 2,
      city: '特罗姆瑟',
      country: '挪威',
      countryCode: 'NOR',
      region: '北极圈',
      lat: 69.6492,
      lng: 18.9553,
      originCity: '赫尔辛基',
      originLat: 60.1699,
      originLng: 24.9384,
      transportMode: 'flight',
      transportNote: 'AY945 飞越北极圈',
      date: '2026-11-20',
      tags: ['北极门户', '极光爆发'],
      rating: 5,
      notes: '深入北纬 69.6° 北极圈腹地，乘缆车登上斯托尔斯泰纳山顶，绿紫色极光如丝绸般横贯峡湾夜空！',
      photos: [],
      isDemo: true,
    },
    {
      id: 'fp-arc-3',
      tripId: 'trip-arctic-aurora',
      order: 3,
      city: '雷克雅未克',
      country: '冰岛',
      countryCode: 'ISL',
      region: '北大西洋',
      lat: 64.1466,
      lng: -21.9426,
      originCity: '特罗姆瑟',
      originLat: 69.6492,
      originLng: 18.9553,
      transportMode: 'ship',
      transportNote: '北大西洋极地探险邮轮',
      waypoints: [{ lat: 67.2, lng: 2.5 }, { lat: 63.8, lng: -12.0 }],
      date: '2026-11-24',
      tags: ['远洋邮轮', '冰与火之歌'],
      rating: 5,
      notes: '乘探险邮轮横渡挪威海与北大西洋抵达冰岛，黑沙滩玄武岩巨浪与蓝湖地热蒸汽宛如外星秘境。',
      photos: [],
      isDemo: true,
    },

    // --- 无尽的彼岸（心之所向，尚未踏足的远方灯塔） ---
    {
      id: 'fp-beyond-1',
      tripId: '',
      shoreType: 'beyond',
      city: '乌斯怀亚',
      country: '阿根廷',
      countryCode: 'ARG',
      region: '火地岛 · 世界尽头',
      lat: -54.8019,
      lng: -68.3030,
      originCity: '上海',
      originLat: 31.2304,
      originLng: 121.4737,
      transportMode: 'flight',
      transportNote: '彼岸远航 · 飞往南极门户',
      status: 'upcoming',
      shoreType: 'beyond',
      wishCreatedAt: '2025-11-26',
      wishNote: '面对地球的无穷点位，想去世界最南端的火地岛看一眼灯塔，乘破冰船穿越德雷克海峡。',
      song: 'The Lighthouse · Hania Rani',
      ambientSound: 'ocean',
      date: '2027-02-14',
      tags: ['彼岸', '世界尽头灯塔'],
      rating: 5,
      notes: '面对地球的无穷点位，想去世界最南端的火地岛看一眼灯塔，乘破冰船穿越德雷克海峡。',
      photos: [],
      isDemo: true,
    },
    {
      id: 'fp-beyond-2',
      tripId: '',
      shoreType: 'beyond',
      city: '皇后镇',
      country: '新西兰',
      countryCode: 'NZL',
      region: '南岛 · 瓦卡蒂普湖',
      lat: -45.0312,
      lng: 168.6626,
      originCity: '广州',
      originLat: 23.1291,
      originLng: 113.2644,
      transportMode: 'flight',
      transportNote: '南十字星下的彼岸之约',
      status: 'beyond',
      shoreType: 'beyond',
      wishCreatedAt: '2025-08-19',
      wishNote: '希望在南半球的秋天环湖自驾，在瓦卡蒂普湖畔仰望银河与南十字星。',
      song: 'Clair de Lune · Debussy',
      ambientSound: 'breeze',
      date: '2027-05-01',
      tags: ['彼岸', '南半球星空'],
      rating: 5,
      notes: '希望在南半球的秋天环湖自驾，在瓦卡蒂普湖畔仰望银河与南十字星。',
      photos: [],
      isDemo: true,
    },
  ];

  return { trips, footprints };
}

/**
 * 从全球城市与秘境库中随机邂逅一处「彼岸」目的地（优先挑选尚未添加过的地点）
 */
export function pickRandomHorizonDestination(existingFootprints = []) {
  const existingSet = new Set(existingFootprints.map((f) => (f.city || '').trim()));
  const candidates = CITIES_DB.filter((c) => !existingSet.has(c.name));
  const pool = candidates.length > 0 ? candidates : CITIES_DB;
  return pool[Math.floor(Math.random() * pool.length)];
}
