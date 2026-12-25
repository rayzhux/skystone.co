// Boot and input. Decide how this browser can show the world, load it behind the curtain, then let the scroll drive it.
//
//   live     WebGL2 on a real GPU: the scroll is the camera, the pointer and a long press reach into the scene
//   stills   anything else (no WebGL2, software rendering, reduced motion, data saver): one picture per scene
//
// The home page is the whole film. The other pages are a single shot of it, so everything but the scenes is optional.
//
// Query parameters, for the tools: gpu=any accepts software rendering · tier=high|medium|low sets the amount of detail ·
// t=3.2 holds one moment (clock=12 sets the time things move on their own) · bare leaves only the picture, without grain.
import { createWorld } from './engine.js';
import { direct, heroSpot, titleSpot, printed, WORD_LINES, LENGTH } from './director.js';
import { createTimeline } from './timeline.js';
import { stoneNow, stoneFrom, linkTo, card, give } from './keepsake.js';
import { clamp, lerp, sstep, smooth } from './math.js';

const $ = (s) => document.querySelector(s);
const root = document.documentElement, query = new URLSearchParams(location.search);
const canvas = $('.world-canvas'), curtain = $('.curtain'), words = [$('main'), $('.footer')].filter(Boolean);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const STACKED = matchMedia('(max-aspect-ratio: 19/20), (max-width: 760px) and (min-height: 481px)'); // words under the subject, as in styles.css
const held = query.has('t') ? +query.get('t') : null;
const plain = !root.classList.contains('js'); // the page decided this browser is too old for either: words only
const timeline = createTimeline();
let stone = stoneFrom(location.hash) || stoneNow();
const address = (hash) => { try { history.replaceState(null, '', hash || location.pathname + location.search); } catch { /* a sandboxed frame keeps its own */ } };

// ---------------------------------------------------------------- what follows the sky: page colour, tab icon, theme
const themes = [...document.querySelectorAll('meta[name="theme-color"]')], icon = $('link[rel="icon"]');
let toneKey = '', iconKey = -1;
function wearTheSky(t, sky) {
  root.classList.toggle('is-day', t > 10.55);
  root.classList.toggle('is-named', t > 0.42 && t < 14.6); // the small wordmark steps in while the big one is away
  const c = printed(sky.mid.map((v, i) => lerp(v, sky.zenith[i], 0.5))), key = c.map((v) => v >> 2).join();
  if (key !== toneKey) {
    toneKey = key;
    root.style.backgroundColor = `rgb(${c})`;
    themes.forEach((m) => { m.content = `rgb(${c})`; });
  }
  // the sun rises in the browser tab too
  const step = Math.round((t / LENGTH) * 20);
  if (step === iconKey || !icon) return;
  iconKey = step;
  const k = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), g = k.getContext('2d'), up = step / 20;
  g.beginPath(); if (g.roundRect) g.roundRect(0, 0, 64, 64, 14); else g.rect(0, 0, 64, 64); g.clip();
  g.fillStyle = `rgb(${c})`; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#F2A65E'; g.beginPath(); g.arc(32, lerp(50, 25, up), lerp(9, 13, up), 0, 7); g.fill();
  g.fillStyle = `rgb(${c})`; g.fillRect(0, 48, 64, 16);
  g.fillStyle = t > 10.55 ? '#0B0C10' : '#F4F2EE'; g.fillRect(10, 47, 44, 2.5);
  icon.type = 'image/png';
  icon.href = k.toDataURL();
}

// ---------------------------------------------------------------- stills
const NAMED = [['mid', 0.8], ['full', 1.2], ['wide', 1.6], ['pano', 1.85]];
function showStills() {
  root.classList.remove('is-world', 'is-holding');
  root.classList.add('is-stills');
  removeEventListener('scroll', early);
  curtain.hidden = true;
  document.querySelectorAll('[data-bar], [data-hold], [data-keepsake]').forEach((el) => { el.hidden = true; }); // they work the live film
  words.forEach((el) => { el.style.opacity = ''; });
  timeline.measure();
  const box = $('.world-stills'), shown = new Map();
  let now = '';
  const paint = () => {
    const y = scrollY, s = timeline.sceneAt(y), aspect = innerWidth / innerHeight, named = s.from < 0.4 || s.from > 14.6;
    // the two pictures that carry the name keep all of it in view: more shapes, and never one much wider than the window
    const shape = named ? NAMED.filter(([, a]) => aspect * 1.08 >= a).pop()?.[0] || 'tall' : aspect < 0.62 ? 'tall' : STACKED.matches ? 'mid' : 'wide';
    const id = `${shape}/${s.still}`;
    root.classList.toggle('is-day', s.day);
    root.classList.toggle('is-named', s.from > 0.4 && s.from < 15);
    root.classList.toggle('is-last', s.from >= 15);
    root.style.backgroundColor = s.day ? '#F4F2EE' : '#0B0C10';
    timeline.present(y);
    controls.follow(y);
    if (id === now) return;
    now = id;
    if (!shown.has(id)) {
      const img = new Image();
      img.alt = '';
      img.className = named ? 'is-named' : '';
      img.decoding = 'async';
      img.src = new URL(`../stills/${id}.webp`, import.meta.url).href;
      box.append(img);
      shown.set(id, img);
    }
    const next = shown.get(id);
    const reveal = () => { if (now === id) shown.forEach((im) => im.classList.toggle('is-on', im === next)); };
    if (next.complete) requestAnimationFrame(reveal); else next.onload = reveal;
  };
  let queued = false;
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } };
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', () => { timeline.measure(); ask(); });
  document.fonts?.ready.then(() => { timeline.measure(); ask(); });
  travel.to = (y) => scrollTo(0, y);
  paint();
  root.dataset.ready = 'stills';
}

// ---------------------------------------------------------------- getting about: glides, cuts, and the film playing itself
const travel = {
  fade: 0, playing: false, glide: null, cut: null,
  /** near scenes glide past; far ones cut, through the colour the sky will have there */
  to(y) {
    this.stop();
    const from = scrollY, far = Math.abs(y - from) / timeline.vh;
    if (far < 0.02) return;
    if (far < 1.7) this.glide = { from, to: y, at: 0, dur: 0.7 + far * 0.45 };
    else this.cut = { to: y, at: 0, jumped: false };
  },
  play() { this.stop(); if (scrollY >= timeline.max - 2) this.to(0); this.playing = true; this.y = scrollY; controls.playing(true); },
  stop() { this.glide = null; if (this.playing) { this.playing = false; controls.playing(false); } },
  step(dt, snap) {
    if (this.cut) {
      const c = this.cut;
      c.at += dt;
      if (!c.jumped && c.at >= 0.24) { c.jumped = true; scrollTo(0, c.to); this.y = c.to; snap(); }
      this.fade = c.at < 0.24 ? smooth(c.at / 0.24) : 1 - sstep(0.3, 0.95, c.at);
      if (c.at > 0.95) { this.cut = null; this.fade = 0; }
      words.forEach((el) => { el.style.opacity = this.fade > 0.001 ? (1 - this.fade).toFixed(3) : ''; });
      return;
    }
    if (this.glide) {
      const g = this.glide;
      g.at = Math.min(1, g.at + dt / g.dur);
      scrollTo(0, lerp(g.from, g.to, smooth(g.at)));
      if (g.at >= 1) this.glide = null;
    } else if (this.playing) {
      this.y = Math.min(timeline.max, this.y + dt * timeline.vh * 0.34);
      scrollTo(0, this.y);
      if (this.y >= timeline.max) this.stop();
    }
  },
};
['wheel', 'touchstart', 'keydown'].forEach((e) => addEventListener(e, (ev) => {
  if (e === 'keydown' && (ev.key === 'Tab' || ev.key === 'Shift')) return;
  if (e === 'wheel' || !ev.target.closest?.('.bar')) travel.stop(); // the bar gives its own orders
}, { passive: true }));
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#"]');
  if (!a || e.metaKey || e.ctrlKey || plain) return;
  const id = a.getAttribute('href').slice(1), el = document.getElementById(id), rest = el && timeline.restOf(el);
  if (!rest) return;
  e.preventDefault();
  address(id === 'top' ? '' : `#${id}`);
  travel.to(rest.y);
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
});
// reaching something with the keyboard brings its scene to rest
document.addEventListener('focusin', (e) => {
  if (plain || !e.target.matches?.(':focus-visible') || !e.target.closest('.pin')) return;
  const r = timeline.restOf(e.target);
  if (r && (scrollY < r.scene.a - 2 || scrollY > r.scene.b + 2)) scrollTo(0, r.y);
});

// ---------------------------------------------------------------- the bar: the scroll as a horizon with the sun on it
const controls = (() => {
  const bar = $('[data-bar]'), track = $('[data-track]'), sun = $('[data-sun]'), marks = $('[data-marks]'), play = $('[data-play]'), sound = $('[data-sound]');
  if (!bar) return { show() {}, layout() {}, hush() {}, hear() {}, playing() {}, follow() {} };
  const chapters = [...document.querySelectorAll('.nav-links a')].map((a) => ({ name: a.textContent.trim(), el: document.getElementById(a.hash.slice(1)) }));
  let air = null, score = null, last = -1;
  const layout = () => {
    marks.replaceChildren(...chapters.map((c) => {
      c.at = timeline.restOf(c.el).y / timeline.max;
      const m = document.createElement('span');
      m.style.left = `${(c.at * 100).toFixed(2)}%`;
      m.textContent = c.name;
      return m;
    }));
    last = -1;
  };
  const seek = (x) => { const r = track.getBoundingClientRect(); travel.stop(); scrollTo(0, clamp((x - r.left) / r.width) * timeline.max); };
  track.addEventListener('pointerdown', (e) => { track.setPointerCapture(e.pointerId); seek(e.clientX); });
  track.addEventListener('pointermove', (e) => { if (track.hasPointerCapture(e.pointerId)) seek(e.clientX); });
  track.addEventListener('keydown', (e) => {
    const s = timeline.scenes, i = s.indexOf(timeline.sceneAt(scrollY));
    const j = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, Home: 0, End: s.length - 1 }[e.key];
    if (j === undefined) return;
    e.preventDefault();
    travel.to(timeline.restOf(s[clamp(j, 0, s.length - 1)].el).y);
  });
  play.addEventListener('click', () => (travel.playing ? travel.stop() : travel.play()));
  sound.addEventListener('click', async () => {
    const on = sound.getAttribute('aria-pressed') !== 'true';
    sound.setAttribute('aria-pressed', String(on));
    $('.bar-label').textContent = on ? 'Sound on' : 'Sound off';
    if (!air) { // some browsers only let the click itself start sound, not what loads after it
      air = new (window.AudioContext || window.webkitAudioContext)();
      air.resume();
      score = (await import('./score.js')).createScore(air);
    }
    score?.[sound.getAttribute('aria-pressed') === 'true' ? 'on' : 'off'](); // it may have been pressed again meanwhile
  });
  return {
    show() { bar.hidden = false; layout(); },
    layout,
    hush: (yes) => score?.hush(yes),
    hear: (...a) => score?.follow(...a),
    playing(on) { play.setAttribute('aria-label', on ? 'Pause the film' : 'Play the film'); play.classList.toggle('is-on', on); },
    follow(y) {
      const p = clamp(y / timeline.max);
      if (Math.abs(p - last) < 0.0002) return;
      last = p;
      sun.style.left = `${(p * 100).toFixed(2)}%`;
      const now = chapters.filter((c) => p >= c.at - 0.012).pop();
      track.setAttribute('aria-valuenow', String(Math.round(p * 100)));
      track.setAttribute('aria-valuetext', now ? now.name : 'Start');
      chapters.forEach((c, i) => { marks.children[i]?.classList.toggle('is-now', c === now); });
      document.querySelectorAll('.nav-links a').forEach((a, i) => { if (chapters[i] === now) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    },
  };
})();

// ---------------------------------------------------------------- live
async function goLive() {
  const progress = (p) => curtain.style.setProperty('--p', p.toFixed(3));
  const fonts = ['600 40px Geist', '300 40px Geist'].map((f) => Promise.resolve(document.fonts?.load(f, 'Skystone')).catch(() => {}));
  await Promise.race([Promise.all(fonts), new Promise((r) => { setTimeout(r, 3000); })]);
  const world = await createWorld(canvas, { seed: stone.seed, tier: query.get('tier') || undefined, software: query.get('gpu') === 'any', onProgress: (p) => progress(p * 0.86) });
  const captions = [...document.querySelectorAll('.discipline .caption')], heroFoot = $('.hero-foot'), lastFoot = $('.footer-foot');
  if (captions.length) world.setWords(WORD_LINES);

  // how many crystals there are decides how the sea of them is laid out
  const columns = Math.round(Math.sqrt(world.quality.crystals * 1.55)), cell = 40 / columns / 1.732;
  const pointer = { x: 0, y: 0, push: 0, tx: 0, ty: 0, tpush: 0, seen: 0, ray: null };
  const hold = { on: false, at: 0, v: 0 };
  const view = { stone: world.stone, words: world.words?.info, columns, cell, gate: 0, rise: 0, pointer, hold: 0, fade: 0, fadeCol: [0.043, 0.047, 0.063] };
  let film = { t: 0, v: 0 }, clock = 0, last = 0, opened = 0, sized = [0, 0];

  function fit(force) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (!force && sized[0] === w && sized[1] === h)) return;
    sized = [w, h];
    world.resize(w, h);
    view.aspect = w / h;
    view.stacked = STACKED.matches;
    if (!captions.length) return;
    // the film leaves room at the foot of the frame for whatever the page puts there
    const pin = $('.pin').offsetHeight, bar = parseFloat(getComputedStyle(root).getPropertyValue('--bar')), most = Math.max(...captions.map((c) => c.offsetHeight));
    view.feet = [1 - heroFoot.offsetTop / h, 1 - lastFoot.offsetTop / h, (h - pin + bar + most) / h];
    root.style.setProperty('--stone', `${(heroSpot(view).y * h).toFixed(1)}px`);
    // and the page picks up each discipline where its name in the world leaves off
    captions.forEach((c, i) => {
      const at = titleSpot(i, view);
      c.style.setProperty('--x', `${(at.x * w).toFixed(1)}px`);
      c.style.setProperty('--y', `${(at.y * h).toFixed(1)}px`);
    });
  }
  fit(true);
  timeline.measure();
  controls.show();
  addEventListener('resize', () => { fit(); timeline.measure(); controls.layout(); });
  document.fonts?.ready.then(() => { fit(true); timeline.measure(); controls.layout(); });

  // ---- the pointer leans the camera and parts the crystals; a long press opens the stone
  addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / innerHeight) * 2 - 1;
    pointer.tpush = 1;
    pointer.seen = clock;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer.tpush = 0; });
  let press = null;
  const release = () => { clearTimeout(press?.timer); press = null; hold.on = false; root.classList.remove('is-holding'); };
  const ring = $('[data-touch]'), follow = (e) => { if (ring) ring.style.translate = `${e.clientX}px ${e.clientY}px`; };
  const begin = () => { hold.on = true; root.classList.add('is-holding'); };
  addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('a, button:not([data-hold]), .bar, .nav')) return;
    follow(e);
    press = { x: e.clientX, y: e.clientY, timer: setTimeout(begin, e.target.closest('[data-hold]') ? 0 : 170) };
  });
  addEventListener('pointermove', (e) => {
    if (!press) return;
    if (hold.on) follow(e); else if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 9) release(); // a drag, or a text selection
  }, { passive: true });
  ['pointerup', 'pointercancel', 'blur'].forEach((n) => addEventListener(n, release));
  const holdBtn = $('[data-hold]'), cue = $('[data-cue]');
  if (cue) cue.hidden = false;
  if (holdBtn) {
    holdBtn.hidden = false;
    holdBtn.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); begin(); } });
    holdBtn.addEventListener('keyup', release);
    holdBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---- the stone that belongs to this visit
  const keep = $('[data-keepsake]');
  if (keep) {
    const line = $('[data-stone-line]'), fresh = $('[data-stone-new]');
    const label = () => { line.textContent = `${stone.line} ${stone.name}`; fresh.hidden = !stone.shared; };
    const note = (b, said) => { const was = b.textContent; b.textContent = said; setTimeout(() => { b.textContent = was; }, 2200); };
    const recut = (next) => { stone = next; world.recut(stone.seed); view.stone = world.stone; label(); };
    keep.hidden = false;
    label();
    $('[data-stone-save]').addEventListener('click', async (e) => {
      const picture = world.still((aspect) => direct(1.02, 12, { ...view, aspect, stacked: false, gate: 1, hold: 0, fade: 0, ride: 0, pointer: null, words: null }), 1080, 1350);
      draw();
      await give(await card(picture, stone), stone);
      note(e.target, 'Saved');
    });
    $('[data-stone-link]').addEventListener('click', async (e) => {
      try { await navigator.clipboard.writeText(linkTo(stone)); note(e.target, 'Copied'); } catch { note(e.target, linkTo(stone)); }
    });
    fresh.addEventListener('click', () => { recut(stoneNow()); address(''); });
    addEventListener('hashchange', () => { const next = stoneFrom(location.hash); if (next) recut(next); });
    timeline.measure();
  }

  // ---- frames
  const bare = held !== null && query.has('bare');
  const draw = () => {
    const s = direct(film.t, clock, bare ? { ...view, words: null } : view);
    if (bare) s.look.grain = 0;
    world.render(s);
    return s;
  };
  const snap = () => { film = { t: timeline.timeAt(scrollY), v: 0 }; };

  if (held !== null) { // one moment, for the tools
    root.classList.add('is-held');
    root.classList.toggle('is-bare', bare);
    Object.assign(view, { gate: 1, rise: 1, pointer: null });
    const show = (t, seconds = 12, more = {}) => {
      Object.assign(view, more);
      film.t = t;
      clock = seconds;
      timeline.measure();
      scrollTo(0, timeline.scrollAt(t));
      view.ride = timeline.ride(scrollY);
      wearTheSky(t, draw().sky);
      timeline.present(scrollY);
      controls.follow(scrollY);
    };
    curtain.hidden = true;
    show(held, +(query.get('clock') || 12));
    window.__world = { world, view, direct, timeline, show };
    root.dataset.ready = 'held';
    return;
  }

  // the night opens from a line, like a gate; the day comes up out of its own white
  if (Math.abs(scrollY - placed) < 2) place(); // unless the visitor has moved on by now
  snap();
  const home = film.t, bright = home > 10.5, first = direct(home, 0, view).sky, white = printed(first.mid);
  wearTheSky(home, first);
  if (bright) { view.fadeCol = white.map((v) => v / 255); curtain.style.background = `rgb(${white})`; }

  // draw a few distant moments behind the curtain, so the driver has met everything before the camera moves
  view.gate = 1;
  for (const t of timeline.scenes.length > 1 ? [2.4, 4, 6.1, 7, 11, 13, home] : [home]) {
    film.t = t;
    draw();
    progress(0.86 + 0.14 * clamp((t === home ? 14 : t) / 14));
    await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 60); });
  }
  const anyGpu = query.get('gpu') === 'any', { gl } = world, px = new Uint8Array(4), thirds = [0.1, 0.5, 0.9];
  // a driver that accepts everything and draws nothing can only be caught by looking
  const lit = (x, y) => {
    gl.readPixels(Math.floor(x * gl.drawingBufferWidth), Math.floor(y * gl.drawingBufferHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px[0] + px[1] + px[2] > 6;
  };
  draw();
  if (!thirds.some((x) => thirds.some((y) => lit(x, y)))) throw new Error('nothing was drawn');
  // time one frame, start at a size this machine can keep up with, and leave it to the stills where none will do
  const time = () => {
    const from = performance.now();
    for (let i = 0; i < 2; i++) draw();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return (performance.now() - from) / 2;
  };
  const cost = anyGpu ? 0 : time();
  if (cost > 22) {
    world.scale = clamp(Math.sqrt(16 / cost), 0.5, 1);
    fit(true);
    if (time() > 70) throw new Error('too slow to move');
  }
  view.gate = bright ? 1 : 0;
  view.fade = bright ? 1 : 0;
  snap();

  // keep the picture smooth: when frames run long, draw fewer pixels
  let failed = false;
  const drift = +(timeline.scenes[0].el.dataset.drift || 0);
  let mean = 0, settle = 2.5, drops = 0, strikes = 0;
  const judge = (ms) => {
    if (ms > 160 || document.hidden) return;
    mean = mean ? lerp(mean, ms, 0.05) : ms;
    if (clock < settle) return;
    if (mean > 23 && world.scale > 0.5) {
      // a screen or a battery that asks for thirty a second is no reason to draw fewer pixels: time the picture itself
      if (!anyGpu && time() < 14) { mean = 0; settle = clock + 6; return; }
      world.scale *= 0.86;
      drops++;
    } else if (mean > 60 && !anyGpu) {
      if (++strikes === 4) { failed = true; showStills(); return; } // as small as it gets, and still a slideshow
    } else if (mean < 17.4 && world.scale < 1 && drops < 3 && clock > settle + 8) world.scale /= 0.86; else return;
    fit(true);
    mean = 0;
    settle = clock + 1.5;
  };

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); failed = true; controls.hush(true); showStills(); });
  document.addEventListener('visibilitychange', () => { last = 0; controls.hush(document.hidden); });

  function tick(now) {
    if (failed) return;
    requestAnimationFrame(tick);
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60;
    if (last) judge(now - last);
    last = now;
    clock += dt;
    opened += dt;
    travel.step(dt, snap);

    // film time follows the scroll on a spring, so a wheel click becomes a camera move
    // (the shot of a page that has only one may drift a little by itself)
    const target = timeline.timeAt(scrollY) + drift * Math.sin(clock * 0.4), n = Math.ceil(dt / 0.012), w = 6.4;
    for (let i = 0; i < n; i++) { film.v += (w * w * (target - film.t) - 2 * w * film.v) * (dt / n); film.t += film.v * (dt / n); }
    if (Math.abs(target - film.t) < 1e-5 && Math.abs(film.v) < 1e-4) { film.t = target; film.v = 0; }
    film.t = clamp(film.t, 0, LENGTH);

    if (clock - pointer.seen > 2.2) pointer.tpush = 0;
    const soft = 1 - Math.exp(-dt * 4.5);
    pointer.x += (pointer.tx - pointer.x) * soft;
    pointer.y += (pointer.ty - pointer.y) * soft;
    pointer.push += (pointer.tpush * (hold.on ? 2 : 1) - pointer.push) * (1 - Math.exp(-dt * 3));
    hold.v += ((hold.on ? 1 : 0) - hold.v) * (1 - Math.exp(-dt * (hold.on ? 2.4 : 3.6)));
    pointer.ray = world.ray(pointer.x * 0.5 + 0.5, pointer.y * 0.5 + 0.5);
    view.hold = hold.v;
    view.gate = bright ? 1 : smooth(clamp((opened - 0.15) / 1.9));
    view.rise = clamp((opened - 0.55) / 2.1);
    view.fade = Math.max(travel.fade, bright ? 1 - smooth(clamp((opened - 0.1) / 1.4)) : 0);
    view.ride = timeline.ride(scrollY);

    const s = draw();
    view.fadeCol = printed(s.sky.mid).map((v) => v / 255);
    wearTheSky(film.t, s.sky);
    timeline.present(scrollY);
    controls.follow(scrollY);
    controls.hear(film.t, film.v, hold.v);
    if (opened < 0.2) curtain.hidden = true;
  }
  root.dataset.ready = 'live';
  removeEventListener('scroll', early);
  requestAnimationFrame(tick);
}

// ---------------------------------------------------------------- start
let placed = 0;
/** go to the scene the address names */
function place() {
  const el = location.hash.length > 1 && !stoneFrom(location.hash) && document.getElementById(location.hash.slice(1));
  if (el) scrollTo(0, timeline.restOf(el)?.y || 0);
  placed = scrollY;
}
/** until there is a picture the words already stand where they will, over a plain sky of about the right colour */
function early() {
  const s = timeline.sceneAt(scrollY);
  root.classList.toggle('is-day', s.day);
  root.classList.toggle('is-named', s.from > 0.4 && s.from < 15);
  curtain.style.background = s.day ? 'var(--paper)' : '';
  timeline.present(scrollY);
}
function start() {
  try { history.scrollRestoration = 'manual'; } catch { /* sandboxed */ }
  const still = held === null && (reduce.matches || navigator.connection?.saveData);
  root.classList.toggle('is-world', !still);
  root.classList.toggle('is-stills', Boolean(still));
  timeline.measure();
  place();
  early();
  addEventListener('scroll', early, { passive: true });
  if (still) showStills();
  else goLive().catch((e) => { console.warn('The live world is not available here:', e.message); showStills(); });
}
if (!plain) start();
