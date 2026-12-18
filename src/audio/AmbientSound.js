/**
 * Web Audio API 静谧城市环境音引擎（零外部音频依赖，离线可用）
 * 支持：
 * - ocean     海浪拍岸（尼斯 / 冰岛）
 * - rain      微雨街巷（成都 / 伦敦）
 * - accordion 温暖手风琴和弦氛围（巴黎）
 * - breeze    山谷林间微风（川西 / 京都）
 * - stadium   远景球场氛围声（曼彻斯特）
 */
export const AMBIENT_PRESETS = {
  '': { id: '', label: '静音（无环境音）' },
  ocean: { id: 'ocean', label: '海浪拍岸（海滨 / 峡湾）' },
  rain: { id: 'rain', label: '微雨夜巷（雨夜 / 古镇）' },
  accordion: { id: 'accordion', label: '街头手风琴和弦（巴黎氛围）' },
  breeze: { id: 'breeze', label: '山谷清风（雪山 / 竹林）' },
  stadium: { id: 'stadium', label: '远景声浪（球场 / 剧场）' },
};

class AmbientSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.activeNodes = [];
    this.timers = [];
    this.currentPreset = '';
    this.isPlaying = false;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  _createPinkNoiseBuffer(seconds = 4) {
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * seconds;
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  play(presetId) {
    this.stop();
    if (!presetId || !AMBIENT_PRESETS[presetId]) return;

    this._ensureContext();
    this.currentPreset = presetId;
    this.isPlaying = true;

    const now = this.ctx.currentTime;
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.001, now);
    this.masterGain.gain.exponentialRampToValueAtTime(0.24, now + 1.2);
    this.masterGain.connect(this.ctx.destination);

    if (presetId === 'ocean' || presetId === 'rain' || presetId === 'breeze' || presetId === 'stadium') {
      const src = this.ctx.createBufferSource();
      src.buffer = this._createPinkNoiseBuffer(5);
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      if (presetId === 'ocean') {
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        // 用 LFO 模拟海浪潮汐起伏
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 0.14;
        lfoGain.gain.value = 260;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        this.activeNodes.push(lfo);
      } else if (presetId === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.value = 1400;
        filter.Q.value = 0.7;
      } else if (presetId === 'breeze') {
        filter.type = 'bandpass';
        filter.frequency.value = 620;
        filter.Q.value = 1.6;
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 0.09;
        lfoGain.gain.value = 240;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        this.activeNodes.push(lfo);
      } else {
        filter.type = 'lowpass';
        filter.frequency.value = 780;
      }

      src.connect(filter);
      filter.connect(this.masterGain);
      src.start();
      this.activeNodes.push(src);
    } else if (presetId === 'accordion') {
      // 柔和的巴黎风格三和弦垫底脉冲
      const chords = [
        [261.63, 329.63, 392.0], // C
        [220.0, 261.63, 329.63], // Am
        [174.61, 220.0, 261.63], // F
        [196.0, 246.94, 293.66], // G
      ];
      let step = 0;
      const playChord = () => {
        if (!this.isPlaying || !this.ctx || !this.masterGain) return;
        const t = this.ctx.currentTime;
        const freqs = chords[step % chords.length];
        step++;
        freqs.forEach((f) => {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.value = f;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.08, t + 0.6);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
          osc.connect(g);
          g.connect(this.masterGain);
          osc.start(t);
          osc.stop(t + 2.7);
        });
      };
      playChord();
      const id = setInterval(playChord, 2600);
      this.timers.push(id);
    }
  }

  stop() {
    this.isPlaying = false;
    this.currentPreset = '';
    this.timers.forEach((t) => clearInterval(t));
    this.timers = [];
    this.activeNodes.forEach((n) => {
      try { n.stop(); } catch {}
    });
    this.activeNodes = [];
    if (this.masterGain) {
      try { this.masterGain.disconnect(); } catch {}
      this.masterGain = null;
    }
  }
}

export const ambientSound = new AmbientSoundEngine();
