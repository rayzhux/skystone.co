// The dot: the point under the first question mark, and the full stop at the end. There is only one, and it travels the
// whole page. It either follows a place (spring), is put there exactly (on a path), or falls and rolls on a line.
import { clamp, Spring } from './math.js';

export class Dot {
  constructor() {
    this.x = this.y = -200;
    this.vx = this.vy = 0;
    this.r = 0;
    this.size = new Spring(20, 2.4, 0.6);
    this.squash = new Spring(0, 4.2, 0.28);
    this.on = null; // the line it is resting on
    this.drag = null;
    this.lag = false; // riding behind a finger
    this.onland = null;
  }

  /** Spring towards a place. */
  follow(x, y, dt, freq = 2.6, damping = 0.72) {
    this.on = null;
    const w = freq * Math.PI * 2, n = Math.max(1, Math.ceil(dt * w * 1.5)), d = dt / n;
    for (let i = 0; i < n; i++) {
      this.vx += (w * w * (x - this.x) - 2 * damping * w * this.vx) * d;
      this.vy += (w * w * (y - this.y) - 2 * damping * w * this.vy) * d;
      this.x += this.vx * d;
      this.y += this.vy * d;
    }
  }

  /** Exactly here; the speed is still tracked, so it can stretch and leave with momentum. */
  at(x, y, dt) {
    this.on = null;
    if (dt > 0) {
      this.vx += ((x - this.x) / dt - this.vx) * 0.5;
      this.vy += ((y - this.y) / dt - this.vy) * 0.5;
    }
    this.x = x;
    this.y = y;
  }

  /** Throws it so that it comes down on (x, y) after `time` seconds. */
  leap(x, y, g, time) {
    this.vx = (x - this.x) / time;
    this.vy = (y - this.y) / time - (g * time) / 2;
    this.on = null;
  }

  /** In the air: nothing acts on it but gravity. */
  fall(g, dt) {
    this.x += this.vx * dt;
    this.y += (this.vy + (g * dt) / 2) * dt;
    this.vy += g * dt;
  }

  /**
   * Falls onto an elastic line, sinks in, is thrown back up, and rolls to where the line is lowest.
   * home: where it drifts back to, how hard (pull) and how soon it settles there (drag); g: gravity in px/s²; stiff: the
   * line's push on the dot, per unit of mass; ceil: it is never thrown higher than this.
   */
  ride(line, dt, { g, home, min, max, pull = 0.9, drag = 0.9, stiff = 210, ceil = -1e9 }) {
    const n = Math.max(1, Math.ceil(dt / 0.004)), d = dt / n;
    const loss = 5.2;
    for (let i = 0; i < n; i++) {
      const rest = line.y, depth = this.y + this.r - rest;
      const under = this.on ? depth : this.y + this.r - line.at(this.x);
      if (!this.on && under > 0 && this.vy > 0) {
        this.on = line;
        this.squash.v += clamp(this.vy / 260, 0, 7);
        this.onland?.(this.vy, line);
      }
      this.vy += g * d;
      if (this.on) {
        this.vy += (-stiff * depth - loss * this.vy) * d;
        if (depth < 0 && this.vy < -60) this.on = null;
        this.vx += g * 0.75 * line.slope(this.x, 90) * d;
        this.vx += (home - this.x) * pull * d;
        this.vx *= Math.exp(-drag * d);
      }
      if (this.vy < 0) this.vy = Math.max(this.vy, -Math.sqrt(2 * g * Math.max(0, this.y - this.r - ceil)));
      this.x += this.vx * d;
      this.y += this.vy * d;
      if (this.x < min) { this.x = min; this.vx = Math.abs(this.vx) * 0.6; }
      if (this.x > max) { this.x = max; this.vx = -Math.abs(this.vx) * 0.6; }
    }
    if (this.on) line.hold(this.x, Math.max(-2, this.y + this.r - line.y));
  }

  step(dt) {
    this.squash.step(dt, 0);
    this.r = Math.max(0, this.size.step(dt));
  }

  draw(stage, color) {
    const speed = Math.hypot(this.vx, this.vy), k = clamp(speed / 9000, 0, 0.24);
    const q = clamp(this.squash.x, -0.22, 0.34);
    if (k > 0.03 && Math.abs(q) < k) stage.disc(this.x, this.y, this.r * (1 + k), this.r * (1 - k * 0.8), color, Math.atan2(this.vy, this.vx));
    else stage.disc(this.x, this.y + this.r * q * 0.7, this.r * (1 + q * 0.8), this.r * (1 - q), color);
  }
}
