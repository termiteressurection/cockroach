// Procedural Web Audio soundscape engine for CARAPACE.
// Pure synthesized glass-harp chimes, gentle window rain, twilight chord pads, and six-legged micro-foley.

const PENTATONIC = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

export class CarapaceAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.rainGain = null;
    this.padGain = null;
    this.padFilter = null;
    this.stepAccum = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.enabled = true;
      this._fadeMaster(0.45);
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.001;
    this.master.connect(this.ctx.destination);

    this._buildRainBed();
    this._buildWarmPad();
    this.enabled = true;
    this._fadeMaster(0.45);
  }

  toggle() {
    if (!this.ctx) {
      this.unlock();
      return true;
    }
    this.enabled = !this.enabled;
    this._fadeMaster(this.enabled ? 0.45 : 0.0001);
    return this.enabled;
  }

  _fadeMaster(val) {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(val, now, 0.14);
  }

  _buildRainBed() {
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 1.4;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150;
    bp.Q.value = 0.55;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.18;

    src.connect(bp);
    bp.connect(this.rainGain);
    this.rainGain.connect(this.master);
    src.start();
  }

  _buildWarmPad() {
    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 540;

    this.padGain = this.ctx.createGain();
    this.padGain.gain.value = 0.065;
    this.padFilter.connect(this.padGain);
    this.padGain.connect(this.master);

    const freqs = [130.81, 196.0, 246.94, 293.66];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freqs[i];
      osc.detune.value = (i - 1.5) * 4.5;
      const g = this.ctx.createGain();
      g.gain.value = 0.25;
      osc.connect(g);
      g.connect(this.padFilter);
      osc.start();
    }
  }

  updateAmbient(weather, visionOn, speed, dt) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const rainLevel = weather === 'neon' || weather === 'sunrain' ? 0.22 : weather === 'mist' ? 0.11 : 0.04;
    this.rainGain.gain.setTargetAtTime(rainLevel, now, 0.4);
    this.padFilter.frequency.setTargetAtTime(visionOn ? 1120 : 520, now, 0.25);
    this.padGain.gain.setTargetAtTime(visionOn ? 0.09 : 0.055, now, 0.25);

    if (speed > 0.35) {
      this.stepAccum += dt * (4.5 + speed * 4.8);
      if (this.stepAccum >= 1) {
        this.stepAccum -= 1;
        this._playStep();
      }
    }
  }

  _playStep() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const base = 680 + Math.random() * 260;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.022);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.018, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  playChirp(pitchOffset = 0) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const note = PENTATONIC[Math.floor(Math.random() * 5) + 4] * (1 + pitchOffset * 0.08);
    this._bell(note, 0.09, 0.48, now);
    this._bell(note * 1.25, 0.055, 0.65, now + 0.065);
  }

  playCollect(kind = 'crumb') {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (kind === 'treasure') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this._bell(f, 0.095, 1.05, now + i * 0.075));
    } else if (kind === 'honey') {
      this._bell(440, 0.085, 0.72, now);
      this._bell(659.25, 0.065, 0.8, now + 0.06);
    } else {
      const f = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];
      this._bell(f, 0.08, 0.52, now);
    }
  }

  playNestDeposit() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    [392.0, 523.25, 659.25, 987.77].forEach((f, i) => this._bell(f, 0.085, 1.15, now + i * 0.08));
  }

  playVisionToggle(on) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (on) {
      this._bell(329.63, 0.055, 0.9, now);
      this._bell(493.88, 0.055, 1.0, now + 0.05);
      this._bell(739.99, 0.04, 1.2, now + 0.11);
    } else {
      this._bell(493.88, 0.04, 0.5, now);
      this._bell(329.63, 0.04, 0.55, now + 0.05);
    }
  }

  playGlyph() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const f = PENTATONIC[3 + Math.floor(Math.random() * 5)];
    this._bell(f, 0.07, 0.75, now);
  }

  playThreatRumble() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.6);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.72);
  }

  _bell(freq, vol, dur, startTime) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    const harm = this.ctx.createOscillator();
    harm.type = 'triangle';
    harm.frequency.setValueAtTime(freq * 2.0, startTime);
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.16, startTime);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0005, startTime);
    g.gain.linearRampToValueAtTime(vol, startTime + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(g);
    harm.connect(hg);
    hg.connect(g);
    g.connect(this.master);
    osc.start(startTime);
    harm.start(startTime);
    osc.stop(startTime + dur + 0.04);
    harm.stop(startTime + dur + 0.04);
  }
}
