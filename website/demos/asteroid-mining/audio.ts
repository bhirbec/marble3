/* The miner's sounds, made with Web Audio as they play: no files, nothing to license. The context
   is created by `start()`, which must run inside a click or a key press (browsers keep audio off
   until the page is interacted with), and everything before that is silent. */

export class Sounds {
  muted = false;
  private ctx?: AudioContext;
  private out?: GainNode;
  private noise?: AudioBuffer;
  private hum?: { gain: GainNode; stop(): void };

  /** Creates or resumes the audio. Call it from the click that starts the game. */
  start() {
    if (!this.ctx) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      this.ctx = new Context();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.55;
      const limit = this.ctx.createDynamicsCompressor();
      this.out.connect(limit).connect(this.ctx.destination);
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Silences everything while the game is held or the tab is hidden; `resume` brings it back. */
  suspend() {
    this.beam(false);
    if (this.ctx?.state === 'running') void this.ctx.suspend();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(muted ? 0 : 0.55, this.ctx.currentTime, 0.03);
  }

  /** The lance's hum, held while it fires: a low saw through a sweeping filter over a hiss. */
  beam(on: boolean) {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    if (on && !this.hum) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(0.32, ctx.currentTime, 0.04);
      const saw = ctx.createOscillator();
      saw.type = 'sawtooth';
      saw.frequency.value = 62;
      const wobble = ctx.createOscillator();
      wobble.frequency.value = 7;
      const depth = ctx.createGain();
      depth.gain.value = 6;
      wobble.connect(depth).connect(saw.frequency);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      filter.Q.value = 6;
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.noise!;
      hiss.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 3200;
      band.Q.value = 0.8;
      const hissGain = ctx.createGain();
      hissGain.gain.value = 0.18;
      saw.connect(filter).connect(gain);
      hiss.connect(band).connect(hissGain).connect(gain);
      gain.connect(out);
      for (const s of [saw, wobble, hiss]) s.start();
      this.hum = {
        gain,
        stop: () => {
          gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
          for (const s of [saw, wobble, hiss]) s.stop(ctx.currentTime + 0.3);
        },
      };
    } else if (!on && this.hum) {
      this.hum.stop();
      this.hum = undefined;
    }
  }

  /** Rock breaking off: a thump under a burst of grit. `size` 0 to 1. */
  crack(size: number) {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const t = ctx.currentTime;
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(120 + 30 * Math.random(), t);
    thump.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.5 * (0.5 + size), t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    thump.connect(tg).connect(out);
    thump.start(t);
    thump.stop(t + 0.3);
    this.grit(t, 0.22, 900 + 900 * Math.random(), 0.35 * (0.5 + size));
  }

  /** A crystal coming free: two bright partials ringing out. Gold rings a fifth higher. */
  reveal(gold: boolean) {
    const { ctx } = this;
    if (!ctx) return;
    const t = ctx.currentTime;
    const base = gold ? 1318.5 : 987.8;
    this.bell(t, base, 0.12, 0.9);
    this.bell(t + 0.04, base * 1.5, 0.07, 0.7);
  }

  /** A crystal taken into the robot: a quick rising arpeggio. */
  collect(gold: boolean) {
    const { ctx } = this;
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = gold ? [783.99, 987.77, 1318.5, 1567.98] : [659.25, 880, 1174.66];
    notes.forEach((f, i) => this.bell(t + i * 0.055, f, 0.11, 0.35));
  }

  /** A heavy footfall, felt more than heard. */
  step() {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.22);
    this.grit(t, 0.08, 500, 0.05);
  }

  private grit(t: number, length: number, frequency: number, level: number) {
    const { ctx, out, noise } = this;
    if (!ctx || !out || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.7 + 0.6 * Math.random();
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = frequency;
    band.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(band).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + length + 0.02);
  }

  private bell(t: number, frequency: number, level: number, length: number) {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = frequency;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + length + 0.05);
  }

  dispose() {
    this.beam(false);
    void this.ctx?.close();
    this.ctx = undefined;
  }
}
