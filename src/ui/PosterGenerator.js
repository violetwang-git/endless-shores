import { TRANSPORT_MODES } from '../utils/geo.js';

/**
 * 一键合成高清 3D 星球足迹纪念海报（1600×1000 PNG）
 * 将当前实时渲染的 HDR Bloom 3D 地球画面与赛博测绘边框、个人旅行统计印章及解锁勋章合成为可分享海报
 */
export async function generateStarlightPoster(globeSnapshotDataUrl, analytics) {
  const W = 1600;
  const H = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. 深空底色 #030509
  ctx.fillStyle = '#030509';
  ctx.fillRect(0, 0, W, H);

  // 2. 绘制居中裁剪/等比铺满的 3D 地球快照
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = globeSnapshotDataUrl;
  });

  const scale = Math.max(W / img.width, H / img.height);
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  const offsetX = (W - drawW) / 2;
  const offsetY = (H - drawH) / 2 - 20;
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

  // 3. 电影感暗角与底部信息渐变遮罩
  const vignette = ctx.createRadialGradient(W / 2, H * 0.44, H * 0.25, W / 2, H / 2, W * 0.65);
  vignette.addColorStop(0, 'rgba(2, 6, 17, 0)');
  vignette.addColorStop(1, 'rgba(2, 6, 17, 0.72)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  const bottomGrad = ctx.createLinearGradient(0, H - 300, 0, H);
  bottomGrad.addColorStop(0, 'rgba(2, 6, 17, 0)');
  bottomGrad.addColorStop(0.55, 'rgba(3, 10, 26, 0.84)');
  bottomGrad.addColorStop(1, 'rgba(2, 6, 17, 0.96)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, H - 300, W, 300);

  // 4. 极简测绘细边
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  // 5. 顶部星球纪元标题印章（Cormorant/Georgia 斜体 + 思源宋体 + 香槟金）
  ctx.fillStyle = '#D8BD88';
  ctx.font = 'italic 18px "Cormorant Garamond", "Georgia", serif';
  ctx.fillText('ENDLESS SHORES · THIS SHORE ARRIVED, INFINITE BEYOND', 72, 84);

  ctx.fillStyle = '#E8E6E1';
  ctx.font = '300 38px "Noto Serif SC", "SimSun", serif';
  ctx.fillText('无尽的彼岸 · 私人旅行馆藏', 72, 132);

  const dateStr = new Date().toISOString().slice(0, 10);
  ctx.fillStyle = '#969EA9';
  ctx.font = '14px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`ARCHIVE // ${dateStr}`, W - 72, 84);
  ctx.textAlign = 'left';

  // 6. 底部四大核心统计指标阵列
  const stats = [
    { label: '此岸已至', value: `${analytics.thisShoreCount}`, unit: 'THIS SHORE', col: '#D8BD88' },
    { label: '无尽彼岸', value: `${analytics.beyondShoreCount} / ∞`, unit: 'BEYOND', col: '#91C5DB' },
    { label: '点亮国家', value: `${analytics.countriesCount}`, unit: 'COUNTRIES', col: '#E8E6E1' },
    { label: '此岸里程', value: analytics.totalKm.toLocaleString(), unit: 'KILOMETERS', col: '#E8E6E1' },
  ];

  stats.forEach((st, idx) => {
    const x = 72 + idx * 215;
    const y = H - 156;
    ctx.fillStyle = '#969EA9';
    ctx.font = '14px "Noto Sans SC", "SimSun", sans-serif';
    ctx.fillText(st.label, x, y);

    ctx.fillStyle = st.col;
    ctx.font = '500 38px "IBM Plex Mono", "Georgia", serif';
    ctx.fillText(st.value, x, y + 48);

    ctx.fillStyle = 'rgba(150, 158, 169, 0.72)';
    ctx.font = 'italic 12px "Georgia", serif';
    ctx.fillText(st.unit, x, y + 70);
  });

  // 7. 右下角已解锁勋章与多交通方式里程铭牌
  const unlocked = (analytics.achievements || []).filter((a) => a.unlocked);
  const badgeStr = unlocked.length
    ? unlocked.map((a) => `${a.icon} ${a.title}`).slice(0, 4).join('   ')
    : '🌍 星球旅程开启中';

  ctx.textAlign = 'right';
  ctx.fillStyle = '#fde68a';
  ctx.font = '600 17px "SimSun", "Songti SC", serif';
  ctx.fillText(`已点亮荣誉勋章 (${unlocked.length}/${analytics.achievements.length})`, W - 72, H - 148);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '15px "SimSun", "Songti SC", serif';
  ctx.fillText(badgeStr, W - 72, H - 114);

  const activeModes = Object.keys(TRANSPORT_MODES)
    .filter((m) => (analytics.byModeKm[m] || 0) > 0)
    .map((m) => `${TRANSPORT_MODES[m].icon}${TRANSPORT_MODES[m].label} ${Math.round(analytics.byModeKm[m]).toLocaleString()}km`)
    .join(' · ');

  ctx.fillStyle = 'rgba(148, 163, 184, 0.92)';
  ctx.font = '13.5px "SimSun", "Songti SC", serif';
  ctx.fillText(activeModes || '准备好开启下一段星际旅程', W - 72, H - 56);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}
