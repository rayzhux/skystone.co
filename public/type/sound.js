// What the lines sound like. Every rule on the page is a string, so its sound is worked out the same way: a short burst
// of noise goes round a loop that keeps a little less of its top each time (Karplus and Strong, 1983). Nothing is
// recorded and nothing is loaded. It is off until someone turns it on.
const NOTES = [73.42, 110, 146.83, 164.81, 220, 246.94, 293.66, 329.63]; // D A d e a b d' e'

export class Sound {
  constructor() {
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.out = ctx.createGain();
    this.out.gain.value = 0.5;
    const limit = ctx.createDynamicsCompressor();
    this.out.connect(limit).connect(ctx.destination);
    // a small room, so that notes do not stop dead
    const wet = ctx.createGain(), room = ctx.createConvolver();
    wet.gain.value = 0.22;
    room.buffer = this.space(1.6);
    this.out.connect(room).connect(wet).connect(limit);
    this.strings = [];
    this.last = 0;
  }

  get on() { return this.ctx.state === 'running'; }
  start() { return this.ctx.resume(); }
  stop() { return this.ctx.suspend(); }

  space(seconds) {
    const { ctx } = this, n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
    }
    return b;
  }

  string(i) {
    if (this.strings[i]) return this.strings[i];
    const { ctx } = this, rate = ctx.sampleRate, f = NOTES[i], n = Math.floor(rate * 2.8), b = ctx.createBuffer(1, n, rate), d = b.getChannelData(0);
    const p = rate / f - 0.5, len = Math.floor(p), frac = p - len, keep = Math.pow(0.001, 1 / (f * 2.4));
    let low = 0;
    for (let j = 0; j < len; j++) { low += ((Math.random() * 2 - 1) - low) * 0.42; d[j] = low; }
    for (let j = len + 1; j < n; j++) {
      const a = d[j - len], q = d[j - len - 1];
      d[j] = keep * ((1 - frac) * a + frac * q) * 0.5 + keep * ((1 - frac) * q + frac * (d[j - len - 2] || 0)) * 0.5;
    }
    let top = 0;
    for (let j = 0; j < n; j++) top = Math.max(top, Math.abs(d[j]));
    for (let j = 0; j < n; j++) d[j] = (d[j] / top) * Math.min(1, j / 60) * Math.min(1, (n - j) / 4000);
    return (this.strings[i] = b);
  }

  /** i: which string; strength: how far it was pulled, -1…1; at: where across the window, 0…1. */
  pluck(i, strength = 0.6, at = 0.5) {
    const { ctx } = this, now = ctx.currentTime, k = Math.min(1, Math.abs(strength));
    if (!this.on || k < 0.03 || now - this.last < 0.035) return;
    this.last = now;
    const s = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
    s.buffer = this.string(((i % NOTES.length) + NOTES.length) % NOTES.length);
    tone.type = 'lowpass';
    tone.frequency.value = 500 + 5200 * k;
    g.gain.value = 0.12 + 0.6 * k;
    pan.pan.value = Math.max(-0.7, Math.min(0.7, at * 1.4 - 0.7));
    s.connect(tone).connect(g).connect(pan).connect(this.out);
    s.start();
  }

  /** The dot coming down. */
  land(strength = 1) {
    const { ctx } = this, now = ctx.currentTime;
    if (!this.on) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(118, now);
    o.frequency.exponentialRampToValueAtTime(43, now + 0.16);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.75 * strength, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    o.connect(g).connect(this.out);
    o.start(now);
    o.stop(now + 0.45);
  }
}
