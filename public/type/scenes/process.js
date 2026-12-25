// Four stages, over long horizons. The O of LONG stretches until it is longer than the window. Inside it the sun is
// coming up over a horizon, and the four stages are passed on the way along it.
import { Word } from '../word.js';
import { Line } from '../line.js';
import { pluck } from '../pointer.js';
import { palette } from '../daylight.js';
import { clamp, lerp, step, range, smooth, Spring, alpha, blend, rgb } from '../math.js';

const OPEN = 0.95, PULL = 0.6, PASS = 2.4, LEAVE = 0.44; // screens: the headline, the O stretching, the way through, out
export const LENGTH = OPEN + PULL + PASS + LEAVE;

const DAWN = rgb('#c4825e'); // the ground before the sun is on it

export function process(k) {
  const { stage, pointer, dot, INK, $$ } = k;
  const rows = ['FOUR STAGES,', 'OVER LONG', 'HORIZONS●'].map((t) => ({ word: new Word(t), h: new Spring(0, 2.2, 0.64) }));
  const lines = [0, 1].map(() => new Line({ period: 0.42, damping: 3 }));
  const horizon = new Line({ period: 0.5, damping: 2.4 });
  const O = 6; // the O of LONG
  const items = $$('.stages .slide');
  const marks = ['1', '2', '3', '4'].map((t) => ({ word: new Word(t), up: new Spring(0, 2.6, 0.42), text: new Spring(0, 1.8, 0.9), wide: 300 }));
  let landed = false;

  const gravity = () => 3000 * (k.H / 900);
  const sky = {}, land = {};

  return {
    rest: 0.7 / LENGTH,

    size() { marks.forEach((m, i) => { m.wide = items[i].offsetWidth; }); },
    enter(dir) { landed = false; if (dir > 0) rows.forEach((r) => r.h.set(0)); },

    frame(p, dt) {
      const { W, H, N, M, G, R, now, portrait, pad } = k, t = p * LENGTH;
      const grow = smooth(range(t, 0, OPEN * 0.55)), pull = smooth(range(t, OPEN, OPEN + PULL)), way = range(t, OPEN + PULL * 0.92, OPEN + PULL + PASS), out = step(t, LENGTH - LEAVE, LENGTH - 0.04);
      stage.rect(0, 0, W, k.VH, INK.stone);
      const ink = blend(INK.sand, INK.paper, grow);

      // ---- the three rows, opening out of the line the last scene left
      const area = H - N - M, from = k.marks.thread || H * 0.42;
      const wants = [lerp(1 / 3, 0, pull), lerp(1 / 3, 1, pull), lerp(1 / 3, 0, pull)];
      let total = 0;
      rows.forEach((r, i) => { const to = area * wants[i] * grow; if (k.snap) r.h.set(to); else r.h.step(dt, to); total += Math.max(0, r.h.x); });
      const y0 = lerp(from - total / 2, N, grow);
      const y1 = y0 + rows[0].h.x, y2 = y1 + rows[1].h.x;
      lines[0].place(y1, W); lines[1].place(y2, W);
      for (const [i, L] of lines.entries()) {
        if (k.snap) L.flat();
        L.push = clamp(-k.jolt * 0.28, -6500, 6500);
        if (pull < 0.1 && grow > 0.9) { const s = pluck(L, pointer, { max: H * 0.075, now }); if (s) k.sound?.pluck(i + 1, s / (H * 0.075), pointer.x / W); }
        L.step(dt);
      }
      const g = (R / 2) * grow, W3 = (x) => lerp(lines[1].at(x), y2, pull);
      const tops = [() => y0, (x) => lines[0].at(x) + g, (x) => W3(x) + g], lows = [(x) => lines[0].at(x) - g, (x) => W3(x) - g, () => y2 + rows[2].h.x];

      for (const [i, r] of rows.entries()) {
        const over = pointer.active && pull < 0.05 && pointer.y > tops[i](pointer.x) && pointer.y < lows[i](pointer.x);
        if (over) r.word.lean(pointer.x, 0.8, W * 0.1); else r.word.rest();
        r.word.step(dt);
        r.word.layout(M, W - M, G);
      }
      const weight = lerp(0.1, 0.96, grow);
      if (rows[0].h.x > 5) rows[0].word.draw(stage, tops[0], lows[0], weight, ink, { hair: 2 });
      if (rows[2].h.x > 5) rows[2].word.draw(stage, tops[2], lows[2], weight, ink, { hair: 2 });

      // ---- OVER LONG, and its O
      const w = rows[1].word, ox0 = w.x[O], ow = w.wd[O];
      const bar = clamp(Math.min(H * 0.075, W * 0.085), 22, 84), first = portrait ? 0.34 : 0.36, gap = portrait ? 1.0 : 0.62;
      const long = W * (first + gap * 3 + (portrait ? 0.9 : 0.64)) + bar * 2;
      const pan = lerp(-bar * 0.4 - (portrait ? 0 : W * 0.02), long - W + bar * (portrait ? 0.5 : 0.7), way * way * (1.5 - 0.5 * way));
      const nx0 = lerp(ox0, -pan, pull), nx1 = lerp(ox0 + ow, -pan + long, pull);
      const top = tops[1](W / 2), low = lows[1](W / 2);
      // leaving: the ring opens past the edges of the window, and only the landscape inside it is left
      const T = lerp(top, -bar * 1.5, out), B = lerp(low, k.VH + bar * 1.5, out), X0 = nx0 - out * W * 0.5, X1 = nx1 + out * W * 0.8;

      const inner0 = N + bar, inner1 = H - M - bar, ground = k.marks.ground || H * 0.7;
      const hy = Math.round(lerp(lerp(inner0, inner1, portrait ? 0.54 : 0.6), ground, out));
      horizon.place(hy, W);
      if (k.snap) horizon.flat();
      horizon.push = clamp(-k.jolt * 0.22, -5000, 5000);

      // the light inside goes from first light to full day
      const c = palette(lerp(3, 30, Math.pow(way, 0.8))), dim = 1 - smooth(range(pull, 0.05, 0.7)), day = smooth(range(way, 0.62, 1));
      sky.low = horizon.at; sky.y0 = lerp(top, N, pull); sky.y1 = hy;
      sky.c2 = blend(blend(c.low, INK.sky, day), INK.stone, dim);
      const over = blend(blend(c.top, INK.sky, day), INK.stone, dim), soil = blend(blend(DAWN, INK.sand, smooth(range(way, 0.05, 0.7))), INK.stone, dim);
      land.top = horizon.at;
      const landscape = (x0, x1, a, b, s, u) => {
        const r = Math.min(x1 - x0, b - a) / 2 - u;
        stage.pill(x0 + s, a + u, x1 - s, b - u, r, over, sky);
        stage.pill(x0 + s, a + u, x1 - s, b - u, r, soil, land);
      };

      if (out > 0.985) {
        stage.rect(0, 0, W, hy + 2, over, sky.c2);
        stage.field(horizon.at, () => k.VH + 2, 0, W, soil, 80);
      } else if (low - top > 5) {
        const tt = tops[1], ll = lows[1];
        w.draw(stage, tt, ll, weight, ink, {
          hair: 2,
          each: (i, ch, E) => {
            if (i !== O) {
              // the letters before and after are carried off by its two ends
              E.x += i < O ? X0 - ox0 : X1 - ox0 - ow + out * W;
              if (E.x > W + 40 || E.x + E.w < -40) E.w = 0;
              return;
            }
            E.x = X0; E.w = X1 - X0;
            E.s = lerp(E.s, bar, pull); E.t = lerp(E.t, bar, pull);
            if (pull > 0) { E.top = () => lerp(tt(ox0), T, pull); E.bottom = () => lerp(ll(ox0), B, pull); }
            if (pull > 0.02) landscape(E.x, E.x + E.w, E.top(), E.bottom(), E.s * 0.4, E.t * 0.4);
          },
        });
      }

      // ---- inside
      const inside = range(pull, 0.55, 1), fade = 1 - range(out, 0, 0.45);
      const r = clamp(Math.min(H * 0.03, W * 0.04), 11, 28);
      if (inside > 0) {
        if (inside > 0.8 && out < 0.05) { const s = pluck(horizon, pointer, { max: H * 0.08, now }); if (s) k.sound?.pluck(0, s / (H * 0.08), pointer.x / W); }
        const a0 = Math.max(X0 + bar * 0.9, -4), a1 = Math.min(X1 - bar * 0.9, W + 4);
        if (a1 > a0) stage.rule(horizon.at, a0, lerp(a0, a1, inside), clamp(W * 0.0018, 1.6, 2.8), alpha(INK.stone, fade));
        // the sun starts off quickly, then keeps its place while the horizon goes by
        const seen = lerp(lerp(0.14, first + 0.1, step(way, 0, 0.09)), portrait ? 0.62 : 0.6, way) * W;
        let last = -1;
        marks.forEach((m, i) => { m.x = -pan + bar + W * (first + gap * i); m.on = inside > 0.9 && seen > m.x - r * 1.5; if (m.on) last = i; });
        marks.forEach((m, i) => {
          if (k.snap) { m.up.set(m.on ? 1 : 0); m.text.set(i === last ? 1 : 0); } else { m.up.step(dt, m.on ? 1 : 0); m.text.step(dt, i === last ? 1 : 0); }
          const u = Math.max(0, m.up.x) * fade, mw = (portrait ? 0.44 : 0.21) * W * (i ? 1 : 0.62), mh = (hy - inner0) * (portrait ? 0.8 : 0.86);
          if (u > 0.01 && m.x < W && m.x + mw * 1.2 > 0) {
            m.word.rest();
            if (pointer.active && pointer.x > m.x && pointer.x < m.x + mw && pointer.y > inner0 && pointer.y < hy) m.word.to[0] = 1.14;
            m.word.step(dt);
            m.word.layout(m.x, m.x + mw * m.word.f[0], 0);
            m.word.draw(stage, (v) => horizon.at(v) - 3 - (mh - 3) * u, (v) => horizon.at(v) - 1, 0.94, INK.stone, { hair: 2 });
          }
          // the text stays by the left edge until the next stage pushes it out; on a phone the texts take turns
          const y = hy + clamp(H * 0.034, 16, 34);
          if (portrait) { const a = clamp(m.text.x) * fade * inside; k.show(items[i], a, pad, y + (1 - a) * 14); return; }
          const next = marks[i + 1], x = Math.min(Math.max(pad, m.x), next ? next.x - m.wide - pad : 1e9), a = clamp(m.up.x * 1.2) * fade * inside;
          k.show(items[i], x < -m.wide ? 0 : a, x, y + (1 - a) * 24);
        });
        // ---- the dot falls through the last word onto the line and rolls along it
        if (!landed && pull > 0.45) { landed = true; dot.leap(seen, hy - r, gravity(), 0.7); }
        dot.size.to = r;
        if (k.snap) { landed = true; dot.x = seen; dot.y = hy - r; dot.vx = dot.vy = 0; dot.size.set(r); }
        if (out < 0.02) dot.ride(horizon, dt, { g: gravity(), home: seen, min: r, max: W - r, pull: 60 });
      } else marks.forEach((m) => { m.up.set(0); m.text.set(0); });
      horizon.step(dt);

      if (inside <= 0 && !(landed && pull > 0.3)) {
        landed = false;
        const d = rows[2].word.dot, on = rows[2].h.x > 5 && grow > 0.3;
        dot.size.to = on ? d.r : clamp(H * 0.034, 13, 32);
        if (k.snap && on) { dot.x = d.x; dot.y = d.y; dot.size.set(d.r); }
        dot.follow(on ? d.x : W / 2, on ? d.y : from, dt, 3, 0.72);
      }
      if (out >= 0.02) {
        // up off the horizon, to wait where the next question ends
        const to = k.marks.with || { x: W * 0.9, y: H * 0.6, r: 30 }, e = range(out, 0.02, 1);
        dot.size.to = lerp(r, to.r, e);
        dot.follow(lerp(W * 0.6, to.x, smooth(e)), lerp(hy - r, to.y, e) - Math.sin(e * Math.PI) * H * 0.14, dt, 4, 0.8);
      }
      if (T < N * 0.5 && pull > 0.5) k.ink(INK.stone, INK.sky); else k.ink(INK.paper, INK.stone);
      k.dotInk = INK.sun;
    },
  };
}
