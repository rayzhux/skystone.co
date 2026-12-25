// Runs the live edition. The page is a stack of scenes along the scroll; one clock and one eased scroll position drive
// all of them. The real text stays in the document. The stage draws the big words, and moves the text that sits on them.
import { Stage } from './stage.js';
import { Dot } from './dot.js';
import { Pointer } from './pointer.js';
import { clamp, rgb, css } from './math.js';
import { here, palette } from './daylight.js';
import { hero } from './scenes/hero.js';
import { headline, lede, terms, facts } from './scenes/practice.js';
import { services, LENGTH as SERVICES } from './scenes/services.js';
import { process, LENGTH as PROCESS } from './scenes/process.js';
import { clients, LENGTH as CLIENTS } from './scenes/clients.js';
import { contact, end, CONTACT, END } from './scenes/contact.js';

/** The page's colours, from the top of the sky down to the ground. */
export const INK = {
  sky: rgb('#a9d6ff'), sea: rgb('#1f4fff'), sun: rgb('#ff5a1f'), sand: rgb('#eccb98'), stone: rgb('#0e0e10'), paper: rgb('#ffffff'),
};

// scene, the section it belongs to, and how long it lasts in screens of scrolling
const SCRIPT = [
  { name: 'hero', in: 'top', make: hero, len: 1.35 },
  { name: 'headline', in: 'practice', make: headline, len: 1.75 },
  { name: 'lede', in: 'practice', make: lede, len: 1.5 },
  { name: 'terms', in: 'practice', make: terms, len: 0.75 },
  { name: 'facts', in: 'practice', make: facts, len: 1.1 },
  { name: 'services', in: 'services', make: services, len: SERVICES },
  { name: 'process', in: 'process', make: process, len: PROCESS },
  { name: 'clients', in: 'clients', make: clients, len: CLIENTS },
  { name: 'contact', in: 'contact', make: contact, len: CONTACT },
  { name: 'end', in: 'end', make: end, len: END },
];

const root = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const canvas = $('.stage'), theme = $('meta[name="theme-color"]');
const query = new URLSearchParams(location.search);

if (root.classList.contains('live')) {
  try {
    start();
  } catch (e) {
    console.warn('[type]', e?.message || e);
    still();
  }
} else {
  window.__skystone = { ready: true, live: false };
}

/** Falls back to the still edition. */
function still() {
  root.classList.remove('live');
  $$('.slide').forEach((el) => el.removeAttribute('style'));
  $$('.scene').forEach((el) => el.style.removeProperty('height'));
  window.__skystone = { ready: true, live: false };
}

function start() {
  const stage = new Stage(canvas);
  const pointer = new Pointer();
  const dot = new Dot();

  const shown = new Map();
  const k = {
    stage, pointer, dot, INK, $, $$,
    W: 1, H: 1, VH: 1, N: 72, M: 16, G: 8, R: 10, pad: 32, portrait: false,
    time: 0, now: 0, dt: 0, S: 0, speed: 0,
    marks: {}, // places scenes hand on to each other
    sky: palette(here().height),
    sound: null, // set by the sound button
    snap: false, // true for the frame after a jump: go straight to the end state
    /** Places a piece of real text: opacity and an offset in px. Hidden text stays readable to assistive tech. */
    show(el, a, x = 0, y = 0) {
      const s = shown.get(el) || {};
      a = a < 0.004 ? 0 : a > 0.996 ? 1 : +a.toFixed(3);
      if (s.a !== a) { el.style.opacity = a; if ((a > 0.5) !== s.on) { s.on = a > 0.5; el.classList.toggle('on', s.on); } }
      if (a > 0 && (Math.abs((s.x ?? 1e9) - x) > 0.05 || Math.abs((s.y ?? 1e9) - y) > 0.05)) {
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        s.x = x; s.y = y;
      }
      s.a = a;
      s.at = k.now;
      shown.set(el, s);
    },
    /** Colour of the navigation and of the text that sits on the stage, and the colour they are on. */
    ink(c, on) { k.navInk = c; k.under = on; },
  };

  const scenes = SCRIPT.map((s) => ({ ...s, el: document.getElementById(s.in) }));
  scenes.forEach((s) => { Object.assign(s, s.make(k)); });

  let scale = 1, slow = 0, frames = 0, seen = 0;
  function pickScale() {
    const dpr = window.devicePixelRatio || 1;
    scale = Math.min(dpr < 1.5 ? 1.5 : dpr, 2);
    // cap the pixel count: large flat shapes do not need every pixel of a 5K screen
    scale = Math.min(scale, Math.sqrt(9.5e6 / (k.W * k.VH)));
  }

  function measure() {
    const probe = canvas.getBoundingClientRect();
    k.W = root.clientWidth;
    k.H = window.innerHeight;
    k.VH = Math.max(probe.height, k.H); // the tall viewport: phones keep one length of scroll while their bars move
    k.portrait = k.W / k.H < 0.86;
    const nav = $('.nav');
    k.N = nav.offsetHeight;
    k.M = clamp(k.W * 0.0125, 10, 22);
    k.G = clamp(k.W * 0.0062, 3, 11);
    k.R = clamp(k.W * 0.0085, 6, 14);
    k.pad = parseFloat(getComputedStyle(nav).paddingLeft);
    let y = 0;
    const heights = new Map();
    for (const s of scenes) {
      s.y0 = y;
      s.y1 = y += s.len * k.VH;
      heights.set(s.el, (heights.get(s.el) || 0) + s.len * k.VH);
    }
    k.end = y;
    const last = scenes[scenes.length - 1].el;
    for (const [el, h] of heights) el.style.height = `${Math.round(h + (el === last ? k.H : 0))}px`;
    for (const s of scenes) s.size?.();
  }

  function resize() {
    measure();
    pickScale();
    seen = k.now;
  }

  // ---------------------------------------------------------------- the loop
  let last = 0, current = null, odd = false;
  function frame(now) {
    requestAnimationFrame(frame);
    // when nobody has touched the page for a while it saves power: half the frames, and in the end none
    if (k.S !== clamp(window.scrollY, 0, k.end) || pointer.active || document.activeElement?.id === 'first-line') seen = now;
    const away = now - seen;
    if (away > 180000 || (away > 25000 && (odd = !odd))) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    advance(now, dt);
  }

  function advance(now, dt) {
    k.now = now;
    k.dt = dt;
    k.time += dt;
    pointer.frame(dt, now);

    const y = clamp(window.scrollY, 0, k.end), was = k.S;
    k.S = k.snap ? y : k.S + (y - k.S) * (1 - Math.exp(-dt * 9.5));
    if (Math.abs(y - k.S) < 0.05) k.S = y;
    const speed = dt ? (k.S - was) / dt : 0;
    k.jolt = clamp((speed - k.speed) / Math.max(dt, 0.001), -60000, 60000);
    k.speed += (speed - k.speed) * 0.5;

    let s = scenes[scenes.length - 1];
    for (const q of scenes) if (k.S < q.y1) { s = q; break; }
    if (s !== current) {
      const from = current;
      current = s;
      from?.leave?.(s);
      s.enter?.(from ? Math.sign(scenes.indexOf(s) - scenes.indexOf(from)) : 0);
      if (from?.in !== s.in) for (const a of links) if (a.hash === `#${s.in}`) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    }
    const p = clamp((k.S - s.y0) / (s.y1 - s.y0));

    stage.resize(k.W, k.VH, scale); // changing size empties the canvas, so it is done right before drawing
    stage.begin();
    k.stop = INK.sun;
    s.frame(p, dt);
    dot.step(dt);
    if (!s.ownDot) dot.draw(stage, k.dotInk || INK.sun);
    stage.end();
    // text that no scene asked for this frame steps back
    for (const [el, q] of shown) if (q.at !== k.now && q.a) k.show(el, 0);
    k.snap = false;

    if (k.navInk !== k.navWas) {
      k.navWas = k.navInk;
      root.style.setProperty('--on', css(k.navInk));
    }
    if (k.under !== k.underWas) { k.underWas = k.under; theme.content = `#${[k.under, k.under >>> 8, k.under >>> 16].map((c) => (c & 255).toString(16).padStart(2, '0')).join('')}`; }
    if (pointer.cursor !== k.cursorWas) { k.cursorWas = pointer.cursor; root.style.cursor = pointer.cursor; }
    if (k.stop !== k.stopWas) { k.stopWas = k.stop; root.style.setProperty('--stop', css(k.stop)); }
    watch(dt);
  }

  // hold the frame rate: give up resolution, never motion
  function watch(dt) {
    if (++frames < 40) return;
    slow = dt > 1 / 42 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 24 && scale > 0.8) {
      scale = Math.max(0.75, scale * 0.8);
      slow = 0;
      frames = 0;
    }
  }

  // ---------------------------------------------------------------- going places
  const links = $$('.nav-links a');
  const spot = (name, p) => { const s = scenes.find((q) => q.name === name); return s.y0 + (s.y1 - s.y0) * p; };
  /** Where a section is at rest: the moment its link leads to. */
  const rest = (id) => { const s = scenes.find((q) => q.in === id); return s ? spot(s.name, s.rest || 0) : 0; };
  k.spot = spot;

  function jump(y) {
    window.scrollTo({ top: y, behavior: 'instant' });
    k.snap = true;
    k.S = clamp(y, 0, k.end);
  }
  k.jump = jump;

  // the keyboard can reach things whose scene is not on: go to them
  document.addEventListener('focusin', (e) => {
    const slide = e.target.closest?.('.slide'), scene = e.target.closest?.('.scene');
    if (slide && scene && !slide.classList.contains('on')) jump(rest(scene.id));
  });

  addEventListener('resize', resize);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); still(); });
  setInterval(() => { k.sky = palette(here().height); }, 30000);

  // the page is laid out by script, so its place in it is remembered by script too
  history.scrollRestoration = 'manual';
  const PLACE = 'skystone-place';
  addEventListener('pagehide', () => { try { sessionStorage.setItem(PLACE, String(k.S / k.VH)); } catch { /* it opens at the top */ } });
  resize();
  document.fonts?.ready.then(resize);
  const how = performance.getEntriesByType?.('navigation')[0]?.type;
  let place = 0;
  try { place = +sessionStorage.getItem(PLACE) || 0; } catch { /* it opens at the top */ }
  if (location.hash.length > 1 && document.getElementById(location.hash.slice(1))) jump(rest(location.hash.slice(1)));
  else if (place && (how === 'reload' || how === 'back_forward')) jump(place * k.VH);

  if (!query.has('hold')) requestAnimationFrame(frame);

  window.__skystone = {
    ready: true, live: true, kit: k,
    /** Goes to a section. */
    visit(id) { jump(rest(id)); },
    /** The next visit to the top starts with the question again. */
    again() { scenes[0].again(); },
    // for the checks: step the page frame by frame, and go to any moment of it
    scenes: () => scenes.map((s) => s.name),
    go(name, p = 0) { jump(spot(name, p)); },
    run(seconds, fps = 60) { for (let i = 0; i < seconds * fps; i++) advance(k.now + 1000 / fps, 1 / fps); },
  };
}
