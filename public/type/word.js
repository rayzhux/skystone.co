// A word that fills the space it is given. Its letters share the width between them: each has a natural width, times a
// swell that springs up when something comes close.
import { widthOf, stems } from './glyphs.js';

const ST = [0, 0];
// glyphs that are little more than a stem may fill their cell with it; the rest need room for a counter
export const STEMMY = { I: 0.94, 1: 0.62, '!': 0.9, '.': 0.94, ',': 0.94, ':': 0.94, '\'': 0.9, '’': 0.9, '¡': 0.9, '-': 1, '/': 0.6, '(': 0.6, ')': 0.6 };

export class Word {
  constructor(text) {
    this.set(text);
  }

  set(text) {
    this.text = text;
    this.chars = [...text];
    const n = this.chars.length;
    this.nat = this.chars.map((c) => (c === '●' ? 0.52 : widthOf(c)));
    this.total = this.nat.reduce((a, b) => a + b, 0);
    this.f = new Float32Array(n).fill(1); // swell
    this.fv = new Float32Array(n);
    this.to = new Float32Array(n).fill(1);
    this.x = new Float32Array(n); // cell left, after layout
    this.wd = new Float32Array(n); // cell width
    this.dot = { x: 0, y: 0, r: 0, w: 0 }; // where the full stop belongs, if the word ends in one
    return this;
  }

  /** Letters near x swell by up to `a`, over a distance r; the rest give way. */
  lean(x, a, r) {
    const { to, chars } = this;
    for (let i = 0; i < chars.length; i++) {
      const d = (this.x[i] + this.wd[i] / 2 - x) / r;
      to[i] = 1 + a * Math.exp(-d * d);
    }
  }

  rest() { this.to.fill(1); }

  step(dt, freq = 2.1, damping = 0.62) {
    const w = freq * Math.PI * 2, n = Math.max(1, Math.ceil(dt * w * 1.5)), d = dt / n;
    let moving = 0;
    for (let i = 0; i < this.f.length; i++) {
      for (let k = 0; k < n; k++) {
        this.fv[i] += (w * w * (this.to[i] - this.f[i]) - 2 * damping * w * this.fv[i]) * d;
        this.f[i] += this.fv[i] * d;
      }
      if (this.f[i] < 0.05) this.f[i] = 0.05;
      moving += Math.abs(this.fv[i]);
    }
    return moving;
  }

  /** Shares x0…x1 between the letters. */
  layout(x0, x1, gap) {
    const n = this.chars.length;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.nat[i] * this.f[i];
    const room = Math.max(1, x1 - x0 - gap * (n - 1)), k = room / sum;
    let x = x0;
    for (let i = 0; i < n; i++) {
      const w = this.nat[i] * this.f[i] * k;
      this.x[i] = x;
      this.wd[i] = w;
      x += w + gap;
    }
    this.unit = room / this.total;
    return this;
  }

  /**
   * Draws the word between two curves. weight 0…1; solid 0…1 closes every letter up until the word is a slab.
   */
  draw(stage, top, bottom, weight, color, { hair = 2.5, solid = 0, round = 1, near = null, warp = null, part = null, each = null, gap = 0 } = {}) {
    const mid = this.x[0] + (this.x[this.x.length - 1] - this.x[0]) / 2;
    const h = bottom(mid) - top(mid);
    if (h < 0.75) return this;
    stems(weight, this.unit, h, hair, ST);
    const s0 = ST[0], t0 = ST[1];
    const fx = near || warp || part || solid ? { grow: 0, near, warp, part: null } : null;
    for (let i = 0; i < this.chars.length; i++) {
      const ch = this.chars[i], x = this.x[i], w = this.wd[i];
      if (ch === ' ') continue;
      const lh = bottom(x + w / 2) - top(x + w / 2);
      if (ch === '●') {
        const r = Math.max(2, Math.min(w * 0.5, lh * 0.42, Math.max(s0 * 0.62, this.unit * 0.2)));
        this.dot.x = x + w / 2; this.dot.r = r; this.dot.y = bottom(x + w / 2) - r; this.dot.w = w;
        continue;
      }
      // a letter that has swelled carries a little more weight, and one that is squeezed gives some up
      const k = Math.min(1.5, Math.pow(Math.max(0.05, w / (this.nat[i] * this.unit)), 0.55));
      let s = Math.min(s0 * k, w * (STEMMY[ch] || 0.44)), t = Math.min(t0, lh * 0.26), r = round;
      if (solid > 0) {
        s += (w * (STEMMY[ch] ? 0.94 : 0.5) - s) * solid;
        t += (lh * 0.345 - t) * solid;
        r *= 1 - solid;
        fx.grow = solid * solid * (w * 0.3 + gap);
      }
      if (part) fx.part = (j, m, out) => part(i, j, m, out, w, lh);
      if (each) {
        E.x = x; E.w = w; E.s = s; E.t = t; E.c = color; E.top = top; E.bottom = bottom; E.warp = warp;
        each(i, ch, E);
        const f = fx || (E.warp ? { grow: 0 } : null);
        if (f) f.warp = E.warp;
        stage.letter(ch, E.x, E.w, E.top, E.bottom, E.s, E.t, r, E.c, f);
      } else {
        stage.letter(ch, x, w, top, bottom, s, t, r, color, fx);
      }
    }
    return this;
  }
}
const E = {};
