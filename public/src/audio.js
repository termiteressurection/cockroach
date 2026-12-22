// Raw 1985 Cathedral Foley Audio Engine — real synthesized stained-glass clinks,
// shattering panes, heavy stone resonance, lead creaks, and low organ nave drone.

export class GlassAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.setEnabled(this.enabled);
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.42 : 0.0001;
    this.master.connect(this.ctx.destination);
    this._startOrganDrone();
  }

  setEnabled(on) {
    this.enabled = on;
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(on ? 0.42 : 0.0001, this.ctx.currentTime, 0.08);
  }

  _startOrganDrone() {
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    const g = this.ctx.createGain();
    g.gain.value = 0.09;
    filter.connect(g);
    g.connect(this.master);

    [65.41, 98.0, 123.47].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = (i - 1) * 3;
      const og = this.ctx.createGain();
      og.gain.value = 0.35;
      osc.connect(og);
      og.connect(filter);
      osc.start();
    });
  }

  playClink(intensity = 0.6) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const base = 1650 + Math.random() * 1400;
    this._ping(base, 0.08 * intensity, 0.24, now);
    this._ping(base * 1.48, 0.045 * intensity, 0.19, now + 0.015);
  }

  playDash() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    this._noiseBurst(0.18, 2200, 0.14, now);
    this._ping(980, 0.06, 0.22, now);
    this._ping(1420, 0.05, 0.3, now + 0.03);
  }

  playJump() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    this._ping(420, 0.05, 0.16, now);
    this._ping(680, 0.04, 0.18, now + 0.025);
  }

  playShatter(big = false) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    // Initial explosive crack
    this._noiseBurst(big ? 0.55 : 0.28, big ? 1800 : 3200, big ? 0.34 : 0.24, now);
    // Cascade of clattering falling glass panes!
    const shards = big ? 22 : 12;
    for (let i = 0; i < shards; i++) {
      const delay = Math.random() * (big ? 0.72 : 0.45);
      const freq = 1400 + Math.random() * 3400;
      this._ping(freq, 0.045 + Math.random() * 0.045, 0.22 + Math.random() * 0.28, now + delay);
    }
    if (big) {
      // Deep gothic stone boom
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 1.2);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 1.4);
    }
  }

  _ping(freq, vol, dur, t) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  _noiseBurst(dur, cutoff, vol, t) {
    const size = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, size, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < size; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / size, 1.4);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(hp);
    hp.connect(g);
    g.connect(this.master);
    src.start(t);
  }
}
