// Who we work with. The answers are set around a drum that rolls up out of the ground: whoever is facing you is heavy,
// and thins to a hairline as they turn away.
import { Word } from '../word.js';
import { Line } from '../line.js';
import { pluck } from '../pointer.js';
import { clamp, lerp, range, smooth, inOut, outCubic, Spring, alpha } from '../math.js';

const IN = 0.45, EACH = 0.62, OUT = 0.7; // screens: arriving, one face to the next, and the dot taking over the window
export const LENGTH = IN + EACH * 4.5 + OUT;

const FACES = [['WHO WE', 'WORK WITH●'], ['PRINCIPALS &', 'FAMILY OFFICES'], ['COMPANIES', '& GROUPS'], ['INSTITUTIONS', '& PROGRAMMES'], ['INTERNATIONAL', 'INVESTORS']];
const TURN = 1.16; // angle of one face, radians

export function clients(k) {
  const { stage, pointer, dot, INK, $$ } = k;
  const faces = FACES.map((f) => f.map((t) => new Word(t)));
  const copy = $$('.client-list .slide');
  const ground = new Line({ period: 0.46, damping: 2.4 });
  const flick = new Spring(0, 1.1, 0.34);
  const warpAt = (cy, r) => (x, y, o) => {
    // y is a length along the drum; bend it round, and let the far parts shrink
    const a = clamp(y / r, -Math.PI / 2, Math.PI / 2), z = (2.6 * r) / (2.6 * r + r * (1 - Math.cos(a)));
    o.x = k.W / 2 + (x - k.W / 2) * z;
    o.y = cy + Math.sin(a) * r * z;
  };
  let landed = false;

  const shape = () => {
    const { H, N } = k, gy = H * (k.portrait ? 0.72 : 0.7), r = (gy - N) * 0.72;
    return { gy, r, cy: N + (gy - N) * 0.5 };
  };

  return {
    rest: IN / LENGTH,

    size() {
      const { M, W, G } = k, { r, cy } = shape(), w = faces[0][1];
      w.f.fill(1);
      w.layout(M, W - M, G);
      const i = w.chars.length - 1, d = Math.min(w.wd[i] * 0.5, w.unit * 0.24), a = (TURN * r) / 2 - k.R;
      k.marks.with = { x: w.x[i] + w.wd[i] / 2, y: cy + Math.sin((a - d) / r) * r, r: d };
      k.marks.ground = Math.round(shape().gy);
    },
    enter(dir) { landed = dir < 0; if (dir > 0) ground.flat(); },

    frame(p, dt) {
      const { W, H, M, G, R, now, portrait } = k, t = p * LENGTH, { gy, r, cy } = shape();
      const gone = range(t, LENGTH - OUT, LENGTH - 0.06); // the dot swells until it is all there is
      stage.rect(0, 0, W, k.VH, INK.sky);
      k.ink(INK.stone, gone > 0.97 ? INK.sun : INK.sky);
      k.dotInk = INK.sun;

      // ---- which face is in front; it rests there for a while before the next comes round
      const f = clamp((t - IN * 0.6) / EACH, 0, 4.35), i = Math.min(4, Math.floor(f)), at = i + (i < 4 ? inOut(range(f - i, 0.44, 1)) : 0);
      if (pointer.active && Math.abs(pointer.vy) > 30 && pointer.y < gy) flick.v += clamp(pointer.vy, -2500, 2500) * dt * 0.006;
      flick.step(dt, 0);
      const arrive = outCubic(range(t, 0, IN)), turned = -(at * TURN);
      const spin = turned + clamp(flick.x, -0.5, 0.5) + (1 - arrive) * 1.9; // it comes up out of the ground
      ground.place(Math.round(gy), W);
      if (k.snap) ground.flat();
      ground.push = clamp(-k.jolt * 0.28, -6500, 6500);

      const warp = warpAt(cy, r);
      faces.forEach((words, n) => {
        const a = spin + n * TURN;
        if (a < -1.95 || a > 1.95) return;
        words.forEach((w, j) => {
          const a0 = a + (j ? 0 : -TURN / 2), a1 = a0 + TURN / 2, mid = (a0 + a1) / 2;
          if (a0 > 1.5 || a1 < -1.5) return;
          const y0 = a0 * r + (j ? R * 0.5 : R), y1 = a1 * r - (j ? R : R * 0.5);
          if (pointer.active && Math.abs(a) < 0.3 && pointer.y > cy + Math.sin(a0) * r && pointer.y < cy + Math.sin(a1) * r) w.lean(pointer.x, 0.8, W * 0.1);
          else w.rest();
          w.step(dt);
          w.layout(M, W - M, G);
          const front = Math.pow(Math.max(0, Math.cos(clamp(mid * 1.02, -1.57, 1.57))), 1.5);
          // seen edge-on a row is only a tangle of hairlines, so it is let go before that
          const seen = 1 - smooth(range(Math.abs(mid), 1.08, 1.36));
          if (seen > 0.01) w.draw(stage, () => y0, () => y1, front * lerp(0.2, 1, arrive), alpha(INK.stone, seen), { hair: 1.6, warp });
        });
      });

      // ---- the ground it rolls out of
      if (landed && !gone) { const s = pluck(ground, pointer, { max: H * 0.08, now }); if (s) k.sound?.pluck(0, s / (H * 0.08), pointer.x / W); }
      stage.field(ground.at, () => k.VH + 2, 0, W, INK.sand, 80);

      // ---- the dot is the full stop of the question; when that face turns away it drops onto the line and rolls on
      const rad = clamp(H * 0.034, 13, 32), o = {}, w = faces[0][1], d = w.dot, a = turned + TURN / 2;
      const home = W * (portrait ? 0.86 : lerp(0.62, 0.94, range(at, 1, 4)));
      if (at < 0.12 && !(landed && at > 0.02)) {
        landed = false;
        warp(d.x, a * r - R - d.r, o);
        dot.size.to = d.r;
        if (k.snap) { dot.x = o.x; dot.y = o.y; dot.size.set(d.r); }
        dot.follow(o.x, o.y, dt, 5, 0.8);
      } else if (gone > 0) {
        const e = gone * gone * (3 - 2 * gone), full = Math.hypot(W, k.VH) * 0.56, r = rad + (full - rad) * Math.pow(gone, 2.4);
        dot.size.set(r);
        dot.at(lerp(home, W / 2, e), lerp(gy - rad, H / 2, e) - Math.sin(Math.min(1, gone * 2.2) * Math.PI) * H * 0.07, dt);
        dot.vx = dot.vy = 0;
        landed = true;
      } else {
        if (!landed) { landed = true; dot.leap(home, gy - rad, 3000 * (H / 900), 0.75); }
        dot.size.to = rad;
        if (k.snap) { dot.x = home; dot.y = gy - rad; dot.vx = dot.vy = 0; dot.size.set(rad); }
        dot.ride(ground, dt, { g: 3000 * (H / 900), home, min: rad, max: W - rad, pull: 5 });
      }
      ground.step(dt);

      copy.forEach((el, n) => {
        const v = Math.abs(at - (n + 1)), s = 1 - smooth(range(v, 0.12, 0.42));
        k.show(el, s * (1 - range(gone, 0.3, 0.55)), 0, clamp(n + 1 - at, -1, 1) * 70);
      });
      if (gone > 0.985) k.stop = INK.paper;
    },
  };
}
