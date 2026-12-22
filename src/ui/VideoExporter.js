/**
 * 「留影 · Capture」统一照片拍摄与动态视频录制合成引擎
 * - 复用 WebGL Canvas + 离屏 2D Canvas 合成，绝不录制浏览器操作 UI
 * - 支持录制暂停 / 继续（暂停期间画面与时长不计入视频）/ 结束保存 / 取消释放
 * - 支持 1080P / 720P 30fps，以及品牌水印、远景诗句、城市名称、旅行字幕的独立开关
 */

export const DEFAULT_CAPTURE_PREFS = {
  resolution: typeof window !== 'undefined' && window.innerWidth < 768 ? '720p' : '1080p',
  photoBrandWatermark: true,
  videoBrandWatermark: true,
  paleBlueDotQuote: true,
  cityLabels: 'follow', // 'follow' | 'hide'
  travelSubtitle: 'follow', // 'follow' | 'hide'
};

export function loadCapturePrefs() {
  try {
    const raw = localStorage.getItem('es_capture_prefs');
    if (!raw) return { ...DEFAULT_CAPTURE_PREFS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_CAPTURE_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_CAPTURE_PREFS };
  }
}

export function saveCapturePrefs(prefs) {
  try {
    localStorage.setItem('es_capture_prefs', JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * 在导出画布上统一绘制所有可选叠加层（照片与视频完全共享，确保导出与浏览视觉一致）
 */
export function drawCaptureOverlays(ctx, W, H, overlayState = {}, prefs = DEFAULT_CAPTURE_PREFS, isPhoto = false) {
  const showBrand = isPhoto ? prefs.photoBrandWatermark : prefs.videoBrandWatermark;
  const showPbd = prefs.paleBlueDotQuote !== false;
  const showCities = prefs.cityLabels !== 'hide';
  const showSubtitle = prefs.travelSubtitle !== 'hide';

  const shortSide = Math.min(W, H);
  const uiScale = Math.max(0.72, Math.min(1.35, shortSide / 900));

  // 1. 城市名称标签与细微引导线（跟随当前画面）
  if (showCities && Array.isArray(overlayState.labels) && overlayState.labels.length > 0) {
    const vw = overlayState.viewportW || W;
    const vh = overlayState.viewportH || H;
    const scaleCss = Math.max(W / vw, H / vh);
    const offsetX = (W - vw * scaleCss) * 0.5;
    const offsetY = (H - vh * scaleCss) * 0.5;
    const compact = Boolean(overlayState.labelsCompact);
    const fontPx = Math.round((compact ? 11.5 : 13) * uiScale);

    ctx.save();
    ctx.font = `${fontPx}px "Noto Sans SC", "SimSun", sans-serif`;
    ctx.textBaseline = 'middle';

    for (const lb of overlayState.labels) {
      const alpha = Math.max(0, Math.min(1, lb.opacity ?? 1));
      if (alpha <= 0.02) continue;

      const ax = offsetX + (lb.anchorX ?? lb.x) * scaleCss;
      const ay = offsetY + (lb.anchorY ?? lb.y) * scaleCss;
      const lx = offsetX + lb.x * scaleCss;
      const ly = offsetY + lb.y * scaleCss;

      ctx.globalAlpha = alpha;

      if (lb.hasLeader) {
        ctx.strokeStyle = lb.isSelected ? 'rgba(216, 189, 136, 0.62)' : 'rgba(232, 230, 225, 0.34)';
        ctx.lineWidth = Math.max(1, 1.05 * uiScale);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(lx, ly - 4 * uiScale);
        ctx.stroke();
      }

      const text = lb.order ? `${lb.order} ${lb.city}` : lb.city;
      const tw = ctx.measureText(text).width;
      const padX = 8 * uiScale;
      const boxH = (compact ? 19 : 22) * uiScale;
      const boxW = tw + padX * 2;
      const bx = lx - boxW * 0.5;
      const by = ly - boxH;

      ctx.fillStyle = 'rgba(15, 22, 32, 0.74)';
      ctx.strokeStyle = lb.isSelected ? 'rgba(216, 189, 136, 0.58)' : 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = Math.max(1, uiScale);
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(bx, by, boxW, boxH, boxH * 0.5);
      } else {
        ctx.rect(bx, by, boxW, boxH);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = lb.isSelected ? '#D8BD88' : '#E8E6E1';
      ctx.textAlign = 'center';
      ctx.fillText(text, lx, by + boxH * 0.52);
    }
    ctx.restore();
  }

  // 2. 底部柔和电影感暗角（当需要承载字幕或远景诗句时增强深空可读性）
  const pbdAlpha = showPbd ? Math.max(0, Math.min(1, overlayState.pbdAlpha || 0)) : 0;
  const subObj = overlayState.subtitle || {};
  const hasActiveSub = showSubtitle && (subObj.title || subObj.enItalic) && (subObj.alpha ?? 1) > 0.02;

  if (pbdAlpha > 0.02 || hasActiveSub) {
    const gradH = Math.round(190 * uiScale);
    const grad = ctx.createLinearGradient(0, H - gradH, 0, H);
    grad.addColorStop(0, 'rgba(3, 5, 9, 0)');
    grad.addColorStop(1, 'rgba(3, 5, 9, 0.82)');
    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(0, H - gradH, W, gradH);
    ctx.restore();
  }

  // 3. 左上角品牌水印（独立于远景诗句与旅行字幕）
  if (showBrand) {
    ctx.save();
    const padLeft = Math.round(42 * uiScale);
    const padTop = Math.round(52 * uiScale);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(232, 230, 225, 0.88)';
    ctx.font = `italic ${Math.round(24 * uiScale)}px "Cormorant Garamond", "Georgia", serif`;
    ctx.fillText('Endless Shores', padLeft, padTop);

    ctx.fillStyle = 'rgba(216, 189, 136, 0.80)';
    ctx.font = `300 ${Math.round(13.5 * uiScale)}px "Noto Serif SC", "SimSun", serif`;
    ctx.fillText('无尽的彼岸 · 此岸已至，彼岸无尽', padLeft, padTop + Math.round(23 * uiScale));
    ctx.restore();
  }

  // 4. 远景诗句（A Pale Blue Dot，不包含地月比例技术说明，自适应横竖画幅防裁切）
  if (pbdAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = pbdAlpha;
    ctx.textAlign = 'center';
    const marginBottom = Math.max(46, Math.round(H * 0.072));
    const maxTextW = W - Math.round(56 * uiScale);

    const enPx = Math.min(Math.round(21 * uiScale), Math.floor(W / 24));
    const zhPx = Math.min(Math.round(15.5 * uiScale), Math.floor(W / 26));

    ctx.fillStyle = 'rgba(232, 230, 225, 0.90)';
    ctx.font = `italic ${enPx}px "Cormorant Garamond", "Georgia", serif`;
    ctx.fillText('All my journeys, on this little blue planet.', W * 0.5, H - marginBottom - Math.round(26 * uiScale), maxTextW);

    ctx.fillStyle = 'rgba(216, 189, 136, 0.88)';
    ctx.font = `300 ${zhPx}px "Noto Serif SC", "SimSun", serif`;
    ctx.fillText('我所有的远方，都在这颗小小的蓝色星球上。', W * 0.5, H - marginBottom, maxTextW);
    ctx.restore();
  }

  // 5. 旅行 / 重逢 / 年龄章节 / 初见 / 故乡序章电影字幕（当远景诗句未处于主导显示时绘制，避免重叠）
  if (hasActiveSub && pbdAlpha < 0.35) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, subObj.alpha ?? 1)) * (1 - pbdAlpha / 0.35);
    ctx.textAlign = 'center';
    const baseBottom = Math.max(46, Math.round(H * 0.068));
    const maxTextW = W - Math.round(64 * uiScale);

    if (subObj.enItalic) {
      // 电影叙事双语或三行字幕（如 Paris, again. / Welcome home. / At eighteen. / Once, this was my entire world.）
      const enSize = Math.min(Math.round(24 * uiScale), Math.floor(W / 20));
      const zhSize = Math.min(Math.round(16 * uiScale), Math.floor(W / 24));
      const metaSize = Math.min(Math.round(13 * uiScale), Math.floor(W / 28));

      const hasSubMeta = Boolean(subObj.sub);
      const yEn = H - baseBottom - Math.round((hasSubMeta ? 50 : 28) * uiScale);
      const yZh = H - baseBottom - Math.round((hasSubMeta ? 24 : 2) * uiScale);

      ctx.fillStyle = 'rgba(232, 230, 225, 0.94)';
      ctx.font = `italic ${enSize}px "Cormorant Garamond", "Georgia", serif`;
      ctx.fillText(subObj.enItalic, W * 0.5, yEn, maxTextW);

      if (subObj.title) {
        ctx.fillStyle = 'rgba(216, 189, 136, 0.92)';
        ctx.font = `300 ${zhSize}px "Noto Serif SC", "SimSun", serif`;
        ctx.fillText(subObj.title, W * 0.5, yZh, maxTextW);
      }

      if (hasSubMeta) {
        ctx.fillStyle = 'rgba(216, 189, 136, 0.76)';
        ctx.font = `300 ${metaSize}px "Noto Serif SC", "SimSun", serif`;
        ctx.fillText(subObj.sub, W * 0.5, H - baseBottom, maxTextW);
      }
    } else {
      // 常规航段演播字幕
      const titleSize = Math.min(Math.round(23 * uiScale), Math.floor(W / 22));
      const subSize = Math.min(Math.round(13.5 * uiScale), Math.floor(W / 28));

      ctx.fillStyle = '#E8E6E1';
      ctx.font = `400 ${titleSize}px "Noto Serif SC", "SimSun", serif`;
      ctx.fillText(subObj.title, W * 0.5, H - baseBottom - Math.round(26 * uiScale), maxTextW);

      if (subObj.sub) {
        ctx.fillStyle = 'rgba(216, 189, 136, 0.90)';
        ctx.font = `${subSize}px "IBM Plex Mono", "Noto Serif SC", serif`;
        ctx.fillText(subObj.sub, W * 0.5, H - baseBottom, maxTextW);
      }
    }
    ctx.restore();
  }
}

/**
 * 留影 · 拍摄当前视角高清照片（自适应当前横屏/竖屏画幅比例，避免裁切）
 */
export function captureCleanPhoto(webglCanvas, overlayState = {}, prefs = DEFAULT_CAPTURE_PREFS) {
  if (!webglCanvas || webglCanvas.width === 0 || webglCanvas.height === 0) {
    throw new Error('地球画布尚未就绪');
  }
  const aspect = webglCanvas.width / webglCanvas.height;
  const targetLong = prefs.resolution === '720p' ? 1280 : 1920;
  let W;
  let H;
  if (aspect >= 1) {
    W = targetLong;
    H = Math.round(targetLong / aspect);
  } else {
    H = targetLong;
    W = Math.round(targetLong * aspect);
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#030509';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(webglCanvas, 0, 0, W, H);

  drawCaptureOverlays(ctx, W, H, overlayState, prefs, true);

  const dataUrl = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

export class TravelVideoRecorder {
  constructor() {
    this.isRecording = false;
    this.isPaused = false;
    this.cancelled = false;
    this.recorder = null;
    this.stream = null;
    this.chunks = [];
    this.rafId = null;
    this.canvas = null;
    this.ctx = null;
    this.webglCanvas = null;
    this.accumulatedMs = 0;
    this.segmentStartMs = 0;

    this.subtitle = { title: '', sub: '', enItalic: '', alpha: 1 };
    this.overlayProvider = null;
    this.prefs = loadCapturePrefs();
  }

  setPrefs(prefs) {
    this.prefs = { ...DEFAULT_CAPTURE_PREFS, ...prefs };
  }

  setOverlayProvider(fn) {
    this.overlayProvider = typeof fn === 'function' ? fn : null;
  }

  setSubtitle(title, sub = '', enItalic = '', alpha = 1) {
    this.subtitle = {
      title: title || '',
      sub: sub || '',
      enItalic: enItalic || '',
      alpha: alpha ?? 1,
    };
  }

  getElapsedSeconds() {
    if (!this.isRecording) return 0;
    const activeSegment = this.isPaused ? 0 : performance.now() - this.segmentStartMs;
    return Math.max(0, (this.accumulatedMs + activeSegment) / 1000);
  }

  _getTargetDimensions(webglCanvas) {
    const is1080 = this.prefs.resolution !== '720p';
    const isPortrait = webglCanvas && webglCanvas.height > webglCanvas.width;
    if (isPortrait) {
      return is1080 ? { W: 1080, H: 1920 } : { W: 720, H: 1280 };
    }
    return is1080 ? { W: 1920, H: 1080 } : { W: 1280, H: 720 };
  }

  _startDrawLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    const step = () => {
      if (!this.isRecording || this.isPaused || !this.ctx || !this.canvas || !this.webglCanvas) {
        this.rafId = null;
        return;
      }
      const W = this.canvas.width;
      const H = this.canvas.height;
      const ctx = this.ctx;

      ctx.fillStyle = '#030509';
      ctx.fillRect(0, 0, W, H);

      const sw = this.webglCanvas.width;
      const sh = this.webglCanvas.height;
      if (sw > 0 && sh > 0) {
        const scale = Math.max(W / sw, H / sh);
        const dw = sw * scale;
        const dh = sh * scale;
        ctx.drawImage(this.webglCanvas, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
      }

      const dynamicState = this.overlayProvider ? this.overlayProvider() : {};
      const mergedOverlay = {
        ...dynamicState,
        subtitle: dynamicState.subtitle || this.subtitle,
      };
      drawCaptureOverlays(ctx, W, H, mergedOverlay, this.prefs, false);

      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  start(webglCanvas, onComplete) {
    if (this.isRecording || !webglCanvas) return false;
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('当前浏览器不支持原生视频录制 (MediaRecorder)');
    }

    this.webglCanvas = webglCanvas;
    const { W, H } = this._getTargetDimensions(webglCanvas);
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.chunks = [];
    this.cancelled = false;
    this.isPaused = false;
    this.accumulatedMs = 0;
    this.segmentStartMs = performance.now();

    const mimeTypes = [
      'video/mp4;codecs=avc1',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    const chosenMime = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const bps = this.prefs.resolution !== '720p' ? 8_000_000 : 4_500_000;

    this.stream = this.canvas.captureStream(30);
    this.recorder = chosenMime
      ? new MediaRecorder(this.stream, { mimeType: chosenMime, videoBitsPerSecond: bps })
      : new MediaRecorder(this.stream, { videoBitsPerSecond: bps });

    this.recorder.ondataavailable = (e) => {
      if (!this.cancelled && e.data && e.data.size > 0) {
        this.chunks.push(e.data);
      }
    };

    const cleanupResources = () => {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
      if (this.canvas) {
        this.canvas.width = 0;
        this.canvas.height = 0;
        this.canvas = null;
      }
      this.ctx = null;
      this.webglCanvas = null;
      this.recorder = null;
      this.isRecording = false;
      this.isPaused = false;
    };

    this.recorder.onerror = () => {
      this.chunks = [];
      cleanupResources();
      if (onComplete) onComplete(null, true);
    };

    this.recorder.onstop = () => {
      const wasCancelled = this.cancelled;
      const recordedChunks = this.chunks;
      this.chunks = [];
      cleanupResources();

      if (wasCancelled || recordedChunks.length === 0) {
        if (onComplete) onComplete(null, true);
        return;
      }

      const ext = chosenMime.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(recordedChunks, { type: chosenMime || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `EndlessShores-无尽的彼岸-${new Date().toISOString().slice(0, 10)}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      if (onComplete) onComplete(ext, false);
    };

    this.isRecording = true;
    this.recorder.start(250);
    this._startDrawLoop();
    return true;
  }

  pause() {
    if (!this.isRecording || this.isPaused) return false;
    this.accumulatedMs += Math.max(0, performance.now() - this.segmentStartMs);
    this.isPaused = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.recorder && this.recorder.state === 'recording' && typeof this.recorder.pause === 'function') {
      this.recorder.pause();
    }
    return true;
  }

  resume() {
    if (!this.isRecording || !this.isPaused) return false;
    this.isPaused = false;
    this.segmentStartMs = performance.now();
    if (this.recorder && this.recorder.state === 'paused' && typeof this.recorder.resume === 'function') {
      this.recorder.resume();
    }
    this._startDrawLoop();
    return true;
  }

  stop() {
    if (!this.isRecording || !this.recorder) return;
    this.cancelled = false;
    if (this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
  }

  cancel() {
    if (!this.isRecording || !this.recorder) return;
    this.cancelled = true;
    if (this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
  }
}

export const videoRecorder = new TravelVideoRecorder();
