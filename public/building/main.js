// The building behind the page. One canvas, glued to the page, draws the stone wall that the words stand on, the rooms
// cut into it, and the sunlight on both. Scrolling moves the sun from sunrise to dusk; the pointer nudges it.
//
// The page tells this file where things are:
//   data-wall-top            the top edge of the wall; above it is open sky
//   data-room="hall"         a room, seen through this element (data-focus="x y" says what to keep when it is cropped)
//   data-carve               text to cut into the stone
//   data-cast                an area whose data-block elements stand out of the wall and throw shadows (data-block="34 17" is
//                            how far, on large screens and on small ones)
//   data-wing="right .4 .7"  a wing of the building beyond that edge of the page, as tall as this element: how far it
//                            stands out (as a share of the page's width) and how dark its shadow is; three more
//                            numbers for phones, the last being the share of the element's height it covers
//   data-dial                the sundial, with one data-hour element for each stage
//   data-dark                the dark stone the building stands on
//   data-sun="8.3"           the solar time when this element is in the middle of the window ("9.4@-.3 14.6@.3" for more)
import { context, program, texture, bind, fullscreen } from './gl.js';
import { VIEW, SKY, FILM } from './glsl.js';
import { lightAt, awayAt } from './sun.js';
import { limestone } from './stone.js';
import { loadRoom, forget } from './room.js';
import { makeWall } from './wall.js';
import { makeWater } from './water.js';
import { makeCarver } from './carve.js';
import { makeRod, HOURS } from './dial.js';
import { measure, ringPath } from './shapes.js';

const root = document.documentElement, canvas = document.querySelector('.building'), q = new URLSearchParams(location.search);
const LIGHTS = new URL('../light/', import.meta.url).href;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, ease = (x) => 1 - (1 - x) ** 3, smooth = (x) => x * x * (3 - 2 * x);
const $$ = (s) => [...document.querySelectorAll(s)], shown = (e) => e.offsetParent !== null;

// colours of the stones, as light (linear)
const STONE = [.775, .735, .665], SUN = [.90, .34, .085], FLOOR = [.62, .585, .525], BRONZE = [.32, .20, .105], DARK = [.0135, .0165, .0235], FINE = [.835, .800, .735];
const FACE = { stone: STONE, sun: SUN, fine: FINE, dark: DARK, bronze: BRONZE };
const INK = [.072, .062, .054, .40, .125, .024];
const BASE = [STONE, SUN, FLOOR, BRONZE, DARK, FINE].flat();
const MOST_PIXELS = 9.6e6;

const S = { vw: root.clientWidth, vh: innerHeight, t: 8.2, goal: 8.2, eye: [0, 0], lean: 0, look: [0, 0], quality: 1, scale: 1, clock: 0, wallTop: 0, path: [], pick: null, dawn: 1, wait: 0, rooms: [], cuts: [], blocks: [], wings: [], dial: null, locked: q.has('hour') ? +q.get('hour') : null };
let gl, sky, grain, wall, water, carver, rod, alive = false, raf = 0, last = 0, running = false;

// ---------------------------------------------------------------- the name: a distance field for its shadows
async function nameShape(g, d) {
  const k = d.w < 600 ? 3 : 1.5, w = Math.round(d.w * k), h = Math.round(d.h * k);
  const [cut, up] = await Promise.all([d.cut, d.up].map((r) => measure(w, h, (x) => x.fill(ringPath(r, k / 10), 'evenodd'))));
  const both = new Float32Array(w * h * 2); for (let i = 0; i < w * h; i++) { both[i * 2] = cut[i] / k; both[i * 2 + 1] = -up[i] / k; }
  const t = texture(g, { w, h, internal: g.RG16F, format: g.RG, type: g.FLOAT, data: both });
  return (gl_, u) => { bind(gl_, 2, t, u.uShape); gl_.uniform2f(u.uShapeSize, d.w, d.h); gl_.uniform2f(u.uDepth, d.H, d.T); };
}

// ---------------------------------------------------------------- reading the page
const pageBox = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top + scrollY, b.right, b.bottom + scrollY]; };

function measurePage() {
  S.vw = root.clientWidth; S.vh = innerHeight; S.doc = root.scrollHeight; S.m = Math.round(S.vh * .22); S.H = S.vh + 2 * S.m;
  S.full = q.has('dpr') ? +q.get('dpr') : Math.min(devicePixelRatio || 1, 2, Math.sqrt(MOST_PIXELS / (S.vw * S.H)));
  canvas.style.height = `${S.H}px`; size(S.scale);
  const top = document.querySelector('[data-wall-top]'); S.wallTop = top ? top.getBoundingClientRect().top + scrollY : -40;

  for (const r of S.rooms) {
    r.on = shown(r.el); if (!r.on) continue; r.box = pageBox(r.el);
    if (!r.room) continue; const w = r.box[2] - r.box[0], h = r.box[3] - r.box[1], [fx, fy] = r.focus;
    r.s = Math.max(w / r.room.w, h / r.room.h); if (r.free) { r.s = w / r.room.w; r.box[3] = r.box[1] + r.room.h * r.s; }
    r.at = [r.box[0] - (r.room.w * r.s - w) * fx, r.box[1] - (r.free ? 0 : (r.room.h * r.s - h) * fy)];
  }
  S.blocks = $$('[data-cast]').filter(shown).map((el) => {
    const list = [...el.querySelectorAll('[data-block]')].filter(shown).map((b) => {
      const old = b._block || {}, [deep, less = deep] = b.dataset.block.split(' '), rest = +(S.vw < 1000 ? less : deep); return b._block = Object.assign(old, { el: b, box: pageBox(b), rest, tall: old.tall ?? rest, face: FACE[b.dataset.stone || 'stone'], smooth: b.dataset.stone === 'sun' ? 1 : .3, label: b.querySelector('[data-label]') });
    });
    const [x0, y0, x1, y1] = pageBox(el); return { rect: [Math.max(-10, x0 - 60), y0, Math.min(S.vw + 10, x1 + 60), y1], blocks: list };
  });
  S.wings = $$('[data-wing]').filter(shown).map((el) => { const [side, ...n] = el.dataset.wing.split(' '), [out, dark, share = 1] = (S.vw < 760 ? n.slice(2) : n.slice(0, 2)).map(Number), [, y0, , y1] = pageBox(el), x = side === 'right' ? S.vw + 3 : -63; return { y: (y0 + y1) / 2, dark, box: [x, -lerp(y0, y1, share), 0, x + 60, -y0, out * S.vw] }; });
  const dial = $$('[data-dial]').find(shown); S.dial = null;
  if (dial) {
    const b = pageBox(dial), n = $$('[data-hour]').filter(shown).map((e) => { const c = pageBox(e); return (c[0] + c[2]) / 2; });
    const c = (n[3] - n[0]) / 3, L = c * 1.9065; S.dial = { x: (n[0] + n[3]) / 2, y: b[1] + L * .06, L, r: Math.max(2, L * .0078), ball: Math.max(6, L * .027), hours: HOURS, rect: [-10, b[1] - 40, S.vw + 10, b[3]] };
  }
  const darks = $$('[data-dark]').filter(shown).map(pageBox), whole = [-10, S.wallTop, S.vw + 10, S.doc + 400];
  const open = S.rooms.filter((r) => r.on && r.room).map((r) => r.box), areas = [...S.blocks, ...(S.dial ? [{ rect: S.dial.rect, dial: S.dial }] : [])];
  darks.forEach((b) => { b[0] = -10; b[2] = S.vw + 10; if (b[3] > S.doc - 2) b[3] = S.doc + 400; });
  wall.build([{ rect: whole, holes: [...open, ...areas.map((a) => a.rect), ...darks], face: STONE }, ...areas.map((a) => ({ ...a, holes: open, face: STONE })), ...darks.map((rect) => ({ rect, holes: open, face: DARK }))]);

  S.path = $$('[data-sun]').filter(shown).flatMap((el) => { const b = pageBox(el), c = (b[1] + b[3]) / 2; return el.dataset.sun.split(' ').map((p) => { const [t, off = 0] = p.split('@').map(Number); return { y: c + off * S.vh - S.vh / 2, t }; }); });
  S.path.push({ y: 0, t: S.path.find((p) => p.y <= 0)?.t ?? (S.path.length === 1 ? S.path[0].t : 8.2) }); S.path = S.path.filter((p) => p.y >= 0).sort((a, b) => a.y - b.y);
  for (const c of S.cuts) { c.on = shown(c.el); if (c.cut && c.on) { const b = c.el.getBoundingClientRect(), key = keyOf(c.el); if (key !== c.key) { c.stale = true; } else { c.cut.rect[0] = b.left + scrollX + c.cut.off[0]; c.cut.rect[1] = b.top + scrollY + c.cut.off[1]; } } }
  bring();
}
const keyOf = (el) => { const r = document.createRange(); r.selectNodeContents(el); return [getComputedStyle(el).fontSize, ...r.getClientRects()].map((c) => (c.width == null ? c : `${c.width.toFixed(1)},${c.height.toFixed(1)}`)).join(' '); };   // changes when the text wraps differently or its font arrives
function size(k) { S.scale = k; const w = Math.round(S.vw * S.full * k), h = Math.round(S.H * S.full * k); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }

function timeAt(y) {
  const P = S.path; if (!P.length) return 8.4; if (y <= P[0].y) return P[0].t;
  for (let i = 1; i < P.length; i++) if (y <= P[i].y) return lerp(P[i - 1].t, P[i].t, (y - P[i - 1].y) / Math.max(1, P[i].y - P[i - 1].y));
  return P[P.length - 1].t;
}

// ---------------------------------------------------------------- fetching rooms and cutting letters, nearest first
let bringing = false;
async function bring() {
  if (bringing || !alive) return; bringing = true;
  try {
    for (;;) {
      const mid = scrollY + S.vh / 2, far = (b) => Math.max(b[1] - mid, mid - b[3], 0), reach = S.vh * (S.settled ? 2.4 : .75);
      const next = [...S.rooms.filter((r) => r.on && !r.room && !r.failed).map((r) => ({ d: far(r.box), go: () => open(r) })), ...S.cuts.filter((c) => c.on && (!c.cut || c.stale)).map((c) => ({ d: far(pageBox(c.el)) + 40, go: () => carve(c) }))].filter((n) => n.d < reach).sort((a, b) => a.d - b.d)[0];
      if (!next || !alive) break; await next.go();
    }
  } finally { bringing = false; }
}
async function open(r) {
  const file = r.el.dataset.room, kind = file === 'name-tall' ? 'name' : file;
  try { const room = await loadRoom(gl, LIGHTS, file, kind, kind === 'name' ? nameShape : null); while (!room.ready()) await new Promise((f) => setTimeout(f, 12)); r.room = room; r.show = S.open && r.box[1] < scrollY + S.vh && r.box[3] > scrollY ? 0 : 1; measurePage(); wake(); } catch (e) { r.failed = true; console.error(file, e); }
}
async function carve(c) {
  const key = keyOf(c.el), old = c.cut, cut = await carver.cut(c.el); c.stale = false; c.key = key; if (!cut) { c.on = false; return; }
  old?.free(); cut.ink = INK; c.cut = cut; c.el.classList.add('is-cut'); wake();
}

// ---------------------------------------------------------------- one picture
export function picture() {
  const L = lightAt(S.t), sy = scrollY, top = Math.round(clamp(sy - S.m, 0, Math.max(0, S.doc - S.H))), W = canvas.width, HH = canvas.height, dpr = S.full * S.scale;
  const D = 1.18 * Math.max(S.vw, S.vh * 1.05), eye = [S.vw / 2 + S.eye[0], -(sy + S.vh / 2) + S.eye[1], D];
  const l = -eye[0], r = S.vw - eye[0], b = -(top + S.H) - eye[1], t = -top - eye[1], n = 120, f = D + 9000;
  const P = [2 * D / (r - l), 0, 0, 0, 0, 2 * D / (t - b), 0, 0, (r + l) / (r - l), (t + b) / (t - b), -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0];
  const vp = P.slice(); for (let i = 0; i < 4; i++) vp[12 + i] = -P[i] * eye[0] - P[4 + i] * eye[1] - P[8 + i] * eye[2] + P[12 + i];
  const slab = S.slab || [S.vw / Math.max(2, Math.round(S.vw / 300)), Math.max(300, S.vw / 6)], dawn = S.dawn >= 1 ? [-1e7, 1] : [lerp(-S.wallTop + 90, -S.vh - 420, smooth(S.dawn)), lerp(70, 210, S.dawn)];
  const mid = sy + S.vh / 2, wing = S.wings.reduce((a, w) => (!a || Math.abs(w.y - mid) < Math.abs(a.y - mid) ? w : a), null);
  const fr = {
    L, base: BASE,
    uniforms(u) {
      gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uSun, L.dir); gl.uniform3fv(u.uSunC, L.sun); gl.uniform3fv(u.uSkyC, L.sky); gl.uniform3fv(u.uGndC, L.gnd);
      gl.uniform1f(u.uExposure, L.exposure); gl.uniform1f(u.uTime, S.clock); gl.uniform2fv(u.uDawn, dawn); if (u.uWing) { gl.uniform3fv(u.uWing, wing ? wing.box : [0, 0, 0, 0, 0, 0]); gl.uniform1f(u.uWingShade, wing ? wing.dark : 0); } if (u.uBlock) gl.uniform2fv(u.uBlock, slab); if (u.uGrain) bind(gl, 0, grain.tex, u.uGrain);
    },
  };
  const bottom = top + S.H, seen = S.rooms.filter((o) => o.on && o.room && o.box[3] > top && o.box[1] < bottom); seen.forEach((o) => o.room.prepare(L));
  const air = (horizon, flip = 0, near = 1, [low, high] = [L.low, L.high]) => { const u = sky.use(); fr.uniforms(u); gl.uniform3fv(u.uLow, low); gl.uniform3fv(u.uHigh, high); gl.uniform4f(u.uWin, 0, -bottom, S.vw, -top); gl.uniform1f(u.uFlip, flip); gl.uniform1f(u.uHorizon, horizon); gl.uniform1f(u.uNear, near); fullscreen(gl); };
  // the court has no sea behind it: there the sky begins at the far edge of the pool, and the pool finishes the circle
  const pool = seen.find((o) => o.room.d.water); let edge = 0;
  if (pool) {
    const y = -(pool.at[1] + pool.room.d.water * pool.s); edge = eye[1] + (y - eye[1]) * D / (D + 2200 * pool.s);
    water.reflect(W, HH, () => { pool.room.draw(fr, pool.at[0], -pool.at[1], pool.s, 1); air(edge, 1); });
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, HH); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
  wall.draw(fr, top, bottom);
  if (S.dial && S.dial.rect[1] < bottom && S.dial.rect[3] > top) rod.draw(fr, S.dial, STONE, SUN);
  for (const o of seen) {   // a room is only ever seen through its own opening
    if (o.free) { o.room.draw(fr, o.at[0], -o.at[1], o.s); continue; }
    const x0 = Math.max(0, Math.floor(o.box[0] * dpr) - 1), x1 = Math.ceil(o.box[2] * dpr) + 1, y1 = Math.ceil((bottom - o.box[1]) * dpr) + 1, y0 = Math.floor((bottom - o.box[3]) * dpr) - 1;
    gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, y0, x1 - x0, y1 - y0); o.room.draw(fr, o.at[0], -o.at[1], o.s);
    if (o === pool) { water.draw(fr, o, (edge + bottom) / S.H - 1.5 / HH); air(edge, 0, .9999); }
    if (o.el.dataset.room === 'stones') air(eye[1], 0, .9999, awayAt(L));
    gl.disable(gl.SCISSOR_TEST);
  }
  air(eye[1]);
  carver.draw(fr, S.cuts.filter((c) => c.on && c.cut && c.cut.rect[1] < bottom && c.cut.rect[1] + c.cut.rect[3] > top).map((c) => c.cut));
  for (const o of seen) if (o.show < 1) wall.veil(fr, o.box, 1 - smooth(o.show), STONE);
  // what is written on a block moves with its face
  for (const a of S.blocks) for (const k of a.blocks) if (k.label && k.box[3] > top && k.box[1] < bottom) { const m = D / (D - k.tall) - 1; k.label.style.transform = `translate(${Math.round(((k.box[0] + k.box[2]) / 2 - eye[0]) * m * 2) / 2}px,${Math.round((-(k.box[1] + k.box[3]) / 2 - eye[1]) * -m * 2) / 2}px)`; }
  canvas.style.transform = `translate3d(0,${top}px,0)`; S.pool = !!pool; paintPage(L);
}

// the parts of the page that are not stone take their colour from the light too
let toneKey = '';
function paintPage(L) {
  const lit = Math.max(0, L.dir[2]) * (S.dawn < 1 ? smooth(S.dawn) : 1), c = STONE.map((a, i) => { let y = Math.max(0, a * (L.sky[i] * .5763 + L.gnd[i] * .5 + L.sun[i] * lit) * L.exposure) * 1.16; y = y * (y + .004) / (y + .022); if (y > .6) y = .6 + .4 * (1 - Math.exp(-(y - .6) / .4)); return Math.round(255 * (y > .0031308 ? 1.055 * y ** (1 / 2.4) - .055 : y * 12.92)); }), key = c.join(' ');
  if (key !== toneKey) { toneKey = key; root.style.setProperty('--wall', key); }
  if (S.dial) { const i = HOURS.reduce((a, h, j) => (Math.abs(h - S.t) < Math.abs(HOURS[a] - S.t) ? j : a), 0); if (i !== S.stage) { S.stage = i; $$('[data-stage]').forEach((e) => e.classList.toggle('is-now', +e.dataset.stage === i)); } }
}

// ---------------------------------------------------------------- the day
function wake() { if (!raf && S.open) raf = requestAnimationFrame(tick); }
function tick(now) {
  raf = 0; if (!S.open) return; const gap = now - last, dt = Math.min(.05, gap / 1000 || .016); last = now;
  let moving = false; const go = (from, to, rate, eps) => { const k = to - from; if (Math.abs(k) < eps) return to; moving = true; return from + k * (1 - Math.exp(-dt * rate)); };
  if (S.dawn < 1) { S.wait -= dt; if (S.wait <= 0) S.dawn = Math.min(1, S.dawn + dt / 3.4 * (scrollY > 40 ? 4 : 1)); moving = true; if (S.dawn >= 1) { S.settled = true; bring(); } }
  // near the dial the hours belong to the reading of it: the pointer has less say there
  let say = 1; if (S.dial) { const c = (S.dial.rect[1] + S.dial.rect[3]) / 2 - scrollY - S.vh / 2; say = clamp(Math.abs(c) / S.vh - .35, 0, 1); }
  S.goal = S.pick ?? timeAt(scrollY) - S.look[0] * .62 * say;
  const day = S.dawn < 1 ? lerp(6.9, S.goal, ease(clamp(S.dawn * 1.25 - .25))) : null;
  if (S.locked != null) S.t = S.locked; else if (day != null) S.t = day; else S.t = go(S.t, S.goal, S.pick != null ? 3.2 : 6.5, .0008);
  S.eye[0] = go(S.eye[0], S.look[0] * Math.min(90, S.vw * .06), 5, .05); S.eye[1] = go(S.eye[1], -S.look[1] * Math.min(50, S.vh * .05), 5, .05);
  for (const a of S.blocks) for (const k of a.blocks) k.tall = go(k.tall, k.to ?? k.rest, 14, .03);
  for (const r of S.rooms) if (r.room && r.show < 1) { r.show = Math.min(1, r.show + dt / .7); moving = true; }
  if (S.scrolled) { S.scrolled = false; moving = true; }
  if (S.pool) { S.clock += dt; moving = true; }

  // keep up with the screen: lower the resolution while things move, and draw one full picture when they stop
  if (moving) {
    if (running && !bringing && !q.has('dpr')) keepPace(gap);
    if (!S.open) return;
    if (S.scale !== S.quality) size(S.quality);
    picture(); wake();
  } else if (S.scale !== 1 && !S.pool) { size(1); picture(); } else picture();
  running = moving;
}
// Ten pictures at a time: if they come too slowly, go straight to a resolution that should do. After a long smooth
// stretch try a finer one again, but not for ever: a device that has fallen back three times stays where it is.
// Where even the coarsest is hopeless, the page changes to its still pictures. And where fewer pixels change nothing,
// pixels are not the trouble: a laptop or phone saving power shows 30 pictures a second at most. Then they stay fine.
const pace = []; let smoothRuns = 0, falls = 0, hopeless = 0, late = 25, first = 0;
function keepPace(gap) {
  const n = pace.push(gap); if (n < 10 && !(n > 2 && pace.reduce((a, b) => a + b) > 500)) return;
  const mid = pace.sort((a, b) => a - b)[n >> 1], least = Math.max(.5, .62 / S.full); pace.length = 0;
  if (mid > late) {
    smoothRuns = 0;
    if (S.quality > least) { if (S.quality === 1) first = mid; falls++; S.quality = Math.max(least, S.quality * clamp(Math.sqrt(18 / mid), .4, .9)); }
    else if (mid < 45 && mid > first * .9) { late = 45; falls = 0; S.quality = 1; }
    else if (mid > 120 && ++hopeless > 3 && !q.has('live')) still('speed');
  }
  else if (mid < 19 && S.quality < 1 && falls < 3 && ++smoothRuns > 14) { smoothRuns = 0; S.quality = Math.min(1, S.quality * 1.2); }
}

function listen() {
  addEventListener('scroll', () => { S.scrolled = true; wake(); bring(); }, { passive: true });
  let later = 0; const again = () => { clearTimeout(later); later = setTimeout(() => { if (alive) { measurePage(); S.scrolled = true; wake(); } }, 60); };
  addEventListener('resize', () => { if (S.open && root.clientWidth !== S.vw) { measurePage(); picture(); } again(); }); new ResizeObserver(again).observe(document.body); document.fonts?.ready.then(again); document.fonts?.addEventListener?.('loadingdone', again);
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    addEventListener('pointermove', (e) => { S.look = [clamp(e.clientX / S.vw * 2 - 1, -1, 1), clamp(e.clientY / S.vh * 2 - 1, -1, 1)]; wake(); }, { passive: true });
    root.addEventListener('pointerleave', () => { S.look = [0, 0]; wake(); });
  }
  // on a touch screen, a finger drawn across the name takes the sun with it
  const name = document.querySelector('[data-hold]'); let from = null;
  name?.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') from = e.clientX; });
  addEventListener('pointermove', (e) => { if (from != null) { S.look = [clamp((e.clientX - from) / S.vw * 3, -2.4, 2.4), 0]; wake(); } }, { passive: true });
  ['pointerup', 'pointercancel'].forEach((n) => addEventListener(n, () => { if (from != null) { from = null; S.look = [0, 0]; wake(); } }));
  // the shadow of the dial goes to the stage being read
  $$('[data-stage]').forEach((e) => { const h = HOURS[+e.dataset.stage]; e.addEventListener('pointerenter', (v) => { if (v.pointerType === 'mouse') { S.pick = h; wake(); } }); e.addEventListener('pointerleave', () => { S.pick = null; wake(); }); e.addEventListener('click', () => { S.pick = h; wake(); setTimeout(() => { S.pick = null; wake(); }, 2600); }); });
  // buttons are stones: they come forward when pointed at and give way when pressed
  $$('[data-block]').forEach((e) => { if (!e.matches('a,button')) return; const set = (k) => () => { if (e._block) { e._block.to = k == null ? null : e._block.rest * k; wake(); } }; e.addEventListener('pointerenter', set(1.6)); e.addEventListener('focus', set(1.6)); e.addEventListener('pointerleave', set(null)); e.addEventListener('blur', set(null)); e.addEventListener('pointerdown', set(.3)); e.addEventListener('pointerup', set(1.6)); });
  document.addEventListener('visibilitychange', () => { last = performance.now(); S.scrolled = true; wake(); });
}

function furnish() {
  forget(); grain = limestone(gl, S.vw < 700 ? 1024 : 2048); wall = makeWall(gl); water = makeWater(gl); carver = makeCarver(gl); rod = makeRod(gl);
  sky = program(gl, `${VIEW} out vec2 vPg; uniform vec4 uWin; uniform float uNear; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vPg=mix(uWin.xy,uWin.zw,p); gl_Position=vec4(p*2.-1.,uNear,1.); }`,
    `${VIEW}${SKY}${FILM} in vec2 vPg; out vec4 o; uniform float uFlip, uHorizon; void main(){ vec3 d=normalize(vec3(vPg.x-uEye.x,vPg.y-uHorizon,-uEye.z)); o=vec4(film(skyColour(vec3(d.x,uFlip>.5?abs(d.y):d.y,-d.z))),1.); }`);
}

async function build() {
  furnish(); alive = true;
  S.rooms = $$('[data-room]').map((el) => ({ el, free: el.dataset.room.startsWith('name'), focus: (el.dataset.focus || '.5 .5').split(' ').map(Number), room: null, show: 1 }));
  S.cuts = $$('[data-carve]').map((el) => ({ el, cut: null })); S.settled = false; S.dawn = 1;
  if (![...document.fonts].length && document.readyState !== 'complete') await Promise.race([new Promise((f) => addEventListener('load', f, { once: true })), new Promise((f) => setTimeout(f, 1500))]);
  await Promise.all(['400 40px "Hedvig Letters Serif"', '400 17px Geist', '600 40px Geist'].map((f) => document.fonts?.load(f).catch(() => 0))); while (![grain, wall, carver, rod, water, sky].every((p) => p.ready())) await new Promise((f) => setTimeout(f, 12));
  grain.make(); measurePage();
  const first = S.rooms.find((r) => r.on && r.free); if (first && scrollY < S.vh) await open(first);
  S.t = timeAt(scrollY); if (first && scrollY < 60 && S.locked == null && !q.has('noon')) { S.dawn = 0; S.wait = .8; S.t = 6.9; } else S.settled = true;
  S.open = true; bring(); last = performance.now(); picture(); root.classList.add('built'); setTimeout(() => root.classList.remove('opening'), S.dawn < 1 ? 750 : 0); wake();   // the picture of the last moment before sunrise gives way to the real thing
}

// Without a graphics card (or with a hopelessly slow one), or when less motion is asked for, the page shows still pictures of the same rooms instead.
export function still(why) { alive = S.open = false; root.classList.remove('built', 'opening'); root.classList.add('still'); root.dataset.still = why; canvas.width = canvas.height = 1; $$('.is-cut').forEach((e) => e.classList.remove('is-cut')); $$('[data-label]').forEach((e) => { e.style.transform = ''; }); }

export function start() {
  if (!q.has('live') && matchMedia('(prefers-reduced-motion: reduce)').matches) return still('motion');
  gl = context(canvas, !q.has('live')); if (!gl) return still('graphics');
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); alive = S.open = false; cancelAnimationFrame(raf); raf = 0; root.classList.remove('built'); $$('.is-cut').forEach((x) => x.classList.remove('is-cut')); });
  canvas.addEventListener('webglcontextrestored', () => build().catch(() => still('graphics')));
  listen(); build().catch((e) => { console.error(e); still('error'); });
}
export const stage = S;
if (q.has('live')) window.__building = { S, picture, measurePage, timeAt, wake, get gl() { return gl; }, ready: () => alive && root.classList.contains('built') && !bringing };
start();
