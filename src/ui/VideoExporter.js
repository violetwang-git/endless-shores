/**
 * 纯前端旅行演播视频录制导出器
 * 基于 HTMLCanvasElement.captureStream(30) + MediaRecorder，
 * 实时合成 3D WebGL 地球画面与 Endless Shores 品牌水印 + 电影字幕，自动下载分享视频
 */
export class TravelVideoRecorder {
  constructor() {
    this.isRecording = false;
    this.recorder = null;
    this.chunks = [];
    this.rafId = null;
    this.canvas = null;
    this.ctx = null;
    this.subtitle = { title: '', sub: '' };
  }

  setSubtitle(title, sub = '') {
    this.subtitle = { title: title || '', sub: sub || '' };
  }

  start(webglCanvas, onComplete) {
    if (this.isRecording || !webglCanvas) return false;
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('当前浏览器不支持原生视频录制 (MediaRecorder)');
    }

    const W = 1280;
    const H = 720;
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.chunks = [];

    const drawLoop = () => {
      if (!this.isRecording) return;
      const ctx = this.ctx;
      ctx.fillStyle = '#030509';
      ctx.fillRect(0, 0, W, H);

      // 等比绘制 3D WebGL 地球画面
      const sw = webglCanvas.width;
      const sh = webglCanvas.height;
      if (sw > 0 && sh > 0) {
        const scale = Math.max(W / sw, H / sh);
        const dw = sw * scale;
        const dh = sh * scale;
        ctx.drawImage(webglCanvas, (W - dw) / 2, (H - dh) / 2, dw, dh);
      }

      // 电影感上下暗角
      const grad = ctx.createLinearGradient(0, H - 180, 0, H);
      grad.addColorStop(0, 'rgba(3, 5, 9, 0)');
      grad.addColorStop(1, 'rgba(3, 5, 9, 0.85)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, H - 180, W, 180);

      // 左上角极简杂志水印
      ctx.fillStyle = 'rgba(232, 230, 225, 0.88)';
      ctx.font = 'italic 22px "Georgia", serif';
      ctx.fillText('Endless Shores', 42, 52);
      ctx.fillStyle = 'rgba(216, 189, 136, 0.82)';
      ctx.font = '14px "SimSun", serif';
      ctx.fillText('无尽的彼岸 · 个人旅行数字博物馆', 42, 76);

      // 底部电影演播字幕
      if (this.subtitle.title) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#E8E6E1';
        ctx.font = '26px "SimSun", serif';
        ctx.fillText(this.subtitle.title, W / 2, H - 64);

        if (this.subtitle.sub) {
          ctx.fillStyle = 'rgba(216, 189, 136, 0.9)';
          ctx.font = '15px "IBM Plex Mono", "Georgia", serif';
          ctx.fillText(this.subtitle.sub, W / 2, H - 36);
        }
        ctx.textAlign = 'left';
      }

      this.rafId = requestAnimationFrame(drawLoop);
    };

    const mimeTypes = [
      'video/mp4;codecs=avc1',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    const chosenMime = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    const stream = this.canvas.captureStream(30);
    this.recorder = chosenMime
      ? new MediaRecorder(stream, { mimeType: chosenMime, videoBitsPerSecond: 4_500_000 })
      : new MediaRecorder(stream);

    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };

    this.recorder.onstop = () => {
      cancelAnimationFrame(this.rafId);
      const ext = chosenMime.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(this.chunks, { type: chosenMime || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `EndlessShores-无尽的彼岸-${new Date().toISOString().slice(0, 10)}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      this.isRecording = false;
      if (onComplete) onComplete(ext);
    };

    this.isRecording = true;
    this.recorder.start(250);
    drawLoop();
    return true;
  }

  stop() {
    if (!this.isRecording || !this.recorder) return;
    if (this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
  }
}

export const videoRecorder = new TravelVideoRecorder();
