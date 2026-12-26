// Where the slabs stand. Every element with data-stone keeps a place for one, or for a wall of them; this file reads
// those places and says, for the present scroll, which slabs to draw, where, and with what in them.
//
// The one long movement of the page is here. The wall in the opening is five slabs standing tight together. As the
// services arrive it comes down beside the heading, slides open under it, and each slab turns into its discipline.
import { MOST, STRIDE, AWAY } from './slabs.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rise = (x) => { const t = clamp(x); return t * t * t * (t * (6 * t - 15) + 10); };
const WALL = 0, BAND = 6, LOBBY = 7;        // figures, as numbered in agate.js; 1 to 5 are the disciplines
const HEART = [[-0.05, 0.33], [0.06, 0.30], [0.05, 0.47], [0.03, 0.46], [0.08, 0.50]];    // where each of those is brightest

export function createPlaces() {
  const all = (k) => [...document.querySelectorAll(`[data-stone="${k}"]`)];
  const [wall] = all('wall'), [lobby] = all('reception'), slabs = all('slab'), stages = all('stage'), rules = all('rule');
  const pinned = document.getElementById('process'), five = document.getElementById('services'), bar = document.querySelector('.bar'), words = [...document.querySelectorAll('.contact-in > *')];
  const data = new Float32Array(MOST * STRIDE), rects = new Float32Array(MOST * 4), feet = new Float32Array(MOST * 4), thrown = new Float32Array(MOST * 3);
  const lit = new Map();                     // how far each slab under the hand has lit up
  const drawn = rules.map(() => 0);          // how far each line of the table has been drawn
  let n = 0, hot = null, main = null, most = 0, hand = null, touched = false, turned = false, held = false, stage = -1;

  for (const li of document.querySelectorAll('.disciplines li, .stages li, .client-list li')) {
    li.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') hot = li; });
    li.addEventListener('pointerleave', () => { if (hot === li) hot = null; });
  }
  const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
  const glow = (el, now) => {
    const li = el.closest('li'), to = li && li === hot ? 1 : 0, is = lit.get(li) ?? 0;
    const v = Math.abs(to - is) < 0.002 ? to : is + (to - is) * (1 - Math.exp(-now.dt * 5));
    lit.set(li, v);
    return v;
  };

  /** Stand one slab at x, y, w, h (px on the screen) with its top left corner at (wx, wy) in the wall. */
  function put(now, id, [x0, y, w0, h], { wx = 0, wy = 1, k = 1 / h, from = WALL, to = from, t = 0, light = 0, sun = [0, 0], here = 1, gold = -9, power = 0.78, reach = 1, long = 1, turn = 0 }) {
    const x = now.snap(x0), w = now.snap(x0 + w0) - x;       // edges on whole pixels, so every joint is as thin as the next
    if (n >= MOST || w < 0.5 || h < 0.5 || here <= 0) return;
    if (y + now.pad > now.tall || y + h + h * long * now.ray[1] < -now.pad || x > now.w || x + w < 0) return;
    const under = !!hand?.to && hand.tx > x - 60 && hand.tx < x + w + 60 && hand.ty > y - 60 && hand.ty < y + h + 60;
    const size = w * Math.max(0, Math.min(y + h, now.vh) - Math.max(y, 0)) * (under ? 50 : 1);
    if (under) touched = true;
    if (size > most) { most = size; main = { id, x, y: y + now.pad }; }
    if (Math.abs(turn) < 1e-3) turn = 0; else turned = true;
    data.set([x, y + now.pad, w, h, wx, wy, k, turn, from, to, t, light, sun[0], sun[1], here, gold], n * STRIDE);
    // the line it stands on, as the eye sees it: level, until the slab turns
    const [ex, ey] = now.eye, c = (Math.cos(turn) * w) / 2, s = (Math.sin(turn) * w) / 2 / AWAY, mid = x + w / 2, foot = y + now.pad + h;
    const left = ex + (mid - c - ex) / (1 - s), right = ex + (mid + c - ex) / (1 + s);
    feet.set([left, ey + (foot - ey) / (1 - s), right, ey + (foot - ey) / (1 + s)], n * 4);
    rects.set([left, y + now.pad, right - left, h], n * 4);
    thrown.set([power * here, reach, long], n * 3);
    n++;
  }

  function opening(now) {
    if (!wall) return;
    const W = box(wall), S = slabs.map(box), A = W[2] / W[3], sun = [now.sun[0] * A * (A > 1.5 ? 0.74 : 1), now.sun[1]];
    const row = S.length === 5 && Math.abs(S[0][1] - S[4][1]) < 2 && !now.calm;      // side by side, so they can travel
    // from where their places come into view to where the page stops when it is sent to #services
    const t = row ? clamp((now.vh - S[0][1]) / Math.max(now.vh - (S[0][1] - five.getBoundingClientRect().top + bar.offsetHeight) - 8, now.vh * 0.3)) : 0;
    if (row && t < 0.5 && S[0][1] > now.vh * 0.6) held = true;
    const low = W[2] > W[3] * 1.5, part = low ? 0.74 : 1;     // a low wall shows less of its height, and throws its light further
    for (let i = 0; i < 5; i++) {
      if (wall.dataset.missing === String(i)) continue;        // see 404.html
      const up = rise((now.intro - 0.04 - (4 - i) * 0.075) / 0.62);      // to begin with, they come up out of the floor, the last one first: a line that climbs
      const a = [W[0] + (i * W[2]) / 5, W[1], W[2] / 5, W[3]], s = S[i], risen = ([x, y, w, h]) => [x, y + (1 - up) * h, w, h * up];
      const it = { wx: (i / 5 - 0.5) * A * part, wy: part, k: part / W[3], sun, long: low ? 2 : 1 };
      if (!row) { put(now, `wall${i}`, risen(a), it); continue; }
      // down first, beside the heading; then along, under it, the slab with furthest to go leaving first
      const y = smooth(0, 0.62, t), x = smooth(0.36 + i * 0.028, 0.86 + i * 0.035, t), m = smooth(0.34 + i * 0.02, 0.96, t), g = glow(slabs[i], now);
      const facing = hand && g > 0 ? 0.32 * g * hand.on * clamp((hand.x - s[0]) / s[2] - 0.5, -0.5, 0.5) : 0;      // it turns a little to whoever is looking
      const w = mix(a[2], s[2], x), h = mix(a[3], s[3], y), k = it.k, heart = [it.wx + (w / 2 + HEART[i][0] * h) * k, HEART[i][1] * h * k];
      put(now, `wall${i}`, risen([mix(a[0], s[0], x), mix(a[1], s[1], y) - g * 6 * x, w, h]), {
        ...it, wy: h * k, to: i + 1, t: m, turn: 0.86 * Math.sin(Math.PI * clamp((t - 0.30 - i * 0.03) / 0.56)) ** 2 + facing * x, light: 0.16 * g * x, sun: [mix(sun[0], heart[0], m), mix(sun[1], heart[1], m)], power: mix(0.78, 0.5, m),
      });
    }
    // one under the other, they cannot travel; each swings round to face you as it comes up, and turns into its discipline
    if (!row) S.forEach((s, i) => {
      const k = 1 / Math.max(480, s[3] * 1.8), wx = 1.3 * i, wy = s[3] * k, e = now.calm ? 1 : smooth(now.vh * 1.04, now.vh * 0.52, s[1]);
      put(now, `slab${i}`, s, {
        wx, wy, k, to: i + 1, t: smooth(0.15, 0.95, e), turn: 0.95 * (1 - e), light: 0.16 * glow(slabs[i], now),
        sun: [wx + (s[2] / 2 + HEART[i][0] * s[3]) * k, HEART[i][1] * wy * smooth(0, 0.8, e)], power: 0.5,
      });
    });
  }

  // Four stages: one long horizon in four lengths, and the light goes along it as the page moves.
  function horizon(now) {
    if (!stages.length) return;
    const B = stages.map(box), row = Math.abs(B[0][1] - B[3][1]) < 2, h = B[0][3], P = box(pinned);
    const width = B.reduce((s, b) => s + b[2], 0), wy = row ? 1 : 0.62, k = wy / h;      // stacked, each length shows less of the height
    let q;
    if (now.calm) q = 0.62;
    else if (row) q = P[3] > now.vh * 1.3 ? clamp((-P[1] + now.vh * 0.10) / (P[3] - now.vh * 0.92)) : clamp((now.vh * 0.8 - B[0][1]) / (now.vh * 0.62));
    else q = clamp((now.vh * 0.72 - B[0][1]) / Math.max(1, B[3][1] - B[0][1] + h));
    if (row && P[1] <= 0 && P[1] + P[3] >= now.vh && P[3] > now.vh * 1.3) held = true;
    const at = mix(0.06, 0.94, q) * width * k, band = { k, wy, from: BAND, sun: [at, 0.01], gold: at, power: 0.55 };
    // they have closed up by the time the page stops when it is sent to #process
    const close = row && !now.calm ? smooth(now.vh * 1.02, Math.min(now.vh * 0.85, B[0][1] - P[1] + bar.offsetHeight + 8), B[0][1]) : 1;
    let x = 0;
    B.forEach((b, i) => {
      const off = (i - 1.5) * (1 - close) * 30;
      put(now, `stage${i}`, [b[0] + off, b[1] + (1 - close) * (18 + 26 * i), b[2], h], { ...band, wx: x * k, light: 0.14 * glow(stages[i], now) });
      x += b[2];
    });
    if (row) {                              // and on past the edges of the page, both ways
      const l = B[0][0], r = B[3][0] + B[3][2];
      put(now, 'before', [-1, B[0][1] + (1 - close) * 18, l - (1 - close) * 60, h], { ...band, wx: -(l + 1) * k });
      put(now, 'after', [r + (1 - close) * 60, B[3][1] + (1 - close) * 96, now.w - r + 1, h], { ...band, wx: width * k });
    }
    const on = now.calm ? -1 : Math.min(3, Math.floor(mix(0.06, 0.94, q) * 4));
    if (on !== stage) { stage = on; stages.forEach((el, i) => el.closest('li').classList.toggle('is-later', on >= 0 && i > on)); }
  }

  // Clients: the lines of the table are stone too, cut very thin, and part a little to let the light through.
  function table(now) {
    rules.forEach((el, i) => {
      const b = box(el), last = el.classList.contains('rule-last'), g0 = last ? lit.get(el.closest('li')) ?? 0 : glow(el, now);
      const above = i && !last ? lit.get(rules[i - 1].closest('li')) ?? 0 : 0;
      const g = Math.max(g0, above * 0.55), seen = b[1] < now.vh * 0.95;
      drawn[i] = clamp(drawn[i] + (now.dt / 1.3) * (seen ? 1 : -4));       // they draw themselves as they come into view
      const long = now.calm ? 1 : rise(drawn[i]);
      put(now, `rule${i}`, [b[0], b[1] - g * 5, b[2] * long, b[3] + g * 10], { wx: -0.95 + 0.13 * i, wy: 0.20 - i * 0.022, k: 1.9 / b[2], sun: [0.25 - 0.17 * i, 0.12], light: 0.1 + 0.25 * g, power: 0.6, reach: 1 + 3 * g });
    });
  }

  function reception(now) {
    if (!lobby) return;
    const b = box(lobby), m = b[2] > 860 ? 5 : 3, A = b[2] / b[3];
    const foot = Math.max(...words.map((el) => el.getBoundingClientRect().bottom)), low = clamp((b[1] + b[3] - foot) / b[3], 0.16, 0.42);
    for (let i = 0; i < m; i++) {
      const x0 = Math.round((i * b[2]) / m), x1 = Math.round(((i + 1) * b[2]) / m);
      // the wall closes from left to right; its gaps are gone by the time the heading comes up
      const open = now.calm ? 0 : 1 - smooth(now.vh * (1.02 - 0.03 * i), now.vh * (0.50 - 0.03 * i), b[1]), down = open * (24 + 34 * i);
      put(now, `lobby${i}`, [b[0] + x0, b[1] + down, x1 - x0, b[3] - down], {
        wx: (i / m - 0.5) * A, wy: 1 - down / b[3], k: 1 / b[3], from: LOBBY, sun: [now.sun[0] * A * 0.62, -0.015], gold: low, power: 0.8, reach: 0.55, turn: -0.75 * open ** 1.6,
      });
    }
  }

  return {
    data, rects, feet, thrown,
    /** The slab under the hand, or else the largest one in view: the give in the stone is carried along by it. */
    get main() { return main; },
    get touched() { return touched; },
    get turned() { return turned; },
    /** Are they standing still on the screen while the page rolls by? */
    get held() { return held; },
    /** Work out every slab for this moment. Returns how many there are. */
    lay(now, at) {
      n = most = 0;
      hand = at;
      main = null;
      touched = turned = held = false;
      for (const part of [opening, horizon, table, reception]) part(now);
      return n;
    },
  };
}
