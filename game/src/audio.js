// Synthesised sound for Chili Coast Kart Club: no audio files, everything is
// WebAudio oscillators and filtered noise, started on the first input.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.musicTimer = 0;
    this.musicStep = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Engine: a sawtooth through a lowpass, pitch follows speed.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  setEngine(speedFrac, drifting, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedFrac * 165 + (drifting ? 18 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(500 + speedFrac * 1400, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.045 + speedFrac * 0.05 : 0, t, 0.1);
  }

  tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol = 0.12, freq = 1200, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq;
    const gain = this.ctx.createGain(); gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  countBeep(final) { this.tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12); }
  pickup() { this.tone(660, 0.1, 'sine', 0.14); this.tone(990, 0.16, 'sine', 0.14, null, 0.07); }
  boost() { this.noise(0.5, 0.16, 900); this.tone(220, 0.45, 'sawtooth', 0.07, 660); }
  spin() { this.tone(700, 0.7, 'triangle', 0.16, 140); }
  bump() { this.noise(0.12, 0.14, 300); this.tone(90, 0.14, 'sine', 0.18, 55); }
  shieldPop() { this.tone(520, 0.2, 'sine', 0.15, 1040); }
  lap() { this.tone(784, 0.14, 'square', 0.1); this.tone(1046, 0.24, 'square', 0.1, null, 0.12); }
  fanfare() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
      this.tone(f, 0.32, 'square', 0.11, null, i * 0.16));
  }

  // A cheerful two-bar loop: bass line plus a sparse marimba-ish arp.
  updateMusic(dt, racing) {
    if (!this.ctx || !racing) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.21;
    const bass = [131, 131, 196, 131, 147, 147, 220, 147, 165, 165, 247, 165, 147, 147, 196, 123];
    const arp = [523, 0, 659, 0, 784, 0, 659, 0, 587, 0, 740, 0, 880, 0, 740, 659];
    const step = this.musicStep++ % 16;
    this.tone(bass[step], 0.2, 'triangle', 0.09);
    if (arp[step]) this.tone(arp[step], 0.18, 'sine', 0.045);
  }
}
