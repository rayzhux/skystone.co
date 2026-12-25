// Five disciplines as five strata, from sky to stone. First they lie on top of each other as an index; then each opens in
// turn to fill the window, and its two words act out what the discipline does.
import { Word } from '../word.js';
import { Line } from '../line.js';
import { pluck } from '../pointer.js';
import { draw as drawGlyph, stems, trace } from '../glyphs.js';
import { clamp, lerp, step, range, smooth, outCubic, outBack, Spring, alpha, blend, hash } from '../math.js';

const RISE = 0.75, HOLD = 0.35, EACH = 0.95; // screens of scroll: the index arrives, stays, then one discipline at a time
export const LENGTH = RISE + HOLD + EACH * 5 + 0.15;

export function services(k) {
  const { stage, pointer, dot, INK, $$ } = k;
  const head = [new Word('FIVE DISCIPLINES●'), new Word('ONE STANDARD●')];
  const copy = $$('.svc .slide');
  const steep = new Spring(2.7, 1.4, 0.7), ball = { x: 0 }, knocks = [];
  let tones = null;
  const bands = [
    { a: 'INVESTMENT', b: 'ADVISORY', field: INK.sky, ink: INK.stone, dot: INK.sun },
    { a: 'MANAGEMENT', b: 'CONSULTING', field: INK.sea, ink: INK.paper, dot: INK.sun },
    { a: 'PROGRAMME', b: 'MANAGEMENT', field: INK.sun, ink: INK.stone, dot: INK.paper },
    { a: 'IMPLEMENTATION', b: '& OVERSIGHT', field: INK.sand, ink: INK.stone, dot: INK.sun },
    { a: 'STRATEGIC', b: 'INSIGHTS', field: INK.stone, ink: INK.sand, dot: INK.sun },
  ].map((b, i) => ({ ...b, i, A: new Word(b.a), B: new Word(b.b), h: new Spring(0, 2.3, 0.66), open: 0 }));
  const top = new Spring(0, 2.3, 0.66); // height of the white field with the heading
  const lines = [0, 1, 2, 3, 4, 5].map(() => new Line({ period: 0.4, damping: 3 })); // lines[i] is the top of band i

  /** Heights of the heading and the five bands at a moment of the scroll. */
  function plan(t, out) {
    const { H, N, portrait } = k;
    const up = smooth(range(t, 0, RISE)), sliver = portrait ? 9 : 13;
    const headH = N + (H - N) * (portrait ? 0.24 : 0.27), one = (H - headH) / 5;
    const f = range(t, RISE + HOLD, RISE + HOLD + 0.42); // the index gives way to the first band
    const at = clamp((t - RISE - HOLD) / EACH, 0, 4.999), i = Math.floor(at), turn = i < 4 ? smooth(range(at - i, 0.56, 1)) : 0;
    const full = (n, j) => (j < n ? 0 : j === n ? H - sliver * (4 - n) : sliver);
    out.head = lerp(headH, 0, smooth(f));
    for (let j = 0; j < 5; j++) {
      const now = lerp(full(i, j), full(Math.min(4, i + 1), j), turn);
      out[j] = lerp(one, now, smooth(f));
    }
    // arriving from below
    out.base = lerp(H, 0, up);
    out.i = i; out.turn = turn; out.f = smooth(f); out.at = at; out.one = one; out.sliver = sliver;
    return out;
  }
  const P = {};

  const place = (w, x0, x1, gap) => w.layout(x0, x1, gap);

  const acts = [grow, order, relay, build, signal];

  return {
    rest: (RISE + 0.1) / LENGTH,

    size() { tones = null; },
    enter(dir) { if (dir > 0) { bands.forEach((b) => b.h.set(0)); top.set(k.H); } },

    frame(p, dt) {
      const { W, H, N, M, G, R, now, time, portrait } = k, t = p * LENGTH;
      plan(t, P);
      stage.rect(0, 0, W, k.VH, INK.paper);

      // ---- strata
      const set = (s, v) => (k.snap ? s.set(v) : s.step(dt, v));
      set(top, P.base + P.head);
      bands.forEach((b, i) => set(b.h, P[i]));
      let y = top.x;
      const arriving = t < RISE;
      bands.forEach((b, i) => { b.y = y; y += Math.max(0, b.h.x); b.y1 = y; });
      // springs may leave a sliver of daylight at the bottom: the last band always reaches the ground
      if (!arriving) bands[4].y1 = Math.max(bands[4].y1, H + 2);
      bands.forEach((b, i) => {
        const L = lines[i];
        L.place(b.y, W);
        if (k.snap) L.flat();
        L.push = clamp(-k.jolt * 0.28, -6500, 6500);
        if (b.y > N + 8 && b.y < H - 4) {
          const room = Math.min(H * 0.07, Math.max(16, b.h.x * 0.45));
          const s = pluck(L, pointer, { max: room, now });
          if (s) k.sound?.pluck(i, s / room, pointer.x / W);
        }
        L.step(dt);
      });
      lines[5].place(H + 40, W);

      const cur = bands[P.turn > 0.5 ? Math.min(4, P.i + 1) : P.i];
      const lead = P.f < 0.5 ? null : cur;
      bands.forEach((b, i) => {
        if (b.y > H + 2) return;
        const L = lines[i].at, low = i < 4 ? lines[i + 1].at : () => k.VH + 2;
        const first = b.y < 1;
        stage.field(first ? () => -2 : L, low, 0, W, b.field, 64);
      });

      // ---- the heading, on white
      const hh = Math.min(top.x, lines[0].y) - N;
      if (hh > 10) {
        const mid = N + (hh - M) * 0.5, hy = R / 2;
        const grown = Math.min(1, range(t, 0.05, RISE * 0.9) + (k.snap ? 1 : 0));
        const lo = (x) => lines[0].at(x) - M;
        for (const [j, w] of head.entries()) {
          if (pointer.active && pointer.y < top.x && pointer.y > N) w.lean(pointer.x, 0.7, W * 0.08); else w.rest();
          w.step(dt); w.layout(M, W - M, G * 0.8);
          const a = j ? () => mid + hy : () => N, c = j ? lo : () => mid - hy;
          w.draw(stage, a, c, 0.96 * outCubic(grown), INK.stone, { hair: 2 });
        }
      }

      if (hh > 10 && t > RISE * 0.6) { const f = head[0].dot, s = outBack(range(t, RISE * 0.6, RISE * 0.7)); stage.disc(f.x, f.y, f.r * s, f.r * s, INK.stone); }

      // ---- the words of every band
      bands.forEach((b, i) => {
        const h = b.y1 - b.y;
        if (h < 24 || b.y > H) { b.open = 0; return; }
        const full = H - P.sliver * (4 - i), e = clamp((h - P.one) / (full - P.one)); // how far open it is
        b.open = arriving ? 0 : e;
        const e1 = step(b.open, 0.08, 0.55), e2 = step(b.open, 0.42, 0.98);
        // progress through this band's own time
        const q = clamp((P.at - i + 0.12) / 0.72) * (P.f >= 1 || i ? 1 : P.f);
        const zone = (portrait ? 0.3 : 0.27) * H * e2; // room for the text
        const L = lines[i], Lb = i < 4 ? lines[i + 1] : null;
        const inset = lerp(Math.min(h * 0.1, 12), M, e2);
        const t0 = Math.max(b.y + inset, Math.min(N, b.y + N) * (b.y < N ? 1 : 0)), hug = b.y > N ? 1 : 0;
        const ct = (x) => t0 + (hug ? L.off(x) : 0);
        const cb = (x) => (Lb ? Lb.at(x) : H) - inset - zone;
        const wa = b.A.total, wb = b.B.total, word = lerp(G * 3.2, 0, e2), room = W - 2 * M;
        const cut = M + (room - word) * (wa / (wa + wb));
        const xa0 = M, xa1 = lerp(cut, W - M, e2), xb0 = lerp(cut + word, M, e2), xb1 = W - M;
        const gap = R / 2;
        const S = { b, i, q, e: b.open, e1, e2, ct, cb, gap, dt, xa0, xa1, xb0, xb1, mid: null, optA: { hair: 2, gap: G }, optB: { hair: 2, gap: G }, weight: 1, skip: false, bulge: null, after: null };
        S.mid = (x) => ct(x) + (cb(x) - ct(x)) * 0.5;
        S.over = pointer.active && pointer.y > b.y && pointer.y < b.y1;
        b.A.rest(); b.B.rest();
        if (S.over && b.open < 0.4) {
          b.A.lean(pointer.x, 0.9, W * 0.05); b.B.lean(pointer.x, 0.9, W * 0.05);
        }
        if (b.open > 0.02) acts[i](S);
        if (i === 4 && t > LENGTH - 0.34) {
          // the last words are pressed into a single line, which the next scene picks up
          const x = step(t, LENGTH - 0.34, LENGTH - 0.02), m = S.mid, ct0 = ct, cb0 = cb;
          S.ct = (v) => lerp(ct0(v), m(v) - gap, x); S.cb = (v) => lerp(cb0(v), m(v) + gap, x);
          S.after = () => stage.rule(m, M, W - M, clamp(W * 0.002, 2, 3), alpha(b.ink, range(x, 0.5, 0.9)));
          k.marks.thread = m(W / 2);
        }
        b.A.step(dt); b.B.step(dt);
        place(b.A, xa0, xa1, G * lerp(0.7, 1, e2)); place(b.B, xb0, xb1, G * lerp(0.7, 1, e2));
        if (!S.skip) {
          const lowA = (x) => lerp(S.cb(x), S.mid(x) - S.gap - (S.bulge ? S.bulge(x) : 0), e1);
          const topB = (x) => lerp(S.ct(x), S.mid(x) + S.gap + (S.bulge ? S.bulge(x) : 0), e1);
          b.A.draw(stage, S.ct, lowA, S.weight, b.ink, S.optA);
          b.B.draw(stage, topB, S.cb, S.weight, b.ink, S.optB);
        }
        S.after?.();
        const text = step(b.open, 0.8, 1) * (i === 4 ? 1 - step(t, LENGTH - 0.24, LENGTH - 0.06) : 1);
        k.show(copy[i], text, 0, (1 - outCubic(text)) * 46);
      });

      // ---- the dot: at the end of the heading, then with whichever band is open
      const d = P.f < 0.35 ? headDot(t) : lead?.dotAt;
      if (d) {
        dot.size.to = d.r;
        if (k.snap) { dot.x = d.x; dot.y = d.y; dot.size.set(d.r); }
        if (d.rigid && lead.near) dot.at(d.x, d.y, dt); else { dot.follow(d.x, d.y, dt, d.f || 3.4, 0.74); }
        if (lead) lead.near = lead.near || Math.hypot(dot.x - d.x, dot.y - d.y) < d.r * 0.6;
      }
      bands.forEach((b) => { if (b !== lead) b.near = false; });
      k.dotInk = blend(k.dotInk || INK.sun, lead ? lead.dot : INK.sun, 1 - Math.exp(-dt * 12));

      // the navigation sits on whatever has reached the top
      const under = bands.find((b) => b.y <= N * 0.5 && b.y1 > N * 0.5);
      k.ink(under ? under.ink : INK.stone, under ? under.field : INK.paper);
      k.stop = under === bands[2] ? INK.paper : INK.sun;
    },
  };

  function headDot(t) {
    const w = t < RISE * 0.6 ? head[0] : head[1];
    return w.dot.r > 2 ? { x: w.dot.x, y: w.dot.y, r: w.dot.r } : null;
  }

  // ---------------------------------------------------------------- what each discipline does

  /** Investment Advisory: the line between the words compounds, and the letters take the shape of the return. */
  function grow(S) {
    const { q, e2, ct, cb, b, dt } = S, { W, H, M, time } = k;
    const g = e2 * smooth(range(q, 0.04, 0.66));
    // the hand sets the pace of growth
    const s = steep.step(dt, S.over && b.open > 0.8 ? lerp(0.8, 5.2, clamp(pointer.x / W)) : 2.7 + 0.4 * Math.sin(time * 0.7)), end = Math.exp(s) - 1;
    const f = (x) => lerp(0.5, 0.9 - 0.79 * ((Math.exp(s * clamp((x - M) / (W - 2 * M))) - 1) / end), g);
    S.mid = (x) => ct(x) + (cb(x) - ct(x)) * f(x);
    S.gap = lerp(k.R / 2, clamp(H * 0.011, 6, 12), g);
    const r = clamp(H * 0.034, 13, 32), u = smooth(range(q, 0.06, 0.8)), x = lerp(M + r, W - M - r, u);
    S.after = () => stage.rule(S.mid, M, Math.max(M, x), clamp(H * 0.0075, 4, 8) * e2, INK.sun);
    b.dotAt = { x, y: S.mid(x), r, rigid: true };
  }

  /** Management Consulting: letters in disarray fall into line as the dot goes by. Knock them, and they tidy themselves. */
  function order(S) {
    const { q, e2, ct, cb, b, dt } = S, { W, H, M } = k;
    const front = lerp(-0.12, 1.3, range(q, 0.04, 0.74)) * W, r = clamp(H * 0.034, 13, 32);
    const loose = (row) => (i, ch, E) => {
      const j = row * 20 + i, cx = E.x + E.w / 2, n = knocks[j] || (knocks[j] = { x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0 });
      const cy = (E.top(cx) + E.bottom(cx)) / 2;
      if (S.over && b.open > 0.8) {
        const d = Math.exp(-((pointer.x - cx - n.x) ** 2 + (pointer.y - cy - n.y) ** 2) / (H * 0.17) ** 2);
        n.vx += pointer.vx * d * dt * 7; n.vy += pointer.vy * d * dt * 7;
        n.va += (pointer.vx * (cy - pointer.y) - pointer.vy * (cx - pointer.x)) * d * dt * 0.00016;
      }
      for (const [x, v] of [['x', 'vx'], ['y', 'vy'], ['a', 'va']]) {
        n[v] += (-150 * n[x] - 13 * n[v]) * dt;
        n[x] += n[v] * dt;
      }
      const m = (1 - outBack(range(front - cx, 0, W * 0.2), 1.6)) * e2;
      const busy = Math.abs(n.x) + Math.abs(n.y) + Math.abs(n.a) * 200;
      if (Math.abs(m) < 0.002 && busy < 0.3) { E.warp = null; return; }
      const a = (hash(j, 1) - 0.5) * 3.4 * m + clamp(n.a, -1.2, 1.2), z = 1 - m * (0.34 + 0.34 * hash(j, 4));
      const dx = (hash(j, 2) - 0.5) * W * 0.16 * m + n.x, dy = (hash(j, 3) - 0.5) * H * 0.26 * m + n.y;
      const cs = Math.cos(a) * z, sn = Math.sin(a) * z;
      E.s *= 1 - m * 0.75 * hash(j, 5); E.t *= 1 - m * 0.75 * hash(j, 5);
      E.warp = (x, y, o) => { const px = x - cx, py = y - cy; o.x = cx + dx + px * cs - py * sn; o.y = cy + dy + px * sn + py * cs; };
    };
    S.optA.each = loose(0);
    S.optB.each = loose(1);
    const x = clamp(front, M + r, W - M - r);
    S.bulge = (v) => (r + 2) * Math.exp(-(((v - x) / (r * 1.5)) ** 2)) * e2;
    b.dotAt = { x, y: S.mid(x), r, f: 5 };
  }

  /** Programme Management: one ball is passed along between the two words, and every letter makes room and hands it on. */
  function relay(S) {
    const { e2, b, dt } = S, { W, H } = k, r = clamp(H * 0.05, 18, 46);
    const lap = W + r * 6;
    if (S.over && b.open > 0.8) ball.x += (pointer.x - ball.x) * (1 - Math.exp(-dt * 7));
    else { ball.x += W * 0.36 * dt; if (ball.x > W + r * 3) ball.x -= lap; }
    S.bulge = (v) => (r + 3 - S.gap) * Math.exp(-(((v - ball.x) / (r * 1.45)) ** 2)) * e2;
    b.A.lean(ball.x, 1.1 * e2, W * 0.075);
    b.B.lean(ball.x, 1.1 * e2, W * 0.085);
    b.dotAt = { x: ball.x, y: S.mid(ball.x), r, rigid: true };
    if (b.near && Math.abs(dot.x - ball.x) > W * 0.5) { dot.x = ball.x; dot.vx = 0; }
  }

  /** Implementation & Oversight: the letters arrive as parts, and lock together as they are inspected. */
  function build(S) {
    const { q, e2, ct, cb, b } = S, { W, H, M } = k;
    const front = lerp(-0.05, 1.34, range(q, 0.02, 0.76)) * W, r = clamp(H * 0.03, 12, 28);
    const kit = (word, row) => (i, j, n, out) => {
      const cx = word.x[i] + word.wd[i] / 2, m = (1 - outBack(range(front - cx - j * W * 0.012, 0, W * 0.2), 1.3)) * e2;
      if (Math.abs(m) < 0.001) return;
      const h = row * 400 + i * 9 + j;
      out.dx = (hash(h, 11) - 0.5) * W * 0.15 * m;
      // up into the other row or down, but never over the navigation or the text
      out.dy = lerp(row ? -0.36 : -0.05, row ? 0.05 : 0.36, hash(h, 12)) * H * m;
      out.turn = (Math.round(hash(h, 13) * 4 - 2) * Math.PI * 0.25 + (hash(h, 14) - 0.5) * 0.5) * m;
      out.k = 1 - 0.32 * m;
    };
    S.optA.part = kit(b.A, 0);
    S.optB.part = kit(b.B, 1);
    const x = front - W * 0.02, on = e2 * step(x, 0, W * 0.05) * (1 - step(x, W, W * 1.04));
    S.after = () => { if (on > 0) stage.rect(x - 1.5, ct(x) - M * 0.5, x + 1.5, cb(x) + M * 0.5, alpha(INK.sun, on)); };
    b.dotAt = { x: clamp(x, M + r, W - M - r), y: S.mid(x), r, f: 5 };
  }

  /** Strategic Insights: a page of small type is all noise, until the words that matter grow heavy in it. */
  function signal(S) {
    const { q, e2, ct, cb, b } = S, { W, H, M, time } = k;
    const big = smooth(range(q, 0.6, 0.92)), r = clamp(H * 0.034, 13, 32);
    S.weight = lerp(1, big, e2);
    S.skip = S.weight < 0.03;
    // the dot reads the page; where it looks, the pattern shows
    const hand = S.over && b.open > 0.8;
    const lx = hand ? pointer.x : W * (0.5 + 0.36 * Math.sin(time * 0.9)), ly = hand ? pointer.y : lerp(ct(W / 2), cb(W / 2), 0.5 + 0.3 * Math.sin(time * 1.37 + 1));
    b.dotAt = { x: lerp(lx, W * 0.5, big), y: lerp(ly, S.mid(W * 0.5), big), r, f: 1.6 };
    if (e2 < 0.02 || big > 0.995) return;
    const y0 = ct(0), y1 = cb(0), full = e2 > 0.98;
    if (!tones || (full && (Math.abs(tones.y0 - y0) > 2 || Math.abs(tones.y1 - y1) > 2))) tones = halftone(b, y0, y1);
    const { cols, rows, cw, ch, mask } = tones, all = range(q, 0.12, 0.62), reach = W * 0.13;
    const v = e2 * (1 - big), text = 'STRATEGICINSIGHTS';
    for (let j = 0; j < rows; j++) {
      const cy = y0 + (j + 0.5) * ch;
      for (let i = 0; i < cols; i++) {
        const n = j * cols + i, cx = M + (i + 0.5) * cw;
        const near = Math.exp(-((cx - dot.x) ** 2 + (cy - dot.y) ** 2) / (reach * reach));
        const see = clamp(near * 1.25 + smooth(clamp(all * 1.7 - hash(n, 3) * 0.7)));
        const static_ = 0.5 + 0.5 * Math.sin(time * (0.8 + hash(n, 1) * 2.6) + hash(n, 2) * 6.28);
        const w = lerp(static_ * static_ * 0.72, mask[n], see), c = blend(b.field, b.ink, clamp(lerp(0.16, 0.07, see) + w * 0.95) * v);
        stage.tiny(text[(i + j * 5) % 17], M + i * cw + cw * 0.12, y0 + j * ch + ch * 0.1, cw * 0.76, ch * 0.8, w, c);
      }
    }
  }

  /** How much of the big words covers each small letter. */
  function halftone(b, y0, y1) {
    const { W, M, G, R, portrait } = k;
    const cols = portrait ? 30 : 88, cw = (W - 2 * M) / cols, rows = Math.max(6, Math.round((y1 - y0) / (cw * (portrait ? 1.35 : 1.5)))), ch = (y1 - y0) / rows;
    const z = 3, c = document.createElement('canvas');
    c.width = cols * z; c.height = rows * z;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.scale(c.width / (W - 2 * M), c.height / (y1 - y0));
    const pen = stage.pen, half = (y1 - y0 - R) / 2;
    [b.A, b.B].forEach((w, row) => {
      const f = w.f.slice();
      w.f.fill(1);
      w.layout(0, W - 2 * M, G);
      const [s, t] = stems(1, w.unit, half, 2);
      w.chars.forEach((q, i) => {
        if (q === ' ') return;
        pen.reset();
        drawGlyph(pen, q, w.wd[i], half, Math.min(s, w.wd[i] * 0.42), t);
        g.beginPath();
        trace(pen, g, w.x[i], row * (half + R));
        g.fill('nonzero');
      });
      w.f.set(f);
    });
    const px = g.getImageData(0, 0, c.width, c.height).data, mask = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      let sum = 0;
      for (let v = 0; v < z; v++) for (let u = 0; u < z; u++) sum += px[((j * z + v) * c.width + i * z + u) * 4 + 3];
      mask[j * cols + i] = sum / (z * z * 255);
    }
    return { cols, rows, cw, ch, mask, y0, y1 };
  }
}
