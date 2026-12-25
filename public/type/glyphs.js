// Skystone Elastic: the display typeface, drawn in code.
//
// A normal font stretches its letters by distorting them. These letters are built from strokes instead, so a glyph can
// be poured into a box of any width and height, at any weight from a hairline to a solid block, and its stems, corners
// and joints stay true. Everything set large on the site (stage, page transitions, inline words, the font file used
// before scripts run) comes from this one description.
//
// A glyph is a list of strips. A strip is a ribbon with two edges, stored as pairs of points: lx ly rx ry. That makes
// it trivially a triangle strip for WebGL, a polygon for canvas or SVG, and a contour for a font.

const SUPER = 0.86; // corner exponent: 1 is a circle, lower is squarer

const MAX_K = 30;
const SIN = [], COS = [];
for (let k = 2; k <= MAX_K; k++) {
  SIN[k] = new Float32Array(k + 1);
  COS[k] = new Float32Array(k + 1);
  for (let i = 0; i <= k; i++) {
    const a = (i / k) * Math.PI * 0.5;
    SIN[k][i] = Math.pow(Math.sin(a), SUPER);
    COS[k][i] = Math.pow(Math.max(0, Math.cos(a)), SUPER);
  }
}

/** Collects strips. `step` is the longest straight run, in px, before it is subdivided (so words can bend). */
export class Pen {
  constructor(step = 34) {
    this.v = new Float32Array(1 << 14);
    this.starts = new Int32Array(1 << 10);
    this.step = step;
    this.smooth = 1.7; // corner points per square root of px
    this.reset();
  }

  reset() {
    this.n = 0;
    this.strips = 0;
    this.starts[0] = 0;
    return this;
  }

  open(lx, ly, rx, ry) {
    if (this.n + 4096 > this.v.length) {
      const v = new Float32Array(this.v.length * 2);
      v.set(this.v);
      this.v = v;
    }
    this.strips++;
    this.push(lx, ly, rx, ry);
  }

  push(lx, ly, rx, ry) {
    const v = this.v;
    let n = this.n;
    v[n++] = lx; v[n++] = ly; v[n++] = rx; v[n++] = ry;
    this.n = n;
    this.starts[this.strips] = n;
  }

  /** Straight run from the last pair to this one. */
  line(lx, ly, rx, ry) {
    const v = this.v, n = this.n;
    const ax = v[n - 4], ay = v[n - 3], bx = v[n - 2], by = v[n - 1];
    const d = Math.max(Math.abs(lx - ax) + Math.abs(ly - ay), Math.abs(rx - bx) + Math.abs(ry - by));
    if (d < 0.01) return;
    const m = Math.min(40, Math.max(1, Math.ceil(d / this.step)));
    for (let i = 1; i <= m; i++) {
      const k = i / m;
      this.push(ax + (lx - ax) * k, ay + (ly - ay) * k, bx + (rx - bx) * k, by + (ry - by) * k);
    }
  }

  /** A corner: each edge turns from direction a to direction b around its own point, with its own radii. */
  arc(lx, ly, la, lb, rx, ry, ra, rb, ax, ay, bx, by) {
    const big = Math.max(la, lb, ra, rb);
    const k = big < 0.5 ? 2 : Math.min(MAX_K, Math.max(4, Math.ceil(Math.sqrt(big) * this.smooth)));
    const S = SIN[k], C = COS[k];
    for (let i = 0; i <= k; i++) {
      const p = 1 - S[i], q = 1 - C[i];
      this.push(
        lx - ax * la * p + bx * lb * q, ly - ay * la * p + by * lb * q,
        rx - ax * ra * p + bx * rb * q, ry - ay * ra * p + by * rb * q,
      );
    }
  }

  bar(x0, y0, x1, y1) {
    if (x1 - x0 >= y1 - y0) { this.open(x0, y0, x0, y1); this.line(x1, y0, x1, y1); }
    else { this.open(x0, y0, x1, y0); this.line(x0, y1, x1, y1); }
  }

  /** A straight stroke with level ends: from [a0, a1] at height ya to [b0, b1] at height yb. */
  diag(a0, a1, ya, b0, b1, yb) {
    this.open(a0, ya, a1, ya);
    this.line(b0, yb, b1, yb);
  }

  /** A filled round point. */
  dot(cx, cy, rx, ry = rx) {
    const k = 22;
    this.open(cx, cy - ry, cx, cy - ry);
    for (let i = 1; i <= k; i++) {
      const a = (i / k) * Math.PI;
      const x = Math.sin(a), y = -Math.cos(a);
      this.push(cx - x * rx, cy + y * ry, cx + x * rx, cy + y * ry);
    }
  }

  turn(p, i) {
    const ax = Math.sign(p[i * 2] - p[i * 2 - 2]), ay = ax ? 0 : Math.sign(p[i * 2 + 1] - p[i * 2 - 1]);
    const bx = Math.sign(p[i * 2 + 2] - p[i * 2]), by = bx ? 0 : Math.sign(p[i * 2 + 3] - p[i * 2 + 1]);
    return ax * by - ay * bx;
  }

  /**
   * A stroke that runs along level and upright lines and turns round corners.
   * p: centre line [x, y, x, y, …]; s: thickness of uprights; t: thickness of levels;
   * r: outer radius, one number or one per inner vertex (0 is a square corner).
   */
  orth(p, s, t, r) {
    const m = p.length / 2;
    const hx = s / 2, hy = t / 2;
    let dx = Math.sign(p[2] - p[0]), dy = dx ? 0 : Math.sign(p[3] - p[1]);
    let nx = dy * hx, ny = -dx * hy; // offset of the left edge
    this.open(p[0] + nx, p[1] + ny, p[0] - nx, p[1] - ny);
    for (let i = 1; i < m - 1; i++) {
      const x = p[i * 2], y = p[i * 2 + 1];
      const ex = Math.sign(p[i * 2 + 2] - x), ey = ex ? 0 : Math.sign(p[i * 2 + 3] - y);
      const mx = ey * hx, my = -ex * hy;
      const lx = x + nx + mx, ly = y + ny + my, rx = x - nx - mx, ry = y - ny - my;
      const R = typeof r === 'number' ? r : r[i - 1];
      if (R <= 0.01 || (dx === ex && dy === ey)) {
        this.line(lx, ly, rx, ry);
      } else {
        // room for this corner on the run before and the run after, shared with a neighbouring corner if there is one
        const t0 = dx ? s : t, t1 = ex ? s : t;
        const l0 = Math.abs(dx ? x - p[i * 2 - 2] : y - p[i * 2 - 1]);
        const l1 = Math.abs(ex ? p[i * 2 + 2] - x : p[i * 2 + 3] - y);
        const c0 = i > 1 && (typeof r === 'number' || r[i - 2] > 0.01), c1 = i < m - 2 && (typeof r === 'number' || r[i] > 0.01);
        let a0 = c0 ? (l0 + t0) / 2 : l0 + t0 / 2, a1 = c1 ? (l1 + t1) / 2 : l1 + t1 / 2;
        const turn = dx * ey - dy * ex; // > 0 turns clockwise on screen: the left edge is outside
        // an S-bend on a short run: this corner's outside is the next one's inside
        if (c0 && l0 < t0 && this.turn(p, i - 1) !== turn) a0 = Math.min(a0, l0);
        if (c1 && l1 < t1 && this.turn(p, i + 1) !== turn) a1 = Math.min(a1, l1);
        // corners reach a little further along the longer side, which keeps tall letters taut
        let ra = Math.min(R, a0), rb = Math.min(R, a1);
        const q = Math.min(ra, rb);
        ra = Math.min(a0, ra, q * 1.32); rb = Math.min(a1, rb, q * 1.32);
        const ia = Math.max(0, ra - (ex ? t : s)), ib = Math.max(0, rb - (dx ? t : s));
        const la = turn > 0 ? ra : ia, lb = turn > 0 ? rb : ib, qa = turn > 0 ? ia : ra, qb = turn > 0 ? ib : rb;
        this.line(lx - dx * la, ly - dy * la, rx - dx * qa, ry - dy * qa);
        this.arc(lx, ly, la, lb, rx, ry, qa, qb, dx, dy, ex, ey);
      }
      dx = ex; dy = ey; nx = mx; ny = my;
    }
    const ex = p[m * 2 - 2], ey = p[m * 2 - 1];
    this.line(ex + nx, ey + ny, ex - nx, ey - ny);
  }
}

/** Level width a slanted stroke needs, so that it looks as thick as an upright one. */
const slant = (run, rise, s, t) => {
  const l = Math.hypot(run, rise) || 1, c = Math.abs(rise) / l;
  return (s * c * c + t * (1 - c * c)) / Math.max(c, 0.35);
};

/** Where the point of a question or exclamation mark sits in its cell. */
export function point(ch, w, h, s) {
  if (ch === '!') { const r = Math.min(s * 0.56, h * 0.13); return { x: w / 2, y: h - r, r }; }
  const r = Math.min(Math.max(s * 0.56, 2), w * 0.24, h * 0.13);
  return { x: Math.min(w / 2, w - s * 1.42), y: h - r, r };
}

// Every glyph: (pen, w, h, s, t, r) with s the upright stem, t the level stem and r the outer radius.
const G = {
  A(p, w, h, s, t) {
    s *= 0.96;
    const c = w / 2;
    let d = Math.min(slant(c - s * 0.55, h, s, t), w * 0.47);
    const k = d * 0.08;
    p.diag(c - d / 2 - k, c + d / 2 - k, 0, 0, d, h);
    p.diag(c - d / 2 + k, c + d / 2 + k, 0, w - d, w, h);
    const y0 = Math.min(h * 0.86, Math.max(h * 0.62, h * 0.76 - t * 0.4)), y1 = Math.min(h * 0.93, y0 + t * 0.82);
    const left = (y) => c - k + (d / 2 - c + k) * (y / h);
    p.open(left(y0), y0, left(y1), y1);
    p.line(w - left(y0), y0, w - left(y1), y1);
  },
  B(p, w, h, s, t, r) {
    const m = h * 0.485, u = w * 0.965;
    p.bar(0, 0, s, h);
    p.orth([s * 0.5, t / 2, u - s / 2, t / 2, u - s / 2, m, s * 0.5, m], s, t, r);
    p.orth([s * 0.5, m, w - s / 2, m, w - s / 2, h - t / 2, s * 0.5, h - t / 2], s, t, r);
  },
  C(p, w, h, s, t, r) {
    const y = Math.max(h * 0.335, t * 1.12);
    p.orth([w - s / 2, y, w - s / 2, t / 2, s / 2, t / 2, s / 2, h - t / 2, w - s / 2, h - t / 2, w - s / 2, h - y], s, t, r);
  },
  D(p, w, h, s, t, r) {
    p.bar(0, 0, s, h);
    p.orth([s * 0.5, t / 2, w - s / 2, t / 2, w - s / 2, h - t / 2, s * 0.5, h - t / 2], s, t, r);
  },
  E(p, w, h, s, t) {
    const m = h * 0.487;
    p.bar(0, 0, s, h);
    p.bar(s * 0.5, 0, w, t);
    p.bar(s * 0.5, m - t / 2, w * 0.93, m + t / 2);
    p.bar(s * 0.5, h - t, w, h);
  },
  F(p, w, h, s, t) {
    const m = h * 0.515;
    p.bar(0, 0, s, h);
    p.bar(s * 0.5, 0, w, t);
    p.bar(s * 0.5, m - t / 2, w * 0.92, m + t / 2);
  },
  G(p, w, h, s, t, r) {
    const y = Math.max(h * 0.315, t * 1.1), m = Math.min(h * 0.53, h - t * 1.9);
    p.orth([w - s / 2, y, w - s / 2, t / 2, s / 2, t / 2, s / 2, h - t / 2, w - s / 2, h - t / 2, w - s / 2, m + t / 2, Math.max(s + (w - s) * 0.22, w * 0.5), m + t / 2], s, t, [r, r, r, r, 0]);
  },
  H(p, w, h, s, t) {
    const m = h * 0.49;
    p.bar(0, 0, s, h);
    p.bar(w - s, 0, w, h);
    p.bar(s * 0.5, m - t / 2, w - s * 0.5, m + t / 2);
  },
  I(p, w, h, s) { p.bar(w / 2 - s / 2, 0, w / 2 + s / 2, h); },
  J(p, w, h, s, t, r) {
    p.orth([w - s / 2, 0, w - s / 2, h - t / 2, s / 2, h - t / 2, s / 2, Math.min(h * 0.66, h - t * 1.12)], s, t, r);
  },
  K(p, w, h, s, t) {
    // the leg leaves the arm, and the arm leaves the stem
    const y = h * 0.6, x = s * 0.86;
    const d = Math.min(slant(w - s * 1.5, y, s, t) * 0.98, w * 0.56);
    p.bar(0, 0, s, h);
    p.diag(w - d - w * 0.012, w - w * 0.012, 0, x - d * 0.42, x + d * 0.58, y + (d * 0.0));
    const a = 0.46, ax = (w - d / 2) + ((x + d * 0.08) - (w - d / 2)) * a, ay = y * a;
    const e = Math.min(slant(w - d / 2 - ax, h - ay, s, t), w * 0.56);
    p.diag(ax - e / 2, ax + e / 2, ay, w - e, w, h);
  },
  L(p, w, h, s, t) {
    p.bar(0, 0, s, h);
    p.bar(s * 0.5, h - t, w, h);
  },
  M(p, w, h, s, t) {
    s = Math.min(s, w * 0.27);
    const c = w / 2, d = Math.min(slant(c - s, h, s, t) * 0.94, w * 0.3), y = h * 0.985;
    p.bar(0, 0, s, h);
    p.bar(w - s, 0, w, h);
    p.diag(0, d, 0, c - d / 2, c + d / 2, y);
    p.diag(w - d, w, 0, c - d / 2, c + d / 2, y);
  },
  N(p, w, h, s, t) {
    s = Math.min(s, w * 0.36);
    const d = Math.min(slant(w - s * 1.4, h, s, t), w * 0.46);
    p.bar(0, 0, s, h);
    p.bar(w - s, 0, w, h);
    p.diag(0, d, 0, w - d, w, h);
  },
  O(p, w, h, s, t, r) {
    p.orth([w / 2, t / 2, w - s / 2, t / 2, w - s / 2, h - t / 2, s / 2, h - t / 2, s / 2, t / 2, w / 2, t / 2], s, t, r);
  },
  P(p, w, h, s, t, r) {
    const m = Math.max(h * 0.56, t * 1.5);
    p.bar(0, 0, s, h);
    p.orth([s * 0.5, t / 2, w - s / 2, t / 2, w - s / 2, m, s * 0.5, m], s, t, r);
  },
  Q(p, w, h, s, t, r) {
    G.O(p, w, h, s, t, r);
    const d = Math.min(s * 0.95, w * 0.4);
    p.diag(w * 0.5 - d * 0.1, w * 0.5 + d * 0.9, h - Math.max(t * 1.75, h * 0.27), w - d * 0.86, w + d * 0.14, h + Math.min(t * 0.16, h * 0.03));
  },
  R(p, w, h, s, t, r) {
    const m = Math.max(h * 0.525, t * 1.5), u = w * 0.975;
    p.bar(0, 0, s, h);
    p.orth([s * 0.5, t / 2, u - s / 2, t / 2, u - s / 2, m, s * 0.5, m], s, t, r);
    const top = w * 0.47 - s * 0.1, d = Math.min(slant(w - top - s, h - m, s, t), w * 0.52);
    p.diag(top, top + d, m, w - d, w, h);
  },
  S(p, w, h, s, t, r) {
    const m = h * 0.495, y = Math.max(h * 0.31, t * 1.12);
    p.orth([w - s / 2, y, w - s / 2, t / 2, s / 2, t / 2, s / 2, m, w - s / 2, m, w - s / 2, h - t / 2, s / 2, h - t / 2, s / 2, h - y], s, t, r);
  },
  T(p, w, h, s, t) {
    p.bar(0, 0, w, t);
    p.bar(w / 2 - s / 2, t * 0.5, w / 2 + s / 2, h);
  },
  U(p, w, h, s, t, r) {
    p.orth([s / 2, 0, s / 2, h - t / 2, w - s / 2, h - t / 2, w - s / 2, 0], s, t, r);
  },
  V(p, w, h, s, t) {
    s *= 0.98;
    const c = w / 2, d = Math.min(slant(c - s * 0.55, h, s, t), w * 0.48), k = d * 0.06;
    p.diag(0, d, 0, c - d / 2 - k, c + d / 2 - k, h);
    p.diag(w - d, w, 0, c - d / 2 + k, c + d / 2 + k, h);
  },
  W(p, w, h, s, t) {
    s = Math.min(s * 0.92, w * 0.25);
    const q = w * 0.27, d = Math.min(slant(q - s * 0.5, h, s, t), w * 0.26), c = w / 2;
    p.diag(0, d, 0, q - d / 2, q + d / 2, h);
    p.diag(c - d / 2, c + d / 2, 0, q - d / 2, q + d / 2, h);
    p.diag(c - d / 2, c + d / 2, 0, w - q - d / 2, w - q + d / 2, h);
    p.diag(w - d, w, 0, w - q - d / 2, w - q + d / 2, h);
  },
  X(p, w, h, s, t) {
    const d = Math.min(slant(w - s * 1.1, h, s, t), w * 0.5), i = w * 0.01;
    p.diag(i, i + d, 0, w - d, w, h);
    p.diag(w - d - i, w - i, 0, 0, d, h);
  },
  Y(p, w, h, s, t) {
    const c = w / 2, y = Math.max(h * 0.56, Math.min(h * 0.62, t * 2)), d = Math.min(slant(c - s * 0.5, y, s, t), w * 0.49);
    const e = s + (d - s) * Math.max(0, 1 - s / (w * 0.2)); // hairline arms keep their full thickness into the joint
    p.diag(0, d, 0, c + s / 2 - e, c + s / 2, y);
    p.diag(w - d, w, 0, c - s / 2, c - s / 2 + e, y);
    p.bar(c - s / 2, y - 0.5, c + s / 2, h);
  },
  Z(p, w, h, s, t) {
    const d = Math.min(slant(w - s * 1.1, h - t, s, t), w * 0.56);
    p.bar(0, 0, w, t);
    p.bar(0, h - t, w, h);
    p.diag(w - d, w, t * 0.5, 0, d, h - t * 0.5);
  },
  0(p, w, h, s, t, r) { G.O(p, w, h, s, t, r); },
  1(p, w, h, s, t) {
    const x = w - s;
    p.bar(x, 0, w, h);
    p.open(x + s * 0.4, 0, x + s * 0.4, t * 1.16);
    p.line(0, h * 0.15, 0, h * 0.15 + t * 0.98);
  },
  2(p, w, h, s, t, r) {
    const y = Math.max(h * 0.32, t * 1.12), m = Math.max(h * 0.39, t * 1.4);
    p.orth([s / 2, y, s / 2, t / 2, w - s / 2, t / 2, w - s / 2, m], s, t, r);
    const d = Math.min(slant(w - s * 1.2, h - m - t * 0.6, s, t), w * 0.6);
    p.diag(w - s, w, m - 0.5, 0, d, h - t * 0.6);
    p.bar(0, h - t, w, h);
  },
  3(p, w, h, s, t, r) {
    const m = h * 0.485, y = Math.max(h * 0.29, t * 1.1), x = w * 0.36, u = w * 0.97;
    p.orth([s / 2, y, s / 2, t / 2, u - s / 2, t / 2, u - s / 2, m, x, m], s, t, r);
    p.orth([x, m, w - s / 2, m, w - s / 2, h - t / 2, s / 2, h - t / 2, s / 2, h - y], s, t, r);
  },
  4(p, w, h, s, t) {
    const x = w * 0.9 - s, y = Math.min(h * 0.68, h - t * 1.7), d = Math.min(slant(x, y, s, t) * 0.92, w * 0.5);
    p.bar(x, 0, x + s, h);
    p.bar(0, y, w, y + t);
    p.diag(x + s * 0.5 - d * 0.55, x + s * 0.5, 0, 0, d * 0.9, y + t * 0.3);
  },
  5(p, w, h, s, t, r) {
    const m = Math.max(h * 0.41, t * 1.6), y = Math.max(h * 0.3, t * 1.12);
    p.orth([w * 0.95, t / 2, s / 2, t / 2, s / 2, m, w - s / 2, m, w - s / 2, h - t / 2, s / 2, h - t / 2, s / 2, h - y], s, t, [0, 0, r, r, r]);
  },
  6(p, w, h, s, t, r) {
    const m = Math.max(h * 0.42, t * 1.6), y = Math.max(h * 0.29, t * 1.08);
    p.orth([w - s / 2, y, w - s / 2, t / 2, s / 2, t / 2, s / 2, h - t / 2, w - s / 2, h - t / 2, w - s / 2, m, s / 2, m], s, t, [r, r, r, r, r]);
  },
  7(p, w, h, s, t) {
    const x = w * 0.17, d = Math.min(slant(w - x - s, h - t, s, t), w * 0.52);
    p.bar(0, 0, w, t);
    p.diag(w - d, w, t * 0.5, x, x + d, h);
  },
  8(p, w, h, s, t, r) {
    const m = h * 0.485, i = w * 0.02;
    p.orth([w / 2, t / 2, w - i - s / 2, t / 2, w - i - s / 2, m, i + s / 2, m, i + s / 2, t / 2, w / 2, t / 2], s, t, r);
    p.orth([w / 2, m, w - s / 2, m, w - s / 2, h - t / 2, s / 2, h - t / 2, s / 2, m, w / 2, m], s, t, r);
  },
  9(p, w, h, s, t, r) {
    const m = Math.min(h * 0.58, h - t * 1.6), y = Math.max(h * 0.29, t * 1.08);
    p.orth([s / 2, h - y, s / 2, h - t / 2, w - s / 2, h - t / 2, w - s / 2, t / 2, s / 2, t / 2, s / 2, m, w - s / 2, m], s, t, [r, r, r, r, r]);
  },
  '&'(p, w, h, s, t, r) {
    s = Math.min(s, w * 0.33);
    const m = h * 0.47, x = w * 0.86 - s / 2, y = Math.max(h * 0.28, t * 1.08), i = w * 0.05, u = w * 0.8;
    p.orth([u - s / 2, y, u - s / 2, t / 2, i + s / 2, t / 2, i + s / 2, m, w * 0.4, m], s, t, r);
    p.orth([w, m, s / 2, m, s / 2, h - t / 2, x, h - t / 2, x, m - Math.min(t * 0.5, h * 0.05) - t * 0.5], s, t, [r, r, r]);
  },
  '@'(p, w, h, s, t, r) {
    s = Math.min(s, w * 0.16); t = Math.min(t, h * 0.125);
    const i = Math.max(s * 1.9, w * 0.235), k = Math.max(t * 1.9, h * 0.25), x = w - i - s / 2, y = h - k - t / 2;
    p.orth([x, y, w - s / 2, y, w - s / 2, t / 2, s / 2, t / 2, s / 2, h - t / 2, w * 0.82, h - t / 2], s, t, r);
    p.orth([x, k + t / 2, i + s / 2, k + t / 2, i + s / 2, y, x, y], s, t, r * 0.6);
    p.bar(x - s / 2, k, x + s / 2, y + t / 2);
  },
  '?'(p, w, h, s, t, r) {
    G['¿'](p, w, h, s, t, r);
    const o = point('?', w, h, s);
    p.dot(o.x, o.y, o.r);
  },
  '!'(p, w, h, s) {
    G['¡'](p, w, h, s);
    const o = point('!', w, h, s);
    p.dot(o.x, o.y, o.r);
  },
  // the same two without their points, for when the dot itself takes that place
  '¿'(p, w, h, s, t, r) {
    const y = Math.max(h * 0.3, t * 1.1), m = Math.max(h * 0.44, t * 1.6), c = point('?', w, h, s).x;
    p.orth([s / 2, y, s / 2, t / 2, w - s / 2, t / 2, w - s / 2, m, c, m, c, h * 0.7], s, t, [r, r, r, r * 0.5]);
  },
  '¡'(p, w, h, s) {
    const c = w / 2, b = point('!', w, h, s).r;
    p.diag(c - s / 2, c + s / 2, 0, c - s * 0.36, c + s * 0.36, h - b * 2.9);
  },
  '.'(p, w, h, s) { const b = Math.min(Math.max(s * 0.56, 2), h * 0.16, w * 0.5); p.dot(w / 2, h - b, b); },
  ','(p, w, h, s) {
    // it stands on the line instead of hanging below it, because rows are set solid
    const b = Math.min(Math.max(s * 0.56, 2), h * 0.14, w * 0.5), c = w / 2, y = h - b * 2;
    p.dot(c, y, b);
    p.diag(c - b * 0.1, c + b, y, c - b * 0.9, c - b * 0.1, h);
  },
  ':'(p, w, h, s) { const b = Math.min(Math.max(s * 0.56, 2), h * 0.14, w * 0.5); p.dot(w / 2, h - b, b); p.dot(w / 2, h * 0.36, b); },
  ';'(p, w, h, s, t) { const b = Math.min(Math.max(s * 0.56, 2), h * 0.14, w * 0.5); G[','](p, w, h, s, t); p.dot(w / 2, h * 0.36, b); },
  '\''(p, w, h, s) { const c = w / 2, a = Math.min(s * 0.5, w * 0.5); p.diag(c - a, c + a, 0, c - a * 0.55, c + a * 0.55, h * 0.3); },
  '"'(p, w, h, s) { const a = Math.min(s * 0.42, w * 0.21); for (const c of [a, w - a]) p.diag(c - a, c + a, 0, c - a * 0.55, c + a * 0.55, h * 0.3); },
  '-'(p, w, h, s, t) { p.bar(0, h * 0.5 - t / 2, w, h * 0.5 + t / 2); },
  '+'(p, w, h, s, t) { const c = w / 2, q = Math.min(w, h * 0.62) / 2; p.bar(0, h * 0.5 - t / 2, w, h * 0.5 + t / 2); p.bar(c - s / 2, h * 0.5 - q, c + s / 2, h * 0.5 + q); },
  '='(p, w, h, s, t) { const q = Math.max(t * 0.85, h * 0.12); p.bar(0, h * 0.5 - q - t / 2, w, h * 0.5 - q + t / 2); p.bar(0, h * 0.5 + q - t / 2, w, h * 0.5 + q + t / 2); },
  '/'(p, w, h, s, t) { const d = Math.min(slant(w - s, h, s, t), w * 0.6); p.diag(w - d, w, 0, 0, d, h); },
  '('(p, w, h, s, t, r) { p.orth([w, t / 2, s / 2, t / 2, s / 2, h - t / 2, w, h - t / 2], s, t, r); },
  ')'(p, w, h, s, t, r) { p.orth([0, t / 2, w - s / 2, t / 2, w - s / 2, h - t / 2, 0, h - t / 2], s, t, r); },
  '%'(p, w, h, s, t, r) {
    s = Math.min(s, w * 0.17); t = Math.min(t, h * 0.13);
    const a = w * 0.44, b = h * 0.46;
    const loop = (x, y) => p.orth([x + a / 2, y + t / 2, x + a - s / 2, y + t / 2, x + a - s / 2, y + b - t / 2, x + s / 2, y + b - t / 2, x + s / 2, y + t / 2, x + a / 2, y + t / 2], s, t, r);
    loop(0, 0);
    loop(w - a, h - b);
    const d = Math.min(slant(w - s, h, s, t), w * 0.3);
    p.diag(w - d - w * 0.06, w - w * 0.06, 0, w * 0.06, w * 0.06 + d, h);
  },
  $(p, w, h, s, t, r) {
    const i = Math.min(h * 0.07, t * 0.6), c = w / 2, q = s * 0.36;
    p.bar(c - q, 0, c + q, i + t * 0.5);
    p.bar(c - q, h - i - t * 0.5, c + q, h);
    const n = p.n;
    G.S(p, w, h - i * 2, s, t, r);
    for (let j = n + 1; j < p.n; j += 2) p.v[j] += i;
  },
  '€'(p, w, h, s, t, r) {
    const x = w * 0.13, y = Math.max(h * 0.3, t * 1.1), u = Math.min(t * 0.62, h * 0.09);
    p.orth([w - s / 2, y, w - s / 2, t / 2, x + s / 2, t / 2, x + s / 2, h - t / 2, w - s / 2, h - t / 2, w - s / 2, h - y], s, t, r);
    p.bar(0, h * 0.5 - u * 1.5, w * 0.72, h * 0.5 - u * 0.5);
    p.bar(0, h * 0.5 + u * 0.5, w * 0.72, h * 0.5 + u * 1.5);
  },
  '#'(p, w, h, s, t) {
    s = Math.min(s, w * 0.2); t = Math.min(t, h * 0.14);
    p.diag(w * 0.36 - s / 2, w * 0.36 + s / 2, 0, w * 0.24 - s / 2, w * 0.24 + s / 2, h);
    p.diag(w * 0.76 - s / 2, w * 0.76 + s / 2, 0, w * 0.64 - s / 2, w * 0.64 + s / 2, h);
    p.bar(0, h * 0.33 - t / 2, w, h * 0.33 + t / 2);
    p.bar(0, h * 0.67 - t / 2, w, h * 0.67 + t / 2);
  },
  ' '() {},
};
G['’'] = G['‘'] = G['\''];
G['“'] = G['”'] = G['"'];
G['–'] = G['—'] = G['-'];
G['£'] = G.L;

/** How wide each glyph wants to be next to its neighbours, before the row is stretched to fit. */
const WIDTH = {
  I: 0.44, M: 1.34, W: 1.46, J: 0.86, L: 0.84, T: 0.94, F: 0.86, E: 0.9, 1: 0.62, '&': 1.12, '@': 1.6, '%': 1.36, '?': 0.96,
  '¿': 0.96, '¡': 0.46, '.': 0.44, ',': 0.44, ':': 0.44, ';': 0.44, '!': 0.46, '\'': 0.36, '’': 0.36, '‘': 0.36, '"': 0.62, '“': 0.62, '”': 0.62,
  '-': 0.6, '–': 0.8, '—': 1.2, '/': 0.72, '(': 0.62, ')': 0.62, ' ': 0.3, '#': 1.16, '+': 0.9, '=': 0.9,
};
export const widthOf = (ch) => WIDTH[ch] ?? 1;
export const has = (ch) => ch in G;

/** Text as the typeface can set it: capitals, no accents, typographic marks kept. */
export const setText = (str) => [...String(str).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()]
  .map((c) => (/\s/.test(c) ? ' ' : c)).filter((c) => has(c) && c !== '¿' && c !== '¡').join('');

/**
 * Stems for a box: weight 0 is a hairline (hair px), 1 is as heavy as the box can carry and stay readable.
 * Returns [s, t] in px.
 */
export function stems(weight, w, h, hair = 2, out = [0, 0]) {
  const max = Math.min(w * 0.395, h * 0.66);
  const s = hair + (Math.max(max, hair) - hair) * weight;
  const t = Math.min(s * (1 - 0.14 * weight), h * 0.245);
  out[0] = Math.min(s, w * 0.44);
  out[1] = Math.max(Math.min(hair, h * 0.2), t);
  return out;
}

/** Draws one character into the pen, in a w × h box with its top left at the origin. */
export function draw(pen, ch, w, h, s, t, round = 1) {
  const g = G[ch];
  if (!g || w < 0.5 || h < 0.5) return;
  g(pen, w, h, Math.min(s, w), Math.min(t, h), Math.min(w, h) * 0.5 * round);
}

/** Which way a strip winds, so that overlapping strips can share one path. */
function winding(v, a, b) {
  let area = 0;
  for (let j = a; j < b - 4; j += 4) {
    const x0 = v[j], y0 = v[j + 1], x1 = v[j + 4], y1 = v[j + 5];
    area += x0 * y1 - x1 * y0;
    const X0 = v[j + 2], Y0 = v[j + 3], X1 = v[j + 6], Y1 = v[j + 7];
    area -= X0 * Y1 - X1 * Y0;
  }
  area += v[b - 4] * v[b - 1] - v[b - 2] * v[b - 3];
  area += v[a + 2] * v[a + 1] - v[a] * v[a + 3];
  return area >= 0 ? 1 : -1;
}

/** Traces the pen's strips into anything with moveTo, lineTo and closePath, all wound the same way. */
export function trace(pen, to, ox = 0, oy = 0) {
  const { v, starts, strips } = pen;
  for (let i = 0; i < strips; i++) {
    const a = starts[i], b = starts[i + 1];
    if (b - a < 8) continue;
    const o = winding(v, a, b) > 0 ? 0 : 2, q = 2 - o;
    to.moveTo(v[a + o] + ox, v[a + o + 1] + oy);
    for (let j = a + 4; j < b; j += 4) to.lineTo(v[j + o] + ox, v[j + o + 1] + oy);
    for (let j = b - 4; j >= a; j -= 4) to.lineTo(v[j + q] + ox, v[j + q + 1] + oy);
    to.closePath();
  }
}

/** A path sink that writes SVG path data. */
export class PathData {
  constructor(digits = 1) { this.d = ''; this.k = digits; }
  moveTo(x, y) { this.d += `M${+x.toFixed(this.k)} ${+y.toFixed(this.k)}`; }
  lineTo(x, y) { this.d += `L${+x.toFixed(this.k)} ${+y.toFixed(this.k)}`; }
  closePath() { this.d += 'Z'; }
}
