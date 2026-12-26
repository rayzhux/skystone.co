// One canvas behind the page draws the floor, the slabs that stand on it and the light that comes through them. All
// the words are in the page itself; without the canvas the site reads the same, with still pictures of the stone.
import { createContext } from './gl.js';
import { createNoise } from './noise.js';
import { createCore } from './core.js';
import { createSlabs } from './slabs.js';
import { createFloor } from './floor.js';
import { createFluid } from './fluid.js';
import { createPlaces, smooth } from './places.js';
import { sunAt, paletteAt, dubaiHour, clock, css } from './sky.js';

const FULL = { dpr: 2, pixels: 3.4e6 }, LIGHT = { dpr: 2, pixels: 1.5e6 };
const PAGE = [0.9647, 0.9647, 0.956];          // --page, #fbfbfa, in linear light
const OPENING = 2.6;                        // seconds in which the morning goes by before the page settles on now

const root = document.documentElement;
const canvas = document.getElementById('stone');
const query = new URLSearchParams(location.search);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const calmly = query.has('still') ? { matches: true, addEventListener() {} } : matchMedia('(prefers-reduced-motion: reduce)');
let life = null;

function wake() {
  life?.abort();
  life = new AbortController();
  const { signal } = life;
  const gl = createContext(canvas);
  if (!gl) return false;
  const stepped = query.has('stepped');     // tools drive the clock themselves
  const small = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;
  const tier = small ? LIGHT : FULL;

  const noise = createNoise(gl), core = createCore(gl), slabs = createSlabs(gl), floor = createFloor(gl), fluid = createFluid(gl), places = createPlaces();
  core.cut(query.has('seed') ? +query.get('seed') : 7);
  const now = { w: 1, vh: 1, tall: 1, pad: 0, dt: 0, time: 0, intro: 0, calm: calmly.matches, sun: [0, 0], ray: [0, 0.6, 0.05], eye: [0, 0], hour: query.has('h') ? +query.get('h') : null, snap: (x) => Math.round(x * scale) / scale };

  // ------------------------------------------------------------ size
  const probe = Object.assign(document.createElement('div'), { style: 'position:fixed;top:0;height:100lvh;visibility:hidden;pointer-events:none' });
  document.body.append(probe);
  signal.addEventListener('abort', () => probe.remove());
  const stops = ['practice', 'services', 'process', 'clients', 'contact'].map((id) => document.getElementById(id)).filter(Boolean);
  let quality = 1, scale = 1, spare = 0, marks = [], pixels = [1, 1];
  function layout() {
    now.w = root.clientWidth;
    now.vh = probe.offsetHeight || innerHeight;
    now.pad = spare = Math.round(Math.min(130, now.vh * 0.13));      // drawn past the screen, above and below
    now.tall = now.vh + spare * 2;
    scale = Math.min(devicePixelRatio || 1, tier.dpr, Math.sqrt(tier.pixels / (now.w * now.tall))) * quality;
    pixels = [Math.round(now.w * scale), Math.round(now.tall * scale)];
    canvas.style.height = `${now.tall}px`;
    fluid.resize(now.w / now.tall);
    marks = stops.map((el) => el.getBoundingClientRect().top + scrollY);
    awake = 1;
  }

  // ------------------------------------------------------------ the hour
  // At the top of the page it is now, in Dubai. Further down it is later, and the page always ends as the sun goes down.
  const PACE = [0.10, 0.30, 0.46, 0.78, 1];
  const start = () => now.hour ?? dubaiHour();
  function hourAt(y) {
    const h = start(), dusk = sunAt(12).sunset - 0.28;
    let end = dusk;
    while (end - h < 0.1) end += 24;
    let p = 0, y0 = 0, p0 = 0;
    for (let i = 0; i < marks.length; i++) {
      const y1 = Math.max(y0 + 1, marks[i] - now.vh * 0.25);
      if (y < y1) { p = mix(p0, PACE[i], clamp((y - y0) / (y1 - y0))); break; }
      p = PACE[i]; y0 = y1; p0 = PACE[i];
    }
    return h + (end - h) * p;
  }
  let tinted = null, dressed = -1;
  function light(hour) {
    const s = sunAt(((hour % 24) + 24) % 24);
    // it crosses the wall by day from one side to the other, and at night a lamp is carried slowly back
    const x = s.day ? -0.42 + 0.84 * s.across : 0.42 - 0.84 * s.across, day = smooth(-6, 3, s.alt);
    now.sun = [x, -0.03 + 0.045 * day * Math.sin(Math.PI * clamp(s.day ? s.across : 0))];      // half below the foot: a rising, not an eye
    // seen from a room that faces south, on a floor drawn at half its depth
    const alt = Math.max(s.alt, 12) * (Math.PI / 180), az = clamp(s.azimuth - 180, -66, 66) * (Math.PI / 180);
    const down = clamp(0.5 / Math.tan(alt), 0.56, 0.86), side = clamp((0.5 * Math.tan(az)) / Math.tan(alt), -1.05, 1.05);
    now.room = mix(0.42, 1, day);
    now.ray = [mix((x / 0.42) * 0.7, side, day) + lean.x * 0.07, mix(0.62, down, day) + lean.y * 0.025, mix(0.085, 0.045, day)];
    if (tinted !== null && Math.abs(hour - tinted) < 0.01) return;
    tinted = hour;
    now.pal = paletteAt(s);
    core.tint(now.pal);
    if (Math.abs(now.time - dressed) > 0.12) { dressed = now.time; root.style.setProperty('--sun', css(now.pal.rim)); root.style.setProperty('--metal', css(now.pal.metal)); }
  }
  const note = document.querySelector('[data-hour]');
  function say() {
    if (!note || root.classList.contains('no-stone')) return;
    const h = start(), s = sunAt(h);
    const time = `over Dubai, <b>${clock(h)}</b>`;
    note.innerHTML = s.day ? `Lit by the sun ${time}` : s.alt > -6 ? `${s.rising ? 'Dawn' : 'Dusk'} ${time}` : `Night ${time}. Lit from inside.`;
    note.hidden = false;
  }

  // ------------------------------------------------------------ the visitor
  const lean = { x: 0, y: 0, tx: 0, ty: 0 }, hand = { x: 0, y: 0, tx: 0, ty: 0, on: 0, to: 0 };
  const path = { x: 0, y: 0, on: false };    // where the hand was at the last step
  let was = null, rolled = 0, at = scrollY, fast = false, count = 0;
  let idle = 0, awake = 1;
  if (matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      lean.tx = (e.clientX / now.w) * 2 - 1; lean.ty = (e.clientY / now.vh) * 2 - 1;
      if (!hand.to && hand.on < 0.02) { hand.x = e.clientX; hand.y = e.clientY; }
      Object.assign(hand, { tx: e.clientX, ty: e.clientY, to: 1 });
      idle = 0; awake = 1;
    }, { passive: true, signal });
    root.addEventListener('pointerleave', () => { hand.to = 0; lean.tx = lean.ty = 0; }, { signal });
  }
  addEventListener('scroll', () => { idle = 0; awake = 1; }, { passive: true, signal });

  // ------------------------------------------------------------ one moment
  function step(dt) {
    now.dt = dt;
    if (!now.calm) now.time += dt;
    idle += dt;
    now.intro = now.calm ? 1 : Math.min(1, now.intro + (dt / OPENING) * (1 + 6 * smooth(0.05, 0.6, scrollY / now.vh)));      // whoever is in a hurry does not wait for it
    const e = 1 - Math.exp(-dt * 5), f = 1 - Math.exp(-dt * 9);
    if (now.calm) { lean.x = lean.y = 0; hand.on = 0; }
    else {
      lean.x += (lean.tx - lean.x) * e; lean.y += (lean.ty - lean.y) * e;
      hand.x += (hand.tx - hand.x) * f; hand.y += (hand.ty - hand.y) * f; hand.on += (hand.to - hand.on) * e;
    }
    // By the time this is on the screen the page has scrolled on, so more is drawn on the side it is going to. When it
    // goes too fast for that, the canvas keeps to the screen instead: nobody sees the stone slip, but a bare strip shows.
    const jump = scrollY - at, lead = Math.round(jump * 1.3);
    at = scrollY;
    fast = Math.abs(lead) > spare * 0.85;
    now.pad = fast ? spare : spare - lead;
    now.eye = [now.w * (0.5 + 0.10 * lean.x), now.pad + now.vh * (0.5 + 0.08 * lean.y)];
    light(hourAt(Math.max(0, scrollY)) - (1 - now.intro) ** 3 * 5.5);
    count = places.lay(now, hand);
    if (!now.calm) give(dt, jump);
  }
  // the stone gives under a hand, sways as the page rolls, and is carried along by the slab it is in
  function give(dt, jump) {
    const slab = places.main, tall = now.tall;
    rolled += ((Math.abs(jump) < now.vh ? clamp(jump / now.vh / Math.max(dt, 1 / 120), -3, 3) : 0) - rolled) * (1 - Math.exp(-dt * 9));
    const shift = slab && was?.id === slab.id ? [(slab.x - was.x) / tall, (was.y - slab.y) / tall] : [0, 0];
    was = slab && { ...slab };
    const { tx: x, ty: y } = hand, uv = (x, y) => [x / tall, 1 - (y + now.pad) / tall];
    if (hand.to && path.on && places.touched && (x !== path.x || y !== path.y)) fluid.push(...uv(path.x, path.y), ...uv(x, y), dt);
    Object.assign(path, { x, y, on: !!hand.to });
    fluid.step(Math.min(dt, 1 / 30), { shift, sway: [0, -0.16 * rolled] });
  }
  function render() {
    const top = scrollY - now.pad, n = count;
    const u = {
      ...noise, ...core.uniforms, ...fluid.uniforms(), uTime: now.time % 9000, uPx: scale, uView: [now.w, now.tall], uMiddle: now.eye, uTall: now.vh, uRoom: now.room,
      uLean: [lean.x, lean.y], uHand: [hand.x, hand.y + now.pad, 150, 0.34 * hand.on],
    };
    // a canvas goes blank when its size is set, so that waits until there is something to draw on it at once
    if (canvas.width !== pixels[0] || canvas.height !== pixels[1]) [canvas.width, canvas.height] = pixels;
    if (n) slabs.begin(u, places.data, n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    floor.draw({ uGlass: slabs.glass, uRects: places.rects, uFeet: places.feet, uThrow: places.thrown, uCount: n, uView: [now.w, now.tall], uRay: now.ray, uPage: PAGE });
    if (n) slabs.draw(u, n, places.turned);
    // between two frames of ours the browser scrolls on. The canvas goes along with the words the slabs belong to, or
    // stays with the screen while the wall does, so neither is ever seen to slip.
    const held = places.held || fast;
    canvas.classList.toggle('held', held);
    canvas.style.transform = `translate3d(0, ${held ? -now.pad : top}px, 0)`;
    root.classList.toggle('away', scrollY > now.vh * 0.3 || now.intro < 0.8);
    return n;
  }

  // ------------------------------------------------------------ keeping up
  // If the machine cannot hold the pace, draw fewer pixels. If that does not help, the pace is not ours to fix.
  const pace = { times: [], spent: 0, before: 0, tries: 0, fixed: false };
  function govern(ms) {
    if (pace.fixed || document.hidden) return;
    pace.times.push(ms);
    pace.spent += ms;
    if (pace.times.length < 45 && (pace.spent < 1500 || pace.times.length < 8)) return;
    const mid = pace.times.sort((p, q) => p - q)[pace.times.length >> 1];
    pace.times.length = pace.spent = 0;
    if (mid < 21) { pace.tries = 0; return; }
    if (pace.before && mid > pace.before * 0.93 && ++pace.tries >= 2) { pace.fixed = true; quality = Math.min(1, quality * 1.4); layout(); return; }
    if (quality <= 0.45) { pace.fixed = true; return; }
    pace.before = mid;
    quality = Math.max(0.45, quality * (mid > 34 ? 0.72 : 0.86));
    layout();
  }

  let raf = 0, last = 0, seen = 1;
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const ms = t - last;
    if (ms < 10.5) return;                                   // very fast screens: every other frame is enough
    if (idle > 5 && now.intro >= 1 && ms < 30) return;       // nobody is moving: the stone creeps, half the frames will do
    last = t;
    if (now.calm || !seen) { awake -= ms / 1000; if (awake < 0) return; }
    step(Math.min(ms / 1000, 1 / 20));
    seen = render();
    if (ms < 250 && idle < 5) govern(ms);
  }
  function run() {
    cancelAnimationFrame(raf);
    if (document.hidden || stepped || !begun) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  if (now.calm || scrollY > innerHeight * 0.5 || query.has('nointro')) now.intro = 1;
  layout();
  const saying = setInterval(say, 15000);
  signal.addEventListener('abort', () => clearInterval(saying));
  const sizes = new ResizeObserver(layout);
  sizes.observe(document.body);
  signal.addEventListener('abort', () => sizes.disconnect());
  addEventListener('resize', layout, { signal });
  document.fonts?.ready.then(layout);
  calmly.addEventListener('change', () => { now.calm = calmly.matches; now.intro = 1; awake = 1; }, { signal });
  document.addEventListener('visibilitychange', run, { signal });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); picture(); }, { signal });
  canvas.addEventListener('webglcontextrestored', () => wake(), { signal });
  // Most drivers have the stone ready before the page has been read. Where one needs seconds, pictures stand in, and
  // the live stone then takes their place without an entrance.
  let begun = false;
  const asked = performance.now();
  function begin() {
    if (signal.aborted || gl.isContextLost()) return;
    try {
      if (!slabs.ready()) {
        if (performance.now() - asked > 1200) { root.classList.add('waiting'); now.intro = 1; }
        requestAnimationFrame(begin);
        return;
      }
      begun = true;
      step(1 / 60);
      render();
    } catch (e) { console.error(e); picture(); return; }
    root.classList.remove('no-stone', 'waiting');
    root.classList.add('live');
    say();
    run();
    if (stepped) expose();
  }
  const expose = () => { window.__stone = { now, places, core, fluid, hand, lean, layout, tick: step, render, step: (k = 1, dt = 1 / 60) => { for (let i = 0; i < k; i++) step(dt); return render(); } }; };
  begin();
  return true;
}

function picture() {
  root.classList.remove('live', 'waiting');
  root.classList.add('no-stone');
  document.querySelector('[data-hour]')?.setAttribute('hidden', '');      // a picture does not know the time
}
try { if (!wake()) picture(); } catch (e) { console.error(e); picture(); }
