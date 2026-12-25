// The shapes every scene is made of: fields, discs, curves and letters, all described as triangle strips. What becomes of
// a strip is up to the class that extends this one: Stage sends it to the graphics card, Sheet fills it on a 2D canvas.
//   start(x, y, colour)   begins a strip
//   vert(x, y, colour)    adds a point to it
import { Pen, draw as drawGlyph, stems } from './glyphs.js';
import { blend } from './math.js';

export class Shapes {
  constructor() {
    this.pen = new Pen();
    this.small = new Pen(1e9);
    this.small.smooth = 0.9;
  }

  rect(x0, y0, x1, y1, c, c2 = c) {
    this.start(x0, y0, c);
    this.vert(x1, y0, c);
    this.vert(x0, y1, c2);
    this.vert(x1, y1, c2);
  }

  disc(x, y, rx, ry, c, turn = 0) {
    if (rx < 0.2 || ry < 0.2) return;
    const k = Math.min(140, Math.max(14, Math.ceil(Math.sqrt(Math.max(rx, ry)) * 5)));
    const cs = Math.cos(turn), sn = Math.sin(turn);
    for (let i = 0; i <= k; i++) {
      const a = (i / k) * Math.PI;
      const u = Math.cos(a) * rx, v = Math.sin(a) * ry;
      const ax = x + u * cs - v * sn, ay = y + u * sn + v * cs;
      const bx = x + u * cs + v * sn, by = y + u * sn - v * cs;
      if (i) this.vert(ax, ay, c); else this.start(ax, ay, c);
      this.vert(bx, by, c);
    }
  }

  /**
   * A box with round corners; r may be as much as half its shorter side.
   *   cut   optional: top(x) and low(x), curves it is cut off by; c2, its colour at the height y1 if it has c at y0
   */
  pill(x0, y0, x1, y1, r, c, cut = null) {
    r = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
    const k = 22, e = 0.86;
    let first = true;
    const slice = (x, v) => {
      let a = y0 + v, b = y1 - v, ca = c, cb = c;
      if (cut) {
        if (cut.top) a = Math.min(b, Math.max(a, cut.top(x)));
        if (cut.low) b = Math.max(a, Math.min(b, cut.low(x)));
        if (cut.c2 !== undefined) {
          ca = blend(c, cut.c2, (a - cut.y0) / (cut.y1 - cut.y0));
          cb = blend(c, cut.c2, (b - cut.y0) / (cut.y1 - cut.y0));
        }
      }
      if (first) this.start(x, a, ca); else this.vert(x, a, ca);
      this.vert(x, b, cb);
      first = false;
    };
    for (let i = 0; i <= k; i++) {
      const a = (i / k) * Math.PI * 0.5;
      slice(x0 + r * (1 - Math.pow(Math.max(0, Math.cos(a)), e)), r * (1 - Math.pow(Math.sin(a), e)));
    }
    if (cut) for (let i = 1; i < 60; i++) slice(x0 + r + ((x1 - x0 - 2 * r) * i) / 60, 0);
    for (let i = 0; i <= k; i++) {
      const a = (i / k) * Math.PI * 0.5;
      slice(x1 - r * (1 - Math.pow(Math.sin(a), e)), r * (1 - Math.pow(Math.max(0, Math.cos(a)), e)));
    }
  }

  /** Everything between two curves (functions of x). */
  field(top, bottom, x0, x1, c, n = 48) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, a = top(x), b = Math.max(a, bottom(x));
      if (i) this.vert(x, a, c); else this.start(x, a, c);
      this.vert(x, b, c);
    }
  }

  /** A curve (function of x) drawn as a rule. */
  rule(y, x0, x1, thick, c, n = 96) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, v = y(x);
      if (i) this.vert(x, v - thick / 2, c); else this.start(x, v - thick / 2, c);
      this.vert(x, v + thick / 2, c);
    }
  }

  /** A free ribbon: points [x, y, half thickness, …] along a path. */
  ribbon(p, n, c) {
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, j = i * 3;
      let dx = p[b] - p[a], dy = p[b + 1] - p[a + 1];
      const l = Math.hypot(dx, dy) || 1;
      dx = (dx / l) * p[j + 2]; dy = (dy / l) * p[j + 2];
      if (i) this.vert(p[j] - dy, p[j + 1] + dx, c); else this.start(p[j] - dy, p[j + 1] + dx, c);
      this.vert(p[j] + dy, p[j + 1] - dx, c);
    }
  }

  /**
   * One letter, poured between two curves.
   *   ch, x, w     the character and its cell
   *   top, bottom  functions of x
   *   s, t, round  stems in px, and how round the corners are (0…1)
   *   c            packed colour
   *   fx           optional: grow (px added to each side of every stroke), near {x, y, r, a} (extra growth around a
   *                point), warp(x, y, out) (moves every vertex), part(i, strips, out) (moves whole strokes)
   */
  letter(ch, x, w, top, bottom, s, t, round, c, fx = null) {
    const mid = x + w / 2, h = bottom(mid) - top(mid);
    if (h < 0.75 || w < 0.75) return;
    const pen = this.pen.reset();
    drawGlyph(pen, ch, w, h, s, t, round);
    const { v, starts, strips } = pen;
    const grow = fx?.grow || 0, near = fx?.near, warp = fx?.warp, part = fx?.part;
    const out = OUT;
    for (let i = 0; i < strips; i++) {
      const a = starts[i], b = starts[i + 1];
      if (part) { PART.dx = PART.dy = PART.turn = 0; PART.k = 1; part(i, strips, PART); }
      let cx = 0, cy = 0, cs = 1, sn = 0;
      if (part && (PART.turn || PART.k !== 1)) {
        for (let j = a; j < b; j += 4) { cx += v[j] + v[j + 2]; cy += v[j + 1] + v[j + 3]; }
        const m = (b - a) / 2;
        cx /= m; cy /= m;
        cs = Math.cos(PART.turn) * PART.k; sn = Math.sin(PART.turn) * PART.k;
      }
      for (let j = a; j < b; j += 4) {
        let lx = v[j], ly = v[j + 1], rx = v[j + 2], ry = v[j + 3];
        if (part) {
          if (sn || cs !== 1) {
            let px = lx - cx, py = ly - cy;
            lx = cx + px * cs - py * sn; ly = cy + px * sn + py * cs;
            px = rx - cx; py = ry - cy;
            rx = cx + px * cs - py * sn; ry = cy + px * sn + py * cs;
          }
          lx += PART.dx; ly += PART.dy; rx += PART.dx; ry += PART.dy;
        }
        lx += x; rx += x;
        const tl = top(lx), tr = lx === rx ? tl : top(rx);
        ly = tl + (ly / h) * (bottom(lx) - tl);
        ry = tr + (ry / h) * (bottom(rx) - tr);
        if (grow || near) {
          let g = grow;
          if (near) {
            const ex = (lx + rx) / 2 - near.x, ey = (ly + ry) / 2 - near.y;
            g += near.a * Math.exp(-(ex * ex + ey * ey) / (near.r * near.r));
          }
          let dx = lx - rx, dy = ly - ry;
          const l = Math.hypot(dx, dy);
          if (l > 0.01) {
            if (g < 0) g = Math.max(g, -l * 0.42);
            dx = (dx / l) * g; dy = (dy / l) * g;
            lx += dx; ly += dy; rx -= dx; ry -= dy;
          }
          // the ends of a stroke grow too
          if (g > 0 && (j === a || j === b - 4) && b - a > 4) {
            const o = j === a ? a + 4 : b - 8;
            let ux = v[j] + v[j + 2] - v[o] - v[o + 2], uy = v[j + 1] + v[j + 3] - v[o + 1] - v[o + 3];
            const m = Math.hypot(ux, uy) || 1;
            ux = (ux / m) * g; uy = (uy / m) * g;
            lx += ux; ly += uy; rx += ux; ry += uy;
          }
        }
        if (warp) {
          warp(lx, ly, out); lx = out.x; ly = out.y;
          warp(rx, ry, out); rx = out.x; ry = out.y;
        }
        if (j === a) this.start(lx, ly, c); else this.vert(lx, ly, c);
        this.vert(rx, ry, c);
      }
    }
  }

  /** A small letter, for pages of them: no curves to follow, as few points as it can be drawn with. */
  tiny(ch, x, y, w, h, weight, c) {
    const pen = this.small.reset();
    stems(weight, w, h, Math.min(1, w * 0.08), ST);
    drawGlyph(pen, ch, w, h, ST[0], ST[1], 1);
    const { v, starts, strips } = pen;
    for (let i = 0; i < strips; i++) {
      const a = starts[i], b = starts[i + 1];
      this.start(v[a] + x, v[a + 1] + y, c);
      this.vert(v[a + 2] + x, v[a + 3] + y, c);
      for (let j = a + 4; j < b; j += 4) { this.vert(v[j] + x, v[j + 1] + y, c); this.vert(v[j + 2] + x, v[j + 3] + y, c); }
    }
  }
}

const ST = [0, 0];
const OUT = { x: 0, y: 0 };
const PART = { dx: 0, dy: 0, turn: 0, k: 1 };
