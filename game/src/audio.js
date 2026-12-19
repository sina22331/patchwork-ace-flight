// Patchwork Ace — procedural WebAudio: radial engine hum, wind rush, spray
// hiss and little chimes. No audio files; everything is oscillators + noise,
// and nothing starts until the pilot's first click or keypress.

export class AceAudio {
  constructor() {
    this.ctx = null; this.muted = false;
    this.engine = null; this.wind = null; this.spray = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 420;
    const eg = ctx.createGain(); eg.gain.value = 0.0;
    const o1 = ctx.createOscillator(); o1.type = "sawtooth"; o1.frequency.value = 62;
    const o2 = ctx.createOscillator(); o2.type = "square"; o2.frequency.value = 31;
    o1.connect(lp); o2.connect(lp); lp.connect(eg); eg.connect(this.master);
    o1.start(); o2.start();
    this.engine = { o1, o2, gain: eg, lp };

    // Shared noise buffer for wind + spray.
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const mkNoise = (type, freq) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master); src.start();
      return { gain: g, filter: f };
    };
    this.wind = mkNoise("bandpass", 700);
    this.spray = mkNoise("highpass", 3200);
  }

  update(throttle, speed, spraying, flying) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const e = this.engine;
    e.o1.frequency.setTargetAtTime(52 + throttle * 58, t, 0.08);
    e.o2.frequency.setTargetAtTime(26 + throttle * 29, t, 0.08);
    e.lp.frequency.setTargetAtTime(300 + throttle * 520, t, 0.1);
    e.gain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.05 : 0, t, 0.1);
    this.wind.gain.gain.setTargetAtTime(flying ? Math.min(0.09, speed * 0.0011) : 0, t, 0.15);
    this.spray.gain.gain.setTargetAtTime(spraying ? 0.045 : 0, t, 0.06);
  }

  tone(freq, dur, type = "sine", vol = 0.12, when = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  chime() { this.tone(880, 0.22); this.tone(1318, 0.3, "sine", 0.09, 0.07); }
  thud() { this.tone(64, 0.4, "triangle", 0.3); this.tone(42, 0.55, "sine", 0.32, 0.03); }
  jingle(good) {
    const notes = good ? [523, 659, 784, 1046] : [392, 330, 262];
    notes.forEach((n, i) => this.tone(n, 0.34, "triangle", 0.13, i * 0.13));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
