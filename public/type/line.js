// An elastic line. Every rule on the stage is one of these: a string under tension that can be plucked, pulled or landed
// on. The words above and below are poured up to it, so when it moves, they do.
import { clamp } from './math.js';

const N = 96;

export class Line {
  constructor({ period = 0.5, damping = 2.7 } = {}) {
    this.u = new Float32Array(N + 1); // displacement
    this.v = new Float32Array(N + 1); // velocity
    this.y = 0;
    this.w = 1;
    this.period = period; // seconds for the slowest wave to swing once
    this.damping = damping;
    this.held = []; // {x, d} points that something is holding in place
    this.push = 0; // an even push along the line, px/s², from scrolling
    this.at = (x) => {
      const f = clamp((x / this.w) * N, 0, N - 0.0001), i = f | 0;
      return this.y + this.u[i] + (this.u[i + 1] - this.u[i]) * (f - i);
    };
  }

  place(y, w) { this.y = y; this.w = w; return this; }

  /** Displacement at x, without the line's own position. */
  off(x) { return this.at(x) - this.y; }

  slope(x, d = this.w * 0.05) { return (this.at(x + d) - this.at(x - d)) / (2 * d); }

  /** A knock: velocity (px/s) added around x. */
  hit(x, v, r = 0.05) {
    const c = (x / this.w) * N, k = r * N;
    for (let i = 1; i < N; i++) this.v[i] += v * Math.exp(-((i - c) ** 2) / (k * k));
  }

  hold(x, d) { this.held.push({ x, d }); }

  step(dt) {
    const { u, v } = this;
    const c = (2 * N) / this.period;
    const n = Math.max(1, Math.ceil((dt * c) / 0.7)), d = dt / n, cc = c * c * d, nu = Math.min(70, 0.2 / d) * d, b = this.damping * d;
    for (let k = 0; k < n; k++) {
      let pu = u[0], pv = v[0];
      for (let i = 1; i < N; i++) {
        const cu = u[i], cv = v[i];
        v[i] = cv + cc * (pu - 2 * cu + u[i + 1]) + nu * (pv - 2 * cv + v[i + 1]) - b * cv + this.push * d * Math.sin((i / N) * Math.PI);
        pu = cu;
        pv = cv;
      }
      for (let i = 1; i < N; i++) u[i] += v[i] * d;
      for (const h of this.held) {
        const g = clamp((h.x / this.w) * N, 1, N - 1), j = Math.round(g);
        for (let i = Math.max(1, j - 1); i <= Math.min(N - 1, j + 1); i++) { u[i] = h.d; v[i] = 0; }
      }
    }
    this.held.length = 0;
  }

  flat() { this.u.fill(0); this.v.fill(0); this.held.length = 0; return this; }

  /** How much the line is moving, for deciding when the stage can rest. */
  get energy() {
    let e = 0;
    for (let i = 0; i <= N; i += 4) e += Math.abs(this.v[i]) * 0.02 + Math.abs(this.u[i]);
    return e;
  }
}
