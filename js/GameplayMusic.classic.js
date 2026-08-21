/**
 * GameplayMusic.classic.js
 * ------------------------------------------------------------
 * 根据 xietian789-arch/xxt666 的 ProceduralSpaceSynth.ts 适配：
 * 浏览器实时合成低饱和、五声音阶倾向的太空管弦氛围，不依赖外部音频文件。
 * 当前项目仅保留适合游戏背景的钢琴、弦乐、钟琴、低频基底与空间脉冲。
 */
(function () {
  'use strict';

  const STORAGE_ENABLED = 'xingtu.music.enabled';
  const STORAGE_VOLUME = 'xingtu.music.volume';
  const DEFAULT_VOLUME = 0.42;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  class GameplayMusic {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.musicBus = null;
      this.reverb = null;
      this.delay = null;
      this.delayFeedback = null;
      this.scheduler = null;
      this.isPlaying = false;
      this.nextStepTime = 0;
      this.step = 0;
      this.bar = 0;
      this.bpm = 80;
      this.scheduleAhead = 0.14;
      this.enabled = this._readBoolean(STORAGE_ENABLED, true);
      this.volume = this._readNumber(STORAGE_VOLUME, DEFAULT_VOLUME);

      // 与源仓库“羽调 · 广寒月背探秘”的和声语言保持一致。
      this.progression = [
        { bass: 36.71, notes: [146.83, 220.00, 261.63, 349.23, 440.00] }, // Dm9
        { bass: 58.27, notes: [116.54, 174.61, 233.08, 293.66, 349.23] }, // Bbmaj7
        { bass: 65.41, notes: [130.81, 196.00, 261.63, 293.66, 392.00] }, // Cadd9
        { bass: 49.00, notes: [146.83, 220.00, 293.66, 392.00, 440.00] }, // Dsus2/G
      ];
    }

    _readBoolean(key, fallback) {
      try {
        const value = localStorage.getItem(key);
        return value === null ? fallback : value !== 'false';
      } catch (_) {
        return fallback;
      }
    }

    _readNumber(key, fallback) {
      try {
        const storedValue = localStorage.getItem(key);
        if (storedValue === null) return fallback;
        const value = Number(storedValue);
        return Number.isFinite(value) ? clamp(value, 0, 1) : fallback;
      } catch (_) {
        return fallback;
      }
    }

    _persist() {
      try {
        localStorage.setItem(STORAGE_ENABLED, String(this.enabled));
        localStorage.setItem(STORAGE_VOLUME, String(this.volume));
      } catch (_) {}
    }

    /** 在“开始航行”的用户手势中创建 AudioContext，首页仍保持静音。 */
    arm() {
      this._init();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    _init() {
      if (this.ctx) return;
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;

      const ctx = new AudioContextClass();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0, ctx.currentTime);
      this.masterGain = master;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-25, ctx.currentTime);
      compressor.knee.setValueAtTime(20, ctx.currentTime);
      compressor.ratio.setValueAtTime(2.4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.04, ctx.currentTime);
      compressor.release.setValueAtTime(0.55, ctx.currentTime);

      const musicBus = ctx.createGain();
      musicBus.gain.setValueAtTime(0.78, ctx.currentTime);
      this.musicBus = musicBus;

      const reverb = ctx.createConvolver();
      reverb.buffer = this._buildImpulseResponse(4.2, 2.35);
      this.reverb = reverb;
      const reverbGain = ctx.createGain();
      reverbGain.gain.setValueAtTime(0.38, ctx.currentTime);

      const delay = ctx.createDelay(2.0);
      delay.delayTime.setValueAtTime((60 / this.bpm) * 0.75, ctx.currentTime);
      this.delay = delay;
      const feedback = ctx.createGain();
      feedback.gain.setValueAtTime(0.22, ctx.currentTime);
      this.delayFeedback = feedback;
      const delayGain = ctx.createGain();
      delayGain.gain.setValueAtTime(0.17, ctx.currentTime);

      musicBus.connect(compressor);
      musicBus.connect(reverb);
      musicBus.connect(delay);
      reverb.connect(reverbGain);
      reverbGain.connect(compressor);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(delayGain);
      delayGain.connect(compressor);
      compressor.connect(master);
      master.connect(ctx.destination);
    }

    _buildImpulseResponse(duration, decay) {
      const ctx = this.ctx;
      const length = Math.floor(ctx.sampleRate * duration);
      const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let channel = 0; channel < 2; channel++) {
        const data = impulse.getChannelData(channel);
        for (let i = 0; i < length; i++) {
          const envelope = Math.pow(1 - i / length, decay);
          data[i] = (Math.random() * 2 - 1) * envelope * 0.72;
        }
      }
      return impulse;
    }

    async start() {
      this._init();
      if (!this.ctx || this.isPlaying) return;
      if (this.ctx.state === 'suspended') {
        try { await this.ctx.resume(); } catch (_) { return; }
      }

      this.isPlaying = true;
      this.step = 0;
      this.bar = 0;
      this.nextStepTime = this.ctx.currentTime + 0.08;
      this._rampMaster(this.enabled ? this.volume : 0, 0.9);
      this._schedulerTick();
      this.scheduler = window.setInterval(() => this._schedulerTick(), 25);
    }

    /**
     * 停止生成新音符并淡出。结局/首页使用 suspend=true，确保完全静音且节省资源。
     */
    stop(suspend = true) {
      if (this.scheduler !== null) {
        window.clearInterval(this.scheduler);
        this.scheduler = null;
      }
      this.isPlaying = false;
      if (!this.ctx || !this.masterGain) return;
      this._rampMaster(0, 0.28);
      if (suspend) {
        window.setTimeout(() => {
          if (!this.isPlaying && this.ctx && this.ctx.state === 'running') {
            this.ctx.suspend().catch(() => {});
          }
        }, 360);
      }
    }

    setEnabled(enabled) {
      this.enabled = !!enabled;
      this._persist();
      if (this.isPlaying) this._rampMaster(this.enabled ? this.volume : 0, 0.22);
    }

    toggle() {
      this.setEnabled(!this.enabled);
      return this.enabled;
    }

    setVolume(volume) {
      this.volume = clamp(Number(volume) || 0, 0, 1);
      this._persist();
      if (this.isPlaying && this.enabled) this._rampMaster(this.volume, 0.08);
    }

    _rampMaster(value, timeConstant) {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const gain = this.masterGain.gain;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(clamp(value, 0, 1), now, Math.max(0.015, timeConstant / 4));
    }

    _schedulerTick() {
      if (!this.isPlaying || !this.ctx) return;
      const sixteenth = (60 / this.bpm) / 4;
      while (this.nextStepTime < this.ctx.currentTime + this.scheduleAhead) {
        this._scheduleStep(this.step, this.nextStepTime);
        this.nextStepTime += sixteenth;
        this.step += 1;
        if (this.step >= 16) {
          this.step = 0;
          this.bar = (this.bar + 1) % 32;
        }
      }
    }

    _scheduleStep(step, time) {
      const chord = this.progression[Math.floor(this.bar / 2) % this.progression.length];
      const arc = 0.58 + Math.sin((this.bar / 32) * Math.PI) * 0.30;
      const beat = 60 / this.bpm;

      if (step === 0) {
        this._triggerPad(chord.notes.slice(0, 4), time, beat * 4.4, arc * 0.33);
        this._triggerDrone(chord.bass, time, beat * 4.2, arc * 0.22);
        this._triggerPiano(chord.notes[0], time, arc * 0.34, true);
      }
      if (step === 4) this._triggerPiano(chord.notes[2], time, arc * 0.25, false);
      if (step === 8) this._triggerPiano(chord.notes[1] * 2, time, arc * 0.29, false);
      if (step === 12) this._triggerPiano(chord.notes[3], time, arc * 0.23, false);

      // 稀疏高频星光，避免持续颗粒感。
      if (step === 6 && this.bar % 2 === 1) {
        this._triggerBell(chord.notes[4] * 2, time, arc * 0.18);
      }
      if (step === 14 && this.bar % 4 === 3) {
        this._triggerBell(chord.notes[2] * 3, time, arc * 0.14);
      }

      // 低存在感的 3+3+2 航行脉冲。
      if ((step === 0 || step === 6 || step === 12) && this.bar >= 6) {
        this._triggerPulse(time, step === 0 ? 0.10 : 0.065);
      }
    }

    _triggerPad(frequencies, time, duration, level) {
      const ctx = this.ctx;
      frequencies.forEach((frequency, index) => {
        const oscillator = ctx.createOscillator();
        oscillator.type = index % 2 ? 'triangle' : 'sine';
        oscillator.frequency.setValueAtTime(frequency, time);
        oscillator.detune.setValueAtTime((index - 1.5) * 2.8, time);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1250 + index * 130, time);
        filter.Q.setValueAtTime(0.55, time);

        const gain = ctx.createGain();
        const voiceLevel = level / frequencies.length;
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, voiceLevel), time + 1.15);
        gain.gain.setValueAtTime(Math.max(0.0002, voiceLevel * 0.86), time + Math.max(1.2, duration - 1.4));
        gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

        oscillator.connect(filter);
        filter.connect(gain);
        gain.connect(this.musicBus);
        oscillator.start(time);
        oscillator.stop(time + duration + 0.08);
      });
    }

    _triggerDrone(frequency, time, duration, level) {
      const ctx = this.ctx;
      const oscillator = ctx.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, time);
      const harmonic = ctx.createOscillator();
      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(frequency * 2, time);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(230, time);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), time + 0.9);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

      oscillator.connect(filter);
      harmonic.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);
      oscillator.start(time);
      harmonic.start(time);
      oscillator.stop(time + duration + 0.1);
      harmonic.stop(time + duration + 0.1);
    }

    _triggerPiano(frequency, time, level, lowAccent) {
      const ctx = this.ctx;
      const oscillator = ctx.createOscillator();
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(frequency, time);
      const overtone = ctx.createOscillator();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(frequency * 2.01, time);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(lowAccent ? 1150 : 1900, time);
      filter.frequency.exponentialRampToValueAtTime(620, time + 2.4);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), time + 0.022);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.00015, level * 0.20), time + 0.65);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 2.7);

      oscillator.connect(filter);
      overtone.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);
      oscillator.start(time);
      overtone.start(time);
      oscillator.stop(time + 2.8);
      overtone.stop(time + 2.8);
    }

    _triggerBell(frequency, time, level) {
      const ctx = this.ctx;
      const oscillator = ctx.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, time);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0002, level), time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 2.6);
      oscillator.connect(gain);
      gain.connect(this.musicBus);
      oscillator.start(time);
      oscillator.stop(time + 2.7);
    }

    _triggerPulse(time, level) {
      const ctx = this.ctx;
      const oscillator = ctx.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(92, time);
      oscillator.frequency.exponentialRampToValueAtTime(48, time + 0.19);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0002, level), time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
      oscillator.connect(gain);
      gain.connect(this.musicBus);
      oscillator.start(time);
      oscillator.stop(time + 0.24);
    }
  }

  XINGTU.GameplayMusic = GameplayMusic;
})();
