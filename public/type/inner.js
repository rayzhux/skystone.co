// The pages behind the first one. Privacy has a heading that is pressed into the edge of the page as you read, and the dot
// rolls along that edge to show how far you are. A page that is not there has the dot for its zero.
import { Stage } from './stage.js';
import { Dot } from './dot.js';
import { Line } from './line.js';
import { Word } from './word.js';
import { Pointer, pluck } from './pointer.js';
import { clamp, lerp, range, rgb, smooth, Spring } from './math.js';

const INK = { sky: rgb('#a9d6ff'), sun: rgb('#ff5a1f'), sand: rgb('#eccb98'), stone: rgb('#0e0e10') };
const root = document.documentElement;
const $ = (s) => document.querySelector(s);

/** Runs `frame` on a canvas for as long as the page is open. The canvas is as large as its box. */
function run(canvas, options, make) {
  const stage = new Stage(canvas, options), pointer = new Pointer(), k = { stage, pointer, W: 1, H: 1, N: 68, M: 16, G: 8, R: 10, now: 0 };
  const scene = make(k);
  const resize = () => {
    k.W = root.clientWidth; k.H = innerHeight; k.N = $('.nav').offsetHeight;
    k.M = clamp(k.W * 0.0125, 10, 22); k.G = clamp(k.W * 0.0062, 3, 11); k.R = clamp(k.W * 0.0085, 6, 14);
    scene.size?.();
    const b = canvas.getBoundingClientRect(), dpr = Math.min(Math.max(devicePixelRatio || 1, 1.5), 2);
    stage.resize(b.width, b.height, Math.min(dpr, Math.sqrt(8e6 / (b.width * b.height))));
  };
  let last = 0, awake = 0;
  const tick = (now) => {
    requestAnimationFrame(tick);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    k.now = now;
    pointer.frame(dt, now);
    if (pointer.active || k.y !== scrollY) awake = now + 2500;
    k.y = scrollY;
    if (now > awake && k.drawn && !scene.moving()) return; // rest
    stage.begin();
    scene.frame(dt);
    stage.end();
    k.drawn = true;
  };
  addEventListener('resize', () => { resize(); awake = last + 2500; });
  resize();
  document.fonts?.ready.then(resize);
  awake = performance.now() + 5000;
  requestAnimationFrame(tick);
  window.__inner = k;
}

const stirred = (dot, ...lines) => Math.hypot(dot.vx, dot.vy) > 3 || lines.some((l) => l.shake > 3);

// ---------------------------------------------------------------- a heading that gives way to the text
function heading(k) {
  const { stage, pointer } = k;
  const rows = ['PRIVACY', 'POLICY●'].map((t) => new Word(t)), lines = [new Line({ period: 0.42, damping: 3 }), new Line({ period: 0.46, damping: 2.5 })];
  const dot = new Dot(), open = new Spring(0, 1.6, 0.58);
  let full = 400, on = false;
  return {
    size() { full = $('.banner').offsetHeight; },
    moving() { return stirred(dot, ...lines); },
    frame(dt) {
      const { W, N, M, G, R, now } = k, y = window.scrollY, h = Math.max(N + 6, full - y);
      open.step(dt, 1);
      const room = h - N - M, a = Math.max(0, open.x), g = R / 2;
      lines[1].place(h, W);
      lines[0].place(N + room * (0.5 + 0.02 * Math.sin(now * 0.0006)), W);
      const s = pluck(lines[1], pointer, { max: 46, now });
      if (room > 130) pluck(lines[0], pointer, { max: 40, now }); else lines[0].flat();
      if (s) dot.vy -= Math.abs(s) * 8;
      stage.field(() => -2, lines[1].at, 0, W, INK.sky, 80);
      const base = (x) => lines[1].at(x) - M;
      rows.forEach((w, i) => {
        if (pointer.active && pointer.y > N && pointer.y < h && (pointer.y > lines[0].y) === !!i) w.lean(pointer.x, 0.8, W * 0.12); else w.rest();
        w.step(dt);
        w.layout(M, W - M, G);
        const low = i ? base : (x) => lines[0].at(x) - g, top = i ? (x) => lines[0].at(x) + g : () => N;
        if (room > 16) w.draw(stage, (x) => low(x) - (low(x) - top(x)) * a, low, 0.98, INK.stone, { hair: 2 });
      });
      // the full stop of the heading, until there is no heading left; then it marks the place in the text
      const d = rows[1].dot, end = root.scrollHeight - innerHeight, small = clamp(W * 0.012, 8, 13), read = lerp(M + small * 2, W - M - small * 2, clamp((y - full + N) / Math.max(1, end - full + N)));
      on = room < 60 ? true : room > 90 ? false : on;
      dot.size.to = on ? small : d.r * smooth(range(a, 0.2, 0.9));
      if (on) dot.ride(lines[1], dt, { g: 2600, home: read, min: small, max: W - small, pull: 40 });
      else dot.follow(d.x, d.y, dt, 4, 0.6);
      dot.step(dt);
      for (const L of lines) L.step(dt);
      dot.draw(stage, INK.sun);
    },
  };
}

// ---------------------------------------------------------------- 4●4
function missing(k) {
  const { stage, pointer } = k;
  const fours = [new Word('4'), new Word('4')], line = new Line({ period: 0.5, damping: 1.9 }), dot = new Dot(), up = new Spring(0, 1.7, 0.5);
  let ground = 500, hold = null;
  return {
    size() { ground = Math.round($('.missing-copy').offsetTop - clamp(k.H * 0.05, 22, 56)); },
    moving() { return stirred(dot, line); },
    frame(dt) {
      const { W, H, N, M, now } = k, tall = ground - N - M, g = 3000 * (H / 900);
      const r = Math.min(tall * 0.4, W * 0.15), side = (W - 2 * M - r * 2 - W * 0.05) / 2;
      up.step(dt, 1);
      line.place(ground, W);
      // the zero can be picked up and thrown. If it is lost, it comes in again from above
      if (!dot.r) { dot.x = W * 0.5; dot.y = -r * 2; dot.size.set(r); }
      if (pointer.pressed && Math.hypot(pointer.x - dot.x, pointer.y - dot.y) < r) hold = { x: dot.x - pointer.x, y: dot.y - pointer.y };
      if (!pointer.down || !pointer.live) hold = null;
      if (hold) dot.follow(pointer.x + hold.x, pointer.y + hold.y, dt, 6, 0.8);
      else dot.ride(line, dt, { g, home: W * 0.5, min: -1e6, max: 1e6, pull: 5, stiff: 210 * clamp(900 / W, 1, 2.6) });
      if (dot.x < -r * 1.5 || dot.x > W + r * 1.5) { dot.x = W * 0.5; dot.y = -r * 2; dot.vx = dot.vy = 0; dot.on = null; }
      dot.size.to = r;
      if (!hold) pluck(line, pointer, { max: H * 0.1, now });
      line.step(dt);
      dot.step(dt);
      stage.rect(0, 0, W, H + 2, INK.sky);
      fours.forEach((w, i) => {
        // each fills the space the zero leaves it, up to a point, and leans with the ground under it
        const room = Math.min(side * 1.7, (i ? W - M - dot.x : dot.x - M) - r - W * 0.018), x0 = i ? W - M - room : M;
        const a = line.at(x0 + room * 0.1), b = line.at(x0 + room * 0.9), low = (x) => lerp(a, b, (x - x0) / room);
        w.layout(x0, x0 + room, 0);
        if (room > 20) w.draw(stage, (x) => low(x) - tall * Math.max(0, up.x), (x) => low(x) + 2, 0.96, INK.stone, { hair: 2 });
      });
      stage.field(line.at, () => H + 2, 0, W, INK.sand, 96);
      dot.draw(stage, INK.sun);
      stage.rule(line.at, 0, W, 2, INK.stone);
    },
  };
}

const still = matchMedia('(prefers-reduced-motion: reduce)').matches || !window.WebGL2RenderingContext;
const canvas = $('.stage');
if (canvas && !still) {
  try {
    root.classList.add('live');
    if ($('.banner')) run(canvas, { see: true }, heading); else run(canvas, {}, missing);
    canvas.addEventListener('webglcontextlost', () => root.classList.remove('live'));
  } catch (e) {
    console.warn('[type]', e?.message || e);
    root.classList.remove('live');
  }
}
