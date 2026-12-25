// Small maths shared by the type engine.
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, k) => a + (b - a) * k;
/** Where x sits between a and b, clamped to 0…1. */
export const range = (x, a, b) => clamp((x - a) / (b - a));
export const smooth = (x) => x * x * (3 - 2 * x);
export const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const outCubic = (x) => 1 - Math.pow(1 - x, 3);
export const outExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
export const inCubic = (x) => x * x * x;
export const outBack = (x, s = 1.5) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
/** Ease that starts and ends at rest between a and b. */
export const step = (x, a, b) => smooth(range(x, a, b));

/** A repeatable random number in 0…1 for any pair of integers. */
export const hash = (a, b = 0) => {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** A value that is pulled to its target by a spring. */
export class Spring {
  constructor(x = 0, freq = 2.2, damping = 0.7) { this.x = x; this.v = 0; this.to = x; this.w = freq * Math.PI * 2; this.z = damping; }

  step(dt, to = this.to) {
    this.to = to;
    const n = Math.max(1, Math.ceil(dt * this.w * 2)), d = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (this.w * this.w * (to - this.x) - 2 * this.z * this.w * this.v) * d;
      this.x += this.v * d;
    }
    return this.x;
  }

  set(x) { this.x = this.to = x; this.v = 0; return this; }
  get still() { return Math.abs(this.v) < 0.02 && Math.abs(this.to - this.x) < 0.02; }
}

// ---------------------------------------------------------------- colour, packed for the vertex buffer
/** '#rrggbb' (and an alpha) as one little-endian integer. */
export const rgb = (hex, a = 1) => {
  const n = parseInt(hex.slice(1), 16);
  return pack(n >> 16, (n >> 8) & 255, n & 255, a * 255);
};
export const pack = (r, g, b, a = 255) => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
/** One packed colour on its way to another. */
export const blend = (p, q, k) => {
  if (k <= 0) return p;
  if (k >= 1) return q;
  const m = (s) => { const a = (p >>> s) & 255; return Math.round(a + (((q >>> s) & 255) - a) * k); };
  return pack(m(0), m(8), m(16), m(24));
};
export const alpha = (p, a) => ((p & 0xffffff) | (Math.round(clamp(a) * 255) << 24)) >>> 0;
export const css = (p) => { const a = p >>> 24; return `rgb(${p & 255} ${(p >>> 8) & 255} ${(p >>> 16) & 255}${a < 255 ? ` / ${(a / 255).toFixed(3)}` : ''})`; };
