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

  // 1. 深空底色
  ctx.fillStyle = '#020611';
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

  // 4. 全息科技测绘外框与四角准星刻度
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  const drawCorner = (x, y, dx, dy) => {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y + dy * 28);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * 28, y);
    ctx.stroke();
  };
  drawCorner(36, 36, 1, 1);
  drawCorner(W - 36, 36, -1, 1);
  drawCorner(36, H - 36, 1, -1);
  drawCorner(W - 36, H - 36, -1, -1);

  // 5. 顶部星球纪元标题印章（英文斜体 + 中文宋体）
  ctx.fillStyle = '#7dd3fc';
  ctx.font = 'italic 600 18px "Georgia", "Times New Roman", serif';
  ctx.fillText('ENDLESS SHORES · THIS SHORE ARRIVED, INFINITE BEYOND', 72, 84);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 38px "SimSun", "Songti SC", "NSimSun", serif';
  ctx.fillText('无尽的彼岸 · 星球足迹纪元', 72, 132);

  const dateStr = new Date().toISOString().slice(0, 10);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
  ctx.font = 'italic 16px "Georgia", "Times New Roman", serif';
  ctx.textAlign = 'right';
  ctx.fillText(`TELEMETRY SNAPSHOT // ${dateStr}`, W - 72, 84);
  ctx.textAlign = 'left';

  // 6. 底部五大核心统计指标阵列
  const stats = [
    { label: '此岸已至', value: `${analytics.thisShoreCount}`, unit: 'THIS SHORE' },
    { label: '无尽彼岸', value: `${analytics.beyondShoreCount} / ∞`, unit: 'BEYOND' },
    { label: '点亮国家', value: `${analytics.countriesCount}`, unit: 'COUNTRIES' },
    { label: '此岸里程', value: analytics.totalKm.toLocaleString(), unit: 'KILOMETERS' },
  ];

  stats.forEach((st, idx) => {
    const x = 72 + idx * 215;
    const y = H - 156;
    ctx.fillStyle = 'rgba(125, 211, 252, 0.82)';
    ctx.font = '15px "SimSun", "Songti SC", serif';
    ctx.fillText(st.label, x, y);

    ctx.fillStyle = idx === 1 ? '#fde68a' : '#ffffff';
    ctx.font = 'bold 40px "SimSun", "Georgia", serif';
    ctx.fillText(st.value, x, y + 50);

    ctx.fillStyle = 'rgba(56, 189, 248, 0.58)';
    ctx.font = 'italic 600 12px "Georgia", "Times New Roman", serif';
    ctx.fillText(st.unit, x, y + 72);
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
