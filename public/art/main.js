// The director. One canvas lies behind the whole page. Every [data-scene] element is a sheet of stone, drawn where
// that element is on the screen, and each sheet slides over the one before it. All the words are in the page itself;
// the canvas only ever adds to them, so without it the site still reads from top to bottom.
import { createContext } from './gl.js';
import { createNoise } from './noise.js';
import { createStone } from './stone.js';
import { createFluid } from './fluid.js';
import { createPost } from './post.js';
import { createSky, dubaiHour } from './time.js';
import { lin } from './sky.js';
import { createHands } from './hands.js';
import { createSlab } from './slab.js';
import { createPale } from './pale.js';
import { createVisit } from './visit.js';
import { bindPanel } from './panel.js';
import { bindKeepsake } from './keepsake.js';

const SCENES = {
  slab: async () => createSlab,
  pale: async () => createPale,
  hold: () => import('./hold.js').then((m) => m.createHold),
  comb: () => import('./comb.js').then((m) => m.createComb),
  conduct: () => import('./conduct.js').then((m) => m.createConduct),
  set: () => import('./set.js').then((m) => m.createSet),
  look: () => import('./look.js').then((m) => m.createLook),
  pebble: () => import('./pebble.js').then((m) => m.createPebble),
  windows: () => import('./windows.js').then((m) => m.createWindows),
  keep: () => import('./keep.js').then((m) => m.createKeep),
};

const FULL = { dpr: 2, pixels: 2.6e6, fluid: { grid: 160, map: 512, iterations: 14 } };
const LIGHT = { light: true, dpr: 1.75, pixels: 1.1e6, fluid: { grid: 96, map: 320, iterations: 10 } };
const PAD = 70;          // how far (CSS px) a sheet's edge and shadow may stray from its element
const INTRO = 4.2;       // seconds in which a whole day goes by before the page settles on now
const EDGE = [0, 0.030, 0.026, 0.034, 0.028, 0.032]; // how much each sheet's edge wanders

const root = document.documentElement;
const canvas = document.getElementById('art');
const query = new URLSearchParams(location.search);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let life = null;

async function wake() {
  life?.abort();
  life = new AbortController();
  const { signal } = life;
  const gl = createContext(canvas);
  if (!gl) return false;
  const hot = query.has('stepped');           // tests drive the clock themselves
  const small = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;
  const tier = query.get('tier') === 'light' || small ? LIGHT : FULL;

  // the name is drawn into the stone, so its typeface has to be here first (but never waited for too long)
  const display = (size) => `400 ${size}px Marcellus, "Times New Roman", serif`;
  await Promise.race([document.fonts.load(display(200), 'Skystone'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});

  const view = { w: 1, h: 1, aspect: 1, under: 0, px: 1 };
  const visit = createVisit(query);
  const noise = createNoise(gl), stone = createStone(gl), fluid = createFluid(gl, tier.fluid), post = createPost(gl);
  const sky = createSky(new Date());
  const hands = createHands(view, input, signal);
  stone.cut(visit.seed);
  const ctx = { gl, noise, stone, sky, fluid, post, view, hands, visit, display, tier, time: 0, idle: 0, open: 0, still: false, scroll: 0, light: [0.2, 0.6, 0.8], sound: null, grain: 0, growing: 0, ask: () => { awake = 1.2; }, found: (name) => { visit.found.add(name); panel.found(name); }, progress: (name, p) => panel.progress(name, p) };

  // ------------------------------------------------------------ the sheets
  const zones = [...document.querySelectorAll('[data-scene]')].map((el, i, list) => ({
    el, i, name: el.dataset.scene, last: i === list.length - 1, scene: null, loading: false,
    y: 0, top: 0, bottom: 0, height: 0, H: 1, base: 0, on: false, label: null, art: el.querySelector('[data-art]'),
  }));
  const stops = [...document.querySelectorAll('[data-stop]')].map((el) => ({ el, y: 0, bright: !!el.dataset.scene }));

  async function load(z) {
    if (z.scene || z.loading) return;
    z.loading = true;
    const make = await (SCENES[z.name] || SCENES.pale)();
    if (signal.aborted) return;
    z.scene = make(ctx, z);
    z.scene.layout?.(z);
    ctx.ask();
  }

  const probe = Object.assign(document.createElement('div'), { style: 'position:fixed;height:100svh;visibility:hidden;pointer-events:none' });
  document.body.append(probe);
  const box = (el, ground) => {
    const r = el.getBoundingClientRect();
    return { x0: (r.left - view.w / 2) / view.h, x1: (r.right - view.w / 2) / view.h, y0: (ground - r.bottom) / view.h, y1: (ground - r.top) / view.h };
  };
  let quality = 1, dragging = false, panel = null, keepsake = null;
  function layout() {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    Object.assign(view, { w: r.width, h: r.height, aspect: r.width / r.height, under: Math.max(0, r.height - probe.offsetHeight) });
    const scale = Math.min(devicePixelRatio || 1, tier.dpr, Math.sqrt(tier.pixels / (r.width * r.height))) * quality;
    canvas.width = Math.round(r.width * scale);
    canvas.height = Math.round(r.height * scale);
    view.px = canvas.width / r.width;
    post.resize(canvas.width, canvas.height);
    fluid.resize(view.aspect);
    const y = scrollY;
    for (const z of zones) {
      const b = z.el.getBoundingClientRect();
      Object.assign(z, { y: b.top + y, height: b.height, H: b.height / view.h });
      const l = z.el.querySelector('.label');
      z.label = l && box(l, b.bottom);
      z.frame = z.art && box(z.art, b.bottom);
      const q = z.el.querySelector('[data-quiet]');
      z.quiet = q && box(q, b.bottom);
      z.scene?.layout?.(z);
    }
    for (const s of stops) s.y = s.el.getBoundingClientRect().top + y;
    plan = null;
    ctx.ask();
  }

  // ------------------------------------------------------------ the hour
  // shift: how far the visitor has moved the sun from where it really is
  let shift = 0, shiftTo = 0, plan = null, planned = 0, tinted = null, styled = 0, intro = 0;
  const now = () => (query.has('h') ? +query.get('h') : dubaiHour());
  function pageHour() {
    const start = now() + shift;
    if (!plan || Math.abs(start - planned) > 1 / 60) { plan = sky.schedule(start, stops.map((s) => s.bright)); planned = start; }
    let h = start;
    for (let i = 1; i < stops.length; i++) h += (plan[i] - plan[i - 1]) * (1 - smooth(0.3, 0.96, (stops[i].y - ctx.scroll) / view.h));
    // the foot of the page may never reach the top of the screen, so the day also closes as the scroll runs out
    const end = root.scrollHeight - innerHeight, foot = stops.length > 3 && end > view.h ? smooth(end - view.h * 0.45, end - 4, ctx.scroll) : 0;
    return h + (start + 24 - h) * foot;
  }
  function tint(hour, t) {
    if (tinted !== null && Math.abs(hour - tinted) < 0.004) return;
    tinted = hour;
    sky.set(hour);
    stone.tint(sky.pal);
    if (t - styled > 0.12 || t < styled) { styled = t; dress(); }
    else late ||= setTimeout(() => { late = 0; dress(); }, 140);
  }
  let late = 0;
  function dress() {
    const c = sky.css();
    for (const k in c) root.style.setProperty(k, c[k]);
    panel?.hour();
  }

  // ------------------------------------------------------------ one moment
  let last = 0, lastScroll = scrollY, awake = 1.2;
  const lit = { x: 0.3, y: 0.6 };
  function input(kind, h) {
    ctx.idle = 0;
    awake = 1.2;
    if (kind === 'any') return;
    const z = zones.findLast((q) => q.on && h.cy >= q.top && h.cy < q.bottom);
    if (kind === 'down') h.zone = z;
    h.zone?.scene?.hand?.(kind, h, h.zone);
  }

  /** Move everything on by `dt` seconds. Slow machines get shorter steps than the time that has `real`ly passed. */
  function step(dt, real = dt) {
    const y = scrollY, a = view.aspect;
    // held still, the stone answers to being pressed but not to a hand passing over it
    if (ctx.still) for (const h of hands.all.values()) if (!h.down) { h.px = h.x; h.py = h.y; }
    ctx.scroll = y;
    const gone = (y - lastScroll) / view.h, v = Math.abs(gone) > 0.7 ? 0 : clamp(gone / Math.max(dt, 0.004), -4, 4); // a jump is not a push
    if (y !== lastScroll) { ctx.idle = 0; awake = 1.2; }
    lastScroll = y;
    ctx.idle += dt;
    ctx.speed = v;
    if (!ctx.still) ctx.time += dt;

    // the day: a rush of twenty-four hours to begin with, then the hour the page has reached
    if (intro < INTRO) {
      intro = ctx.still || y > view.h * 0.3 ? INTRO : intro + real;
      if (intro >= INTRO) root.classList.add('settled');
    } else ctx.open += dt;
    const k = clamp(intro / INTRO), rush = (1 - k) ** 3 * (1 + 3 * k * (1 - k));
    if (Math.abs(shiftTo - shift) > 1e-4) shift += (shiftTo - shift) * (1 - Math.exp(-dt * (dragging ? 18 : 3.4)));
    else shift = shiftTo;
    tint(pageHour() - 24 * rush, ctx.time);

    // the light follows the hand, and wanders when there is none
    const lead = [...hands.all.values()].find((h) => !h.gone);
    const near = lead && ctx.idle < 5;
    const aim = near ? [lead.x, lead.y] : [Math.sin(ctx.time * 0.23) * 0.34 * a, 0.56 + 0.2 * Math.sin(ctx.time * 0.17 + 1)];
    const ease = 1 - Math.exp(-dt * (near ? 9 : 1.1));
    lit.x += (aim[0] - lit.x) * ease; lit.y += (aim[1] - lit.y) * ease;
    ctx.light = [lit.x, lit.y, 0.8];

    for (const z of zones) {
      z.top = z.y - y;
      z.bottom = z.last ? Math.max(z.top + z.height, view.h * 4) : z.top + z.height;
      z.on = z.top < view.h + PAD && z.bottom > -PAD;
      // where the sheet's own floor is on the screen; as it leaves it is overtaken by the next, not pushed out
      // (the last sheet has nothing after it, so it keeps in step with its words)
      const slide = z.name === 'slab' ? 0 : 0.45;
      z.base = 1 - (z.top + z.height) / view.h;
      if (!z.last && z.top < 0 && z.height <= view.h * 1.2) z.base = 1 - (z.height + z.top * slide) / view.h;
      if (z.on || Math.abs(z.top) < view.h * 1.6) load(z);
      if (z.on && z.scene) { z.scene.step?.(dt, z); if (z.name === 'keep') keepsake.step(dt, z); }
    }
    const heard = { speed: 0, pan: 0, y: 0.5, grain: ctx.grain, size: ctx.growing, alt: sky.info.alt };
    if (!dragging) for (const h of hands.all.values()) {
      const z = zones.findLast((q) => q.on && h.cy >= q.top && h.cy < q.bottom), wet = z?.scene?.liquid ?? 0;
      const d = Math.hypot(h.x - h.px, h.y - h.py);
      if (wet && d > 1e-5 && d < 0.6) {
        fluid.stir(h.px, h.py, h.x, h.y, dt, (h.touch ? 0.075 : 0.058) * wet);
        visit.stir(d);
        Object.assign(heard, { speed: Math.max(heard.speed, d / dt), pan: h.x / view.aspect, y: h.y });
      }
    }
    ctx.sound?.frame(dt, heard);
    ctx.grain = ctx.growing = 0;
    hands.settle(dt);
    panel.frame();
    const settling = intro < INTRO + 1.5 && !ctx.still;
    if (settling && intro >= INTRO) intro += real;
    const flow = Math.min(dt, 1 / 40), rate = real > 0 ? flow / real : 1;       // it heals in real time, however short the steps
    fluid.step(flow, ctx.time, {
      noise, sway: ctx.still ? [0, 0] : [0, v * 0.5], drift: ctx.still ? 0 : 0.1,
      heal: [9 * rate, (settling ? 0.95 : 2.2) * rate], keep: (sky.sun4[3] > 0.5 ? sky.sun4 : sky.moon4).slice(0, 2),
    });
    visit.live(dt);
  }

  function render() {
    const W = canvas.width, H = canvas.height, px = view.px;
    gl.bindFramebuffer(gl.FRAMEBUFFER, post.scene.fb);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.SCISSOR_TEST);
    const c = lin(sky.pal.ramp[1]);
    gl.clearColor(c[0], c[1], c[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const common = {
      ...stone.uniforms, uNoise: noise, uRes: [W, H], uAspect: view.aspect, uPx: px, uTime: ctx.time % 9000, uLight: ctx.light,
      uSunAt: sky.info.day ? sky.sun4.slice(0, 2) : sky.moon4.slice(0, 2), uPale: 0, uWordOn: 0, uQuiet: [0, 0, 0, 0],
    };
    for (const z of zones) {
      if (!z.on || !z.scene?.ready()) continue;
      const t = z.i ? Math.max(0, z.top - PAD) : 0, b = Math.min(view.h, z.bottom + PAD);
      if (b <= t) continue;
      gl.scissor(0, Math.floor(H - b * px), W, Math.ceil((b - t) * px) + 1);
      common.uSheet = [1 - z.top / view.h, z.i ? 1 : 0, EDGE[z.i % EDGE.length] || 0.03, (z.i % 2 ? 0.012 : -0.014)];
      z.scene.draw(common, z);
    }
    post.finish(ctx.still ? 1 : ctx.time % 100);
  }

  // ------------------------------------------------------------ keeping up
  // If the machine cannot hold the pace, draw fewer pixels. If that does not help, the pace is not ours to fix.
  const pace = { times: [], spent: 0, before: 0, tries: 0, fixed: false };
  function govern(ms) {
    if (pace.fixed || document.hidden) return;
    pace.times.push(ms);
    pace.spent += ms;
    if (pace.times.length < 50 && (pace.spent < 1500 || pace.times.length < 8)) return;
    const mid = pace.times.sort((p, q) => p - q)[pace.times.length >> 1];
    pace.times.length = pace.spent = 0;
    if (mid < 21) { pace.tries = 0; return; }
    if (pace.before && mid > pace.before * 0.93 && ++pace.tries >= 2) { pace.fixed = true; quality = Math.min(1, quality * 1.5); layout(); return; }
    if (quality <= 0.45) { pace.fixed = true; return; }
    pace.before = mid;
    quality = Math.max(0.45, quality * (mid > 34 ? 0.72 : 0.86));
    layout();
  }

  let raf = 0;
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const ms = t - last;
    if (ms < 10.5) return;                    // very fast screens: every other frame is enough
    last = t;
    if (ctx.still) { awake -= ms / 1000; if (awake < 0) return; }
    step(Math.min(ms / 1000, 1 / 24), Math.min(ms / 1000, 0.25));
    render();
    if (ms < 250) govern(ms);
  }
  function run() {
    cancelAnimationFrame(raf);
    if (document.hidden || hot) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  const art = {
    ctx, zones, root, layout,
    /** Put the sun (or moon) where the visitor has dragged it: an absolute hour near the present one. */
    drag(hour) { dragging = true; const base = now(); let d = hour - base; d = ((d + 12) % 24 + 24) % 24 - 12; while (d - shiftTo > 12) d -= 24; while (d - shiftTo < -12) d += 24; shiftTo = d; visit.moved = true; ctx.ask(); },
    drop() { dragging = false; },
    nudge(hours) { shiftTo += hours; visit.moved = true; ctx.ask(); },
    home() { shiftTo = Math.round((shiftTo - 0) / 24) * 24; ctx.ask(); },
    /** The hour at the top of the page: now, unless the visitor has moved the sun. */
    hour: () => now() + shiftTo,
    get shifted() { return Math.abs(shiftTo - Math.round(shiftTo / 24) * 24) > 1 / 90; },
    hold(on) { ctx.still = on; root.classList.toggle('still', on); awake = 1.2; },
  };
  panel = bindPanel(art, signal);
  keepsake = bindKeepsake(art, signal);

  ctx.still = calm.matches || query.has('still');
  calm.addEventListener('change', () => { art.hold(calm.matches); panel.sync(); }, { signal });
  if (ctx.still || scrollY > innerHeight * 0.4 || query.has('nointro')) { intro = INTRO + 2; root.classList.add('settled'); }
  keepsake.show();
  layout();
  new ResizeObserver(() => layout()).observe(document.body);
  addEventListener('resize', layout, { signal });
  document.fonts.ready.then(layout);
  document.addEventListener('visibilitychange', run, { signal });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); root.classList.remove('live'); }, { signal });
  canvas.addEventListener('webglcontextrestored', () => wake(), { signal });
  art.hold(ctx.still);
  await load(zones[0]);
  if (intro < INTRO) fluid.scatter(noise, 1, (visit.seed % 97) / 97);
  step(1 / 60);
  render();
  if (!hot) {                                 // time one frame, so that a slow machine starts with fewer pixels, not a stutter
    const px = new Uint8Array(4), drawn = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    drawn();
    const t = performance.now();
    render();
    drawn();
    const ms = performance.now() - t;
    if (ms > 13) { quality = clamp(Math.sqrt(11 / ms), 0.45, 1); layout(); render(); }
  }
  root.classList.add('live');
  panel.sync();
  run();
  if (keepsake.guest) document.querySelector('[data-keep]').scrollIntoView({ behavior: 'instant', block: 'start' });
  if (hot) window.__art = { ...art, ctx, tick: step, step: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) step(dt); render(); }, load: () => Promise.all(zones.map(load)), input };

  // the pieces further down are prepared once the opening is over, one at a time
  const quiet = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1500 }) : setTimeout(r, 200)));
  await new Promise((r) => setTimeout(r, 4600));
  for (const z of zones) { if (signal.aborted) return true; await quiet(); await load(z); }
  return true;
}

wake().then((ok) => { if (!ok) root.classList.add('no-art'); }, (e) => { console.error(e); root.classList.add('no-art'); root.classList.remove('live'); });
