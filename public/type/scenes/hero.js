// From the first question. A question mark is written, unrolls into a horizon, and its dot comes down on the line.
// Above the line stands Sky, in hairlines; below it Stone, solid. Scrolling lifts the horizon and closes the stone.
import { Word } from '../word.js';
import { Line } from '../line.js';
import { pluck } from '../pointer.js';
import { clamp, lerp, step, range, inOut, outBack, smooth, Spring, alpha, hash } from '../math.js';

const POINTS = 120;

/** Heading of the question mark's stroke at s (0 where the pen starts, 1 at the foot of the stem), in radians. */
function heading(s) {
  const d = s < 0.05 ? -96 : s < 0.61 ? -96 + ((s - 0.05) / 0.56) * 240 : s < 0.79 ? 144 - smooth((s - 0.61) / 0.18) * 54 : 90;
  return (d * Math.PI) / 180;
}

export function hero(k) {
  const { $, stage, pointer, dot } = k;
  const sky = new Word('SKY'), stone = new Word('STONE');
  const horizon = new Line({ period: 0.44, damping: 2.1 });
  const split = new Spring(0.43, 1.5, 0.5), up = new Spring(0, 1.55, 0.56), down = new Spring(0, 1.7, 0.46);
  const copy = $('.hero-copy'), hint = $('[data-hint]');
  const path = new Float32Array((POINTS + 1) * 3);
  let t = document.documentElement.classList.contains('arriving') ? -0.8 : 0, phase = 'ask', idle = 0, played = 0, from = null, top = 0, afresh = false;

  // the shape of the question mark at unit length, to know its size
  const unit = { x0: 0, x1: 0, y0: 0, y1: 0, mx: 0, my: 0 };
  {
    let x = 0, y = 0;
    for (let i = 0; i < 400; i++) {
      const a = heading((i + 0.5) / 400);
      x += Math.cos(a) / 400; y += Math.sin(a) / 400;
      unit.x0 = Math.min(unit.x0, x); unit.x1 = Math.max(unit.x1, x); unit.y0 = Math.min(unit.y0, y); unit.y1 = Math.max(unit.y1, y);
      if (i === 199) { unit.mx = x; unit.my = y; }
    }
    unit.ex = x; unit.ey = y;
  }

  const gravity = () => 3000 * (k.H / 900);
  const radius = () => clamp(Math.min(k.W * 0.032, k.H * 0.052), 17, 50);
  const home = () => k.W * (k.portrait ? 0.7 : 0.655);

  function opening(dt, yh) {
    // a visitor who scrolls or presses is not made to wait
    t += dt * (k.S > 4 || pointer.down ? 3 : 1);
    const { W, H, sky: c } = k;
    // it stands in the middle of the window, but never on the copy
    const box = Math.min(H * 0.47, W * 0.72, (H * 0.95 - top) / 1.53), L = box / (unit.y1 - unit.y0), thick = box * 0.105;
    const cx = W * 0.5 - ((unit.x0 + unit.x1) / 2) * L, cy = Math.max(H * 0.525 - box * 0.6, top + thick) - unit.y0 * L;
    const r0 = thick * 1.3, dx = cx + unit.ex * L, dy = cy + unit.ey * L + r0 * 2.1;

    if (t < 0.72) { dot.size.set(t < 0.52 ? 0 : r0 * outBack(range(t, 0.52, 0.72), 2.2)); dot.x = dx; dot.y = dy; dot.vx = dot.vy = 0; }
    const write = inOut(range(t, 0.05, 0.6)), roll = range(t, 1.02, 1.86);
    if (roll < 1) {
      const e = inOut(roll), len = lerp(L, W * 1.06, Math.pow(e, 1.4)), ax = lerp(cx + unit.mx * L, W * 0.5, e), ay = lerp(cy + unit.my * L, yh, e);
      const half = lerp(thick, 1.25, Math.pow(e, 0.55));
      // integrate the headings outwards from the middle of the stroke, straightening from the foot of the stem back
      const n = POINTS, m = n / 2;
      for (const dir of [1, -1]) {
        let x = ax, y = ay;
        for (let i = 0; i <= m; i++) {
          const s = 0.5 + (dir * i) / n, j = m + dir * i;
          if (i) {
            const q = s - (dir * 0.5) / n, bend = 1 - inOut(clamp(roll * 1.55 - (1 - q) * 0.55));
            const a = heading(q) * bend;
            x += (dir * Math.cos(a) * len) / n; y += (dir * Math.sin(a) * len) / n;
          }
          path[j * 3] = x; path[j * 3 + 1] = y; path[j * 3 + 2] = half;
        }
      }
      const shown = Math.max(2, Math.round((n + 1) * write));
      if (write > 0) stage.ribbon(path, shown, c.ink);
    }
    if (phase === 'ask' && t > 1.08) {
      phase = 'throw';
      dot.leap(home(), yh - radius(), gravity(), 0.84);
      dot.size.to = radius();
      dot.onland = () => {
        if (phase !== 'throw') return;
        phase = 'play';
        up.to = down.to = 1;
        horizon.hit(dot.x, 900 * (H / 900), 0.1);
        k.sound?.land(1);
      };
    }
    return roll >= 1;
  }

  return {
    size() {
      // the copy's own height decides where Sky begins
      top = Math.max(k.N + 24, copy.offsetTop + copy.offsetHeight + clamp(k.H * 0.028, 14, 30));
    },

    /** Starts from the question once more. */
    again() { afresh = true; },

    enter(dir) {
      if (afresh) { phase = 'ask'; t = 0; idle = 0; from = null; up.set(0); down.set(0); horizon.flat(); dot.size.set(0); return; }
      if (dir || k.S > k.H * 0.4) { phase = 'play'; t = 9; up.set(1); down.set(1); dot.size.to = radius(); }
      if (dir < 0) from = null;
    },

    frame(p, dt) {
      const { W, H, M, G, sky: c, time, now } = k;
      const lift = step(p, 0.24, 0.84), close = step(p, 0.62, 0.985);
      if (afresh) afresh = false;
      else if (k.snap) { phase = 'play'; t = 9; up.set(1); down.set(1); horizon.flat(); }

      stage.rect(0, 0, W, H * 0.45, c.top, c.mid);
      stage.rect(0, H * 0.45, W, k.VH, c.mid, c.low);
      if (c.stars > 0) {
        for (let i = 0; i < 90; i++) {
          const s = clamp(W * 0.0009, 0.8, 1.6) * (0.6 + hash(i, 3)), a = c.stars * (0.35 + 0.65 * hash(i, 4)) * (0.72 + 0.28 * Math.sin(time * (0.6 + hash(i, 5) * 2) + i));
          stage.disc(hash(i, 1) * W, hash(i, 2) ** 1.3 * H * 0.8, s, s, alpha(c.ink, a));
        }
      }

      // ---- where everything stands
      const near = pointer.active && phase === 'play' && p < 0.5;
      idle = near ? 0 : idle + dt;
      const over = near ? (pointer.y < horizon.at(pointer.x) ? 0.045 : -0.05) : 0;
      split.step(dt, 0.43 + over + Math.sin(time * 0.55) * 0.012);
      const t0 = lerp(top, k.N, Math.min(1, lift * 1.6)), rest = lerp(top + (H - top) * split.x, 0, lift);
      up.step(dt); down.step(dt);
      horizon.place(rest, W);

      // ---- the line
      if (phase === 'play' && p < 0.5) {
        const pulled = pluck(horizon, pointer, { max: H * 0.12, now });
        if (pulled) { played++; k.sound?.pluck(0, pulled / (H * 0.12), pointer.x / W); }
        // left alone, it reminds people that it is there
        if (idle > 5.5 && !horizon.grab) { idle = 2.5; horizon.hit(W * (0.25 + 0.5 * Math.abs(Math.sin(time))), -460 * (H / 900), 0.07); }
      }
      horizon.push = clamp(-k.jolt * 0.35, -9000, 9000);

      if (phase === 'play') t += dt;
      const drawn = phase === 'play' ? true : opening(dt, rest);
      // ---- the dot
      const out = range(p, 0.36, 0.96);
      if (phase !== 'ask') {
        if (out > 0) {
          // it drops through the stone to where the next sentence ends
          const to = k.marks.advice || { x: W * 0.9, y: H * 0.9, r: 30 };
          if (!from) from = { x: dot.x, y: dot.y };
          const fall = out * out * (1.6 - 0.6 * out);
          dot.follow(lerp(from.x, to.x, smooth(out)), lerp(Math.min(from.y, rest), to.y, fall), dt, 5, 0.9);
          dot.size.to = lerp(radius(), to.r, out);
        } else {
          from = null;
          const over = pointer.live && Math.hypot(pointer.x - dot.x, pointer.y - dot.y) < dot.r * 1.7;
          if (over || dot.drag) pointer.cursor = dot.drag ? 'grabbing' : 'grab';
          if (over && pointer.pressed) dot.drag = { x: dot.x - pointer.x, y: dot.y - pointer.y };
          if (!pointer.down || !pointer.live) dot.drag = null;
          if (dot.drag) dot.follow(pointer.x + dot.drag.x, pointer.y + dot.drag.y, dt, 6, 0.8);
          else dot.ride(horizon, dt, { g: gravity(), home: near && horizon.grab ? pointer.x : home() + Math.sin(time * 0.4) * W * 0.03, min: dot.r, max: W - dot.r });
          dot.size.to = radius();
        }
      }
      horizon.step(dt);
      if (!drawn) return this.words(p, 0);

      // ---- the words
      const reach = W * (k.portrait ? 0.2 : 0.15);
      if (near) { sky.lean(pointer.x, 0.62, reach * 1.15); stone.lean(pointer.x, 0.7, reach); }
      else {
        for (let i = 0; i < 3; i++) sky.to[i] = 1 + 0.2 * Math.sin(time * 0.8 + i * 2.1);
        for (let i = 0; i < 5; i++) stone.to[i] = 1 + 0.24 * Math.sin(time * 0.9 - i * 1.25) * (1 - close);
      }
      sky.step(dt); stone.step(dt);
      sky.layout(M, W - M, G * 2.4);
      stone.layout(M, W - M, G * (1 - close));

      const gap = Math.max(4, k.R * 0.7) * (1 - lift * 0.6), u = Math.max(0, up.x), d = Math.max(0, down.x);
      // however hard the line throws them, the letters of Sky are stopped just short of the copy, and squeezed instead
      const slack = clamp(H * 0.02, 10, 21);
      const skyTop = (x) => { const y = horizon.at(x) - gap, z = y - Math.max(0, rest - gap - t0) * u, o = t0 - z; return Math.min(o > 0 ? t0 - slack * Math.tanh(o / slack) : z, y - 2); };
      const skyLow = (x) => horizon.at(x) - gap;
      const stoneTop = (x) => horizon.at(x) + gap * (1 - close);
      const floor = H + 1;
      const stoneLow = (x) => { const y = horizon.at(x) + gap; return y + (floor - y) * d; };
      if (rest - t0 > 14) sky.draw(stage, skyTop, skyLow, 0, c.ink, { hair: clamp(W * 0.0022, 2, 3.4), near: near ? { x: pointer.x, y: pointer.y, r: reach * 0.8, a: clamp(W * 0.006, 3, 9) } : null });
      stone.draw(stage, stoneTop, stoneLow, 1, c.stone, { solid: close, gap: G });
      if (close > 0.97) stage.rect(0, 0, W, k.VH, alpha(c.stone, range(close, 0.97, 1)));
      stage.rule(horizon.at, 0, W, clamp(W * 0.002, 2, 3), alpha(c.ink, 1 - lift));
      return this.words(p, 1);
    },

    /** The real text over the scene. */
    words(p, on) {
      const a = 1 - range(p, 0.2, 0.36);
      k.show(copy, a * range(t, 0.15, 0.7), 0, -range(p, 0.2, 0.5) * k.H * 0.08);
      // a bead on the string, until someone has pulled it
      const at = k.W * (k.portrait ? 0.27 : 0.36);
      k.show(hint, on * a * (played ? 0 : range(t, 3, 3.5)), at, horizon.at(at));
      if (phase === 'play' && horizon.y < k.N * 0.6) k.ink(k.INK.paper, k.INK.stone); else k.ink(k.sky.ink, k.sky.top);
      k.dotInk = k.INK.sun;
    },
  };
}
