// ============================================
// 音效系统 - Web Audio API 合成音效(无需外部音频文件)
// 兼容: 浏览器 AudioContext / 微信小游戏 wx.createWebAudioContext
// ============================================

import storage from './storage.js';

class SoundManager {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this._initContext();
  }

  _initContext() {
    try {
      if (typeof wx !== 'undefined' && wx.createWebAudioContext) {
        this.ctx = wx.createWebAudioContext();
      } else if (typeof AudioContext !== 'undefined') {
        this.ctx = new AudioContext();
      } else if (typeof webkitAudioContext !== 'undefined') {
        this.ctx = new webkitAudioContext();
      }
    } catch (e) {
      console.warn('Web Audio API 不可用', e);
    }
  }

  // 确保 AudioContext 已激活(iOS/微信需要用户交互后 resume)
  _ensureResumed() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  // 基础: 播放一个音调
  _playTone(freq, duration, type = 'sine', volume = 0.3, delay = 0) {
    if (!this.ctx || !storage.getSoundOn()) return;
    this._ensureResumed();

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  // 基础: 播放噪声(用于打击感)
  _playNoise(duration, volume = 0.15) {
    if (!this.ctx || !storage.getSoundOn()) return;
    this._ensureResumed();

    const now = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 3);
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    source.connect(gain);
    gain.connect(this.ctx.destination);
    source.start(now);
  }

  // ===== 游戏音效 =====

  // 方块落地
  drop() {
    this._playNoise(0.08, 0.12);
    this._playTone(220, 0.1, 'sine', 0.2);
  }

  // 合成(升调,等级越高音越高)
  merge(level = 1) {
    const baseFreq = 330 + level * 40;
    this._playTone(baseFreq, 0.15, 'sine', 0.25);
    this._playTone(baseFreq * 1.5, 0.12, 'sine', 0.2, 0.06);
  }

  // 连击(琶音上行)
  combo(comboCount = 2) {
    const base = 400 + comboCount * 60;
    for (let i = 0; i < Math.min(comboCount, 4); i++) {
      this._playTone(base + i * 80, 0.12, 'triangle', 0.2, i * 0.08);
    }
  }

  // 游戏结束(下行音)
  gameOver() {
    this._playTone(440, 0.2, 'sine', 0.25);
    this._playTone(350, 0.2, 'sine', 0.2, 0.15);
    this._playTone(280, 0.35, 'sine', 0.2, 0.3);
  }

  // 按钮点击
  tap() {
    this._playTone(600, 0.06, 'sine', 0.12);
  }

  // 购买成功
  purchase() {
    this._playTone(520, 0.1, 'triangle', 0.2);
    this._playTone(660, 0.1, 'triangle', 0.2, 0.08);
    this._playTone(780, 0.15, 'triangle', 0.2, 0.16);
  }

  // 倒计时警告(最后2秒)
  tick() {
    this._playTone(880, 0.05, 'square', 0.08);
  }

  // 复活
  revive() {
    this._playTone(440, 0.12, 'sine', 0.2);
    this._playTone(550, 0.12, 'sine', 0.2, 0.1);
    this._playTone(660, 0.12, 'sine', 0.2, 0.2);
    this._playTone(880, 0.2, 'sine', 0.25, 0.3);
  }
}

const sound = new SoundManager();
export default sound;
