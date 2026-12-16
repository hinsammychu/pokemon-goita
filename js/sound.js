(function (G) {
  'use strict';

  /**
   * Synthesized Web Audio sound effects (authentic bamboo tile clack, pass swoosh, chimes, fanfare).
   * Zero external audio assets needed; unlocks cleanly on first iOS/iPadOS touch gesture.
   */
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.enabled = true;
    }

    unlock() {
      if (!this.enabled) return;
      try {
        if (!this.ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          this.ctx = new AudioCtx();
        }
        if (this.ctx.state === 'suspended') {
          this.ctx.resume();
        }
      } catch (_) {}
    }

    _ready() {
      if (!this.enabled) return false;
      this.unlock();
      return Boolean(this.ctx);
    }

    // Crisp bamboo Goita tile snap ("パチッ!")
    playClack(pitch = 1.0, heavy = false) {
      if (!this._ready()) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;

      // Woody knock oscillator
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime((heavy ? 320 : 460) * pitch, now);
      osc.frequency.exponentialRampToValueAtTime((heavy ? 110 : 150) * pitch, now + 0.055);

      gain.gain.setValueAtTime(heavy ? 0.42 : 0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);

      // Sharp click transient using short filtered noise burst
      const bufferSize = Math.floor(ctx.sampleRate * 0.03);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.22));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = (heavy ? 1400 : 2200) * pitch;
      filter.Q.value = 1.8;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(heavy ? 0.55 : 0.36, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
    }

    playSelect() {
      if (!this._ready()) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.05);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
    }

    playPass() {
      if (!this._ready()) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.11);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    }

    playDefend() {
      this.playClack(1.12, false);
      if (!this._ready()) return;
      const ctx = this.ctx;
      const now = ctx.currentTime + 0.025;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.setValueAtTime(988, now + 0.06);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    playAttack(isHigh = false) {
      this.playClack(isHigh ? 0.88 : 1.0, isHigh);
    }

    playDeal() {
      if (!this._ready()) return;
      for (let i = 0; i < 4; i++) {
        setTimeout(() => this.playClack(0.95 + i * 0.06, false), i * 55);
      }
    }

    playWin(isDouble = false) {
      if (!this._ready()) return;
      const ctx = this.ctx;
      const notes = isDouble
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const now = ctx.currentTime + idx * 0.095;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.4);
      });
    }
  }

  G.sound = new SoundFX();
})(window.Goita = window.Goita || {});
