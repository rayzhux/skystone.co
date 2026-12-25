// Contact, and the full stop. The dot has swelled until it is the page. On it stands the heading, and as soon as someone
// types their first line, that line stands there instead, as large as it can be set. Then the page shrinks back into the
// last full stop.
import { Word } from '../word.js';
import { Line } from '../line.js';
import { Dot } from '../dot.js';
import { Setter } from '../setter.js';
import { setText } from '../glyphs.js';
import { pluck } from '../pointer.js';
import { clamp, lerp, step, range, smooth, outCubic, Spring } from '../math.js';

const HEADING = ['START WITH', 'AN EMAIL'];
const ARRIVE = 0.4, STAY = 0.8, GO = 0.35;
export const CONTACT = ARRIVE + STAY + GO, END = 1.15; // screens

export function contact(k) {
  const { stage, INK, $ } = k;
  const setter = new Setter(), stop = new Dot(), room = new Spring(0, 1.7, 0.85);
  const panel = $('.contact-panel'), label = $('.contact-panel label'), row = $('.compose-row'), input = $('#first-line'), status = $('.copy-status'), details = $('.contact-details');
  const place = { top: 0, row: 0, rowEnd: 0 };
  let last = '';

  // the panel stands on the bottom of the window and changes height with what it says, so this is asked every frame
  function measure() {
    place.top = Math.min(label.offsetTop, details.offsetTop) + panel.offsetTop;
    place.row = row.offsetTop + panel.offsetTop;
    place.rowEnd = place.row + input.offsetHeight;
  }

  return {
    ownDot: true,
    rest: (ARRIVE + 0.08) / CONTACT,

    size() { setter.key = ''; },

    enter(dir) { if (dir > 0) { setter.set([]); setter.cells = []; stop.size.set(0); } },

    leave() { if (document.activeElement === input) input.blur(); },

    frame(p, dt) {
      const { W, H, N, M, G, R, now } = k, t = p * CONTACT;
      stage.rect(0, 0, W, k.VH, INK.sun);
      k.ink(INK.stone, INK.sun);
      k.stop = INK.paper;

      measure();
      const here = t > ARRIVE * 0.3 && t < CONTACT - GO * 0.72;
      const words = setText(input.value).trim(), writing = here && (words !== '' || document.activeElement === input);
      // a phone's keyboard covers half the window: what is left of it is the stage
      const v = window.visualViewport, squeezed = v && document.activeElement === input && v.height < H * 0.8;
      const y0 = squeezed ? Math.max(v.offsetTop + M, 0) : N, floor = squeezed ? v.offsetTop + v.height : H;
      const lift = squeezed ? floor - 12 - place.rowEnd : 0;
      if (k.snap) room.set(writing ? 1 : 0); else room.step(dt, writing ? 1 : 0);

      if (here) {
        if (words) setter.set(words); else setter.set(HEADING, 0.022);
      } else if (setter.cells.length) { setter.set([]); setter.cells = []; }
      if (words !== last) {
        // every key makes the full stop hop
        if (words && last !== words) stop.vy -= H * 1.5;
        last = words;
      }
      const y1 = lerp(place.top, place.row + lift, room.x) - clamp(H * 0.03, 12, 30);
      setter.layout(M, y0, W - M, Math.max(y0 + 60, y1), G, R);
      if (k.snap) setter.settle();
      setter.step(dt);
      setter.draw(stage, INK.stone);

      const d = setter.dot, idle = document.activeElement === input ? 0.88 + 0.12 * Math.cos(now * 0.0075) : 1;
      stop.size.to = here && setter.cells.length ? d.r * idle : 0;
      if (k.snap || stop.r < 1) { stop.x = d.x; stop.y = d.y; stop.vx = stop.vy = 0; }
      if (k.snap) stop.size.set(stop.size.to);
      stop.follow(d.x, d.y, dt, 3.6, 0.55);
      stop.step(dt);
      stop.draw(stage, INK.paper);

      const a = step(t, ARRIVE * 0.45, ARRIVE) * (1 - step(t, CONTACT - GO, CONTACT - GO * 0.45));
      k.show(panel, a, 0, (1 - outCubic(a)) * 50 + lift);
      const quiet = squeezed ? 0 : 1 - 0.999 * clamp(room.x);
      for (const el of [label, details]) { el.style.opacity = quiet > 0.98 ? '' : quiet.toFixed(3); }
      status.style.opacity = squeezed ? 0 : '';
    },
  };
}

// ---------------------------------------------------------------- the full stop
export function end(k) {
  const { stage, pointer, dot, INK, $ } = k;
  const whole = new Word('SKYSTONE●'), sky = new Word('SKY'), stone = new Word('STONE●');
  const line = new Line({ period: 0.46, damping: 2.3 });
  const panel = $('.footer-panel'), again = $('.again');
  let y = 0, landed = false;

  const g = () => 3000 * (k.H / 900);

  return {
    rest: 1,

    size() { y = Math.round(panel.offsetTop - clamp(k.H * 0.035, 14, 34)); },
    enter() { landed = false; line.flat(); },

    frame(p, dt) {
      const { W, H, N, M, G, R, now, portrait } = k, t = p * END;
      const e = range(t, 0, 0.86), big = 1 - e, near = pointer.active && pointer.y > N && pointer.y < y;
      stage.rect(0, 0, W, k.VH, INK.stone);

      line.place(y, W);
      if (k.snap) line.flat();
      line.push = clamp(-k.jolt * 0.28, -6500, 6500);
      if (e >= 1) { const s = pluck(line, pointer, { max: H * 0.09, now }); if (s) k.sound?.pluck(0, s / (H * 0.09), pointer.x / W); }

      // SKY in hairlines, STONE solid, as at the beginning
      const hair = clamp(W * 0.0022, 2, 3.4), rise = lerp(0.72, 1, outCubic(e));
      const low = (x) => line.at(x) - R * 0.7, top = (x) => low(x) - (y - R * 0.7 - N) * rise;
      const last = portrait ? stone : whole;
      if (portrait) {
        const mid = (x) => low(x) - (y - R * 0.7 - N) * 0.56 * rise;
        for (const w of [sky, stone]) { if (near) w.lean(pointer.x, 0.6, W * 0.2); else w.rest(); w.step(dt); w.layout(M, W - M, G * (w === sky ? 2.4 : 1)); }
        sky.draw(stage, top, (x) => mid(x) - R, 0, INK.sky, { hair });
        stone.draw(stage, mid, low, 1, INK.paper, { hair });
      } else {
        if (near) whole.lean(pointer.x, 0.8, W * 0.09); else whole.rest();
        whole.step(dt);
        whole.layout(M, W - M, G);
        whole.draw(stage, top, low, 1, INK.paper, { hair, each: (i, ch, E) => { if (i < 3) { E.s = E.t = hair; E.c = INK.sky; } } });
      }
      stage.rule(line.at, 0, W, clamp(W * 0.002, 2, 3), INK.paper);

      // ---- the page shrinks into the last full stop, and drops onto the line
      const d = last.dot, full = Math.hypot(W, k.VH) * 0.56;
      if (e < 1) {
        landed = false;
        const r = d.r + (full - d.r) * Math.pow(big, 2.6), m = smooth(range(e, 0.1, 1));
        dot.size.set(r);
        dot.at(lerp(W / 2, d.x, m), lerp(H / 2, d.y, m) - Math.sin(m * Math.PI) * H * 0.06, dt);
        dot.vx = dot.vy = 0;
      } else {
        if (!landed) { landed = true; dot.vy = 900; if (!k.snap) k.sound?.land(1); }
        const over = pointer.active && Math.hypot(pointer.x - dot.x, pointer.y - dot.y) < dot.r * 1.5;
        dot.size.to = d.r * (over ? 1.16 : 1);
        if (k.snap) { dot.x = d.x; dot.y = y - d.r; dot.vx = dot.vy = 0; dot.size.set(d.r); }
        dot.ride(line, dt, { g: g(), home: d.x, min: dot.r, max: W - dot.r, pull: 60 });
      }
      line.step(dt);
      k.dotInk = INK.sun;

      // the navigation is on the disc for as long as the disc is behind most of it
      const half = Math.sqrt(Math.max(0, dot.r ** 2 - (dot.y - N / 2) ** 2)), on = e < 1 && dot.x - half < W * 0.12;
      k.ink(on ? INK.stone : INK.paper, on ? INK.sun : INK.stone);
      k.stop = on ? INK.paper : INK.sun;

      const a = step(t, 0.7, 0.98);
      k.show(panel, a, 0, (1 - outCubic(a)) * 40);
      if (again) k.show(again, e >= 1 ? 1 : 0, d.x, y - d.r);
    },
  };
}
