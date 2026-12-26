// The atlas: every landscape on the page, in order, and how it is drawn.
//
// A plate has a field (which landscape), a view for wide screens and one for tall ones, and a look (inks, light,
// weights); `tallLook` changes that look on tall screens. `to` is where the view and look have got to by the time the reader leaves; the page moves between
// the two as it scrolls. Anything a plate does not mention comes from BASE. docs/MAP.md explains each setting.
import { mix, mixView } from './camera.js';
import { colour } from './engraver.js';

export const FIELDS = {
  coast: { kind: 'land', land: 'coast', up: 2.25 / 25000, every: 30, shore: 1.62, margin: 0.2, sea: [0.137, -0.077, 0.96, 0.731] },
  calm: { kind: 'calm', rule: [0, 1, 0, 26], repeat: 1 },
  lost: { kind: 'calm', rule: [0, 1, 4, 13], repeat: 1 },
  massif: { kind: 'land', land: 'massif', up: 2.5 / 20000, every: 25, shore: 1.5, margin: 0.12 },
  dunes: { kind: 'land', land: 'dunes', up: 11 / 24700, every: 4.2, repeat: 1, tile: true },
  ridges: { kind: 'ridges', land: 'massif', up: 2.3 / 20000, rule: [1, 0, -1, 62], repeat: 1 },
  print: { kind: 'print', up: 0.05, rule: [0, 1, 0, 40] },
  sea: { kind: 'sea', rule: [0, 1, -1.3, 26] },
  opening: { kind: 'land', land: 'name', up: 0.02 / 100, every: 20, shore: 1.75, margin: 0.22, sea: [0, 0, 1.55, 0.78], put: [0.3, 0.1, 234, 0.8] },
  name: { kind: 'land', land: 'name', up: 0.02 / 100, every: 20, shore: 1.75, margin: 0.22, sea: [0, 0, 1.55, 0.78] },
  // the same two for tall screens, where the name is small and has room for fewer lines
  openingTall: { kind: 'land', land: 'name', up: 0.02 / 100, every: 50, shore: 0.9, margin: 0.22, sea: [0, 0, 1.55, 0.78], put: [0.3, 0.1, 234, 0.8] },
  nameTall: { kind: 'land', land: 'name', up: 0.02 / 100, every: 50, shore: 0.9, margin: 0.22, sea: [0, 0, 1.55, 0.78] },
};

const BASE = {
  // paper (and the land's own, where it differs) and inks
  paper: '#f1f5f5', ground: null, inkA: '#0c2a50', inkB: '#1b5674', inkC: '#4a4f86', shade: '#b9cbe0', glow: '#fffaf0',
  water: '#cfe5ee', waterInk: '#1b5f86', far: '#f1f5f5', mid: '#f1f5f5', top: '#f1f5f5', below: '#f1f5f5', solid: 0,
  goldInk: '#b97f1f', goldLit: '#f6d489', sunInk: '#d9963a', sunLit: '#f9dc9a', ring: '#4d86a8',
  sheetA: '#cfe0e2', sheetB: '#ffffff',
  // light: bearing and height
  light: [320, 38],
  // lines
  lines: 1, crowd: 0.5, weight: [0.42, 1.7], tone: [0.2, 0.75, 2.2, 0.8], inkAt: [5, 0.5, 0.25], swell: 0.3, wave: 0, tide: 1,
  haze: [1.9, 5.2], fade: [0, 0, 0, 0], gold: [0, 1, 2.2], hold: 0, step: 0, sheet: 0.0175, print: 0, part: [0, 1],
  // sky
  skyHeight: 0.6, sun: [0, 8, 0], rings: [150, 0, 1.1, 0.03], stars: 0, trail: 0, trails: 1, figures: 0,
  // the sun's path on the water: how wide, how strong
  gleam: [0.2, 0],
  // section lines: how many are drawn, and where each crosses the land
  sections: 0, sectionAt: [-0.55, -0.2, 0.2, 0.75], sectionWide: 1.3,
  // wadis
  wadis: 0, wadiLand: 'massif', wadiWide: 1, wadiRun: 1,
};
for (const k in BASE) if (typeof BASE[k] === 'string' && BASE[k][0] === '#') BASE[k] = colour(BASE[k]);
const ink = (look) => { const o = {}; for (const k in look) o[k] = typeof look[k] === 'string' && look[k][0] === '#' ? colour(look[k]) : look[k]; return o; };
const plate = (p) => { const look = { ...BASE, ...ink(p.look || {}) }; look.ground ||= look.paper; return { ...p, look, to: { view: { ...p.view, ...(p.to?.view || {}) }, tall: { ...(p.tall || p.view), ...(p.to?.tall || p.to?.view || {}) }, look: { ...look, ...(p.to?.look?.paper && !p.look?.ground ? { ground: colour(p.to.look.paper) } : {}), ...ink(p.to?.look || {}) } }, tall: p.tall || p.view, tallLook: p.tallLook && ink(p.tallLook) }; };

const V = (x, y, z, d, az, el, fov = 32, sx = 0, sy = 0) => ({ x, y, z, d, az, el, fov, sx, sy });

const COAST = { paper: '#f2f7f7', far: '#f2f7f7', mid: '#f2f7f7', top: '#f2f7f7', water: '#8accdb', waterInk: '#115f8d', shade: '#adc2e2', glow: '#fff3dc', light: [150, 36], part: [11, 2], haze: [1.6, 4.6], fade: [0.3, 0.1, 0.9, 1.75] };

export const PLATES = [
  // the drowned valleys of Musandam
  { id: 'coast', field: 'coast', dark: false,
    view: V(0.38, 0.16, 0, 1.3, 234, 15, 32, 0.22, 0.19), tall: V(0.3, 0.12, 0, 2.05, 234, 27, 32, 0, 0.46),
    look: COAST },
  // the shore pulled straight
  { id: 'calm', field: 'calm', dark: false,
    view: V(0, 0, 0, 2.4, 180, 78, 32, 0, 0), look: { hold: 1, paper: '#f2f7f7', far: '#f2f7f7', mid: '#f2f7f7', top: '#f2f7f7', water: '#a9d9e3', waterInk: '#115f8d', lines: 0.55, swell: 0.12 } },
  // open water with nothing on it, for the page that is not there: the words are the island
  { id: 'lost', still: 'calm', field: 'lost', dark: false,
    view: V(0, 0, 0, 2.4, 180, 78, 32, 0, 0), look: { paper: '#f2f7f7', far: '#f2f7f7', mid: '#f2f7f7', top: '#f2f7f7', water: '#a9d9e3', waterInk: '#115f8d', lines: 0.95, swell: 0.3, gold: [0, 0, 2], part: [13, 1.2], fade: [0, 0, 0, 0] } },
  // Jebel Jais
  { id: 'massif', field: 'massif', dark: false,
    view: V(0.12, 0.42, 0, 1, 60, 13, 32, 0.35, -0.1), tall: V(0.12, 0.42, 0, 1.5, 60, 20, 32, 0, 0.3), to: { view: { az: 45, el: 15, d: 1.08 }, tall: { az: 45, el: 23 } },
    look: { paper: '#f7f2f4', far: '#f7f2f4', mid: '#f7f2f4', top: '#f7f2f4', inkA: '#241a4a', inkB: '#64305f', inkC: '#b0475a', shade: '#bdb2d6', glow: '#fff0dd', water: '#d3dcf0', waterInk: '#5a5f98', gold: [32, 1, 2.3], light: [296, 30] } },
  // the dunes of Liwa
  { id: 'dunes', field: 'dunes', dark: false,
    view: V(0.1, -0.1, 0, 0.8, 10, 15, 32, 0.25, 0), tall: V(0.1, -0.1, 0, 1, 10, 22, 32, 0, 0.3), to: { view: { x: 0.2, y: 0.05, az: 2, el: 18 }, tall: { x: 0.2, y: 0.05, az: 2, el: 25 } },
    look: { paper: '#fbf3e8', far: '#fbf3e8', mid: '#fbf3e8', top: '#fbf3e8', inkA: '#5a1810', inkB: '#a3401b', inkC: '#c77a20', shade: '#efb98c', glow: '#fff7e2', gold: [22, 1, 2], light: [300, 30], haze: [0.7, 2.6] } },
  // Wadi Bih and everything that runs into it
  { id: 'wadis', field: 'massif', dark: false,
    view: V(0.2, -0.05, 0, 1.6, 100, 42, 32, 0.3, 0), tall: V(0.2, -0.05, 0, 2.6, 100, 48, 32, 0, 0.3), to: { view: { az: 80, el: 52, d: 1.8 }, tall: { az: 80, el: 56 } },
    look: { fade: [0.2, 0, 0.8, 1.1], paper: '#f0f5ef', far: '#f0f5ef', mid: '#f0f5ef', top: '#f0f5ef', inkA: '#0f3b33', inkB: '#1f6b56', inkC: '#6d8f3e', shade: '#a9cfbd', glow: '#fdfbe8', water: '#cfe6e2', waterInk: '#2b7a78', gold: [0, 0, 2.3], wadis: 1, wadiWide: 1.35, light: [320, 40] } },
  // the same land, cut exactly to its lines
  { id: 'sheets', field: 'massif', dark: false,
    view: V(0.15, 0.25, 0, 0.95, 45, 58, 32, 0.3, 0), tall: V(0.15, 0.25, 0, 1.3, 45, 58, 32, 0, 0.3), to: { view: { x: 0.18, y: 0.18, az: 58, el: 48, d: 1.15 }, tall: { x: 0.18, y: 0.18, az: 58, el: 50 } },
    look: { paper: '#edf4f6', far: '#edf4f6', mid: '#edf4f6', top: '#edf4f6', inkA: '#0b2d44', inkB: '#175a72', inkC: '#2f8390', step: 1, sheetA: '#6faab7', sheetB: '#fbfdfb', gold: [35, 1, 2.6], light: [320, 40] } },
  // the stars over Dubai now, above the same mountains
  { id: 'night', field: 'ridges', dark: true,
    view: V(0, 2.08, 1.755, 3.7, 0, -24, 62, 0.22, 0), tall: V(0, 2.08, 1.755, 3.7, 0, -24, 62, 0, 0.12), to: { view: { el: -22 }, tall: { el: -22 }, look: { trail: 0.785 } },
    look: { paper: '#081630', far: '#1c3f73', mid: '#0d2450', top: '#040b1c', below: '#081630', skyHeight: 0.9, inkA: '#35547f', inkB: '#35547f', inkC: '#4d74a6', shade: '#040b1c', glow: '#0f2850', gold: [0, 0, 2], sun: [92, -8, 1], rings: [120, 0, 0.9, 0.05], ring: '#f7d3ab', haze: [0.8, 3], stars: 1, trail: 0.05, trails: 1, figures: 1, goldInk: '#b98d3f', goldLit: '#f6d793', lines: 0.7 } },
  // four horizons
  { id: 'ridges', field: 'ridges', dark: true, pin: 0.49,
    view: V(0.1, 0.05, 0.13, 1.2, 90, 4, 34, 0, 0.06), tall: V(0.1, 0.05, 0.13, 1.2, 90, 4, 34, -0.2, 0.06), to: { view: { z: 0.17, el: 6.5, d: 1.26 }, tall: { z: 0.17, el: 6.5, d: 1.26 }, look: { sections: 4, sun: [93, 2.5, 1], paper: '#15305a', mid: '#d98a80', top: '#2c3c74', skyHeight: 0.135 } },
    look: { paper: '#0f2444', far: '#f4bd8c', mid: '#c9788a', top: '#1b2c5c', below: '#f4bd8c', skyHeight: 0.18, inkA: '#9fc0e0', inkB: '#d6c3c9', inkC: '#f3c9a0', shade: '#07142a', glow: '#27497a', gold: [0, 0, 2.2], goldInk: '#f0b558', goldLit: '#fff0c8', sun: [93, 0.4, 1], rings: [110, 0.4, 0.9, 0.055], ring: '#ffe0bd', haze: [0.45, 1.8], sections: 0.6, sectionAt: [-0.42, -0.12, 0.22, 0.7] } },
  // the mark of a hand
  { id: 'print', field: 'print', dark: false,
    view: V(0, 0, 0, 2.9, 0, 74, 30, 0.36, 0), tall: V(0, 0, 0, 5, 0, 74, 30, 0, 0.42), tallLook: { haze: [6, 12] }, to: { view: { el: 66, az: -8 }, tall: { el: 66, az: -8 } },
    look: { paper: '#f5f6f4', far: '#f5f6f4', mid: '#f5f6f4', top: '#f5f6f4', inkA: '#16296b', inkB: '#16296b', inkC: '#3b3f8c', shade: '#c3cbe6', glow: '#ffffff', print: 1, gold: [8, 1, 2.6], weight: [0.8, 1.8] } },
  // open water and the horizon
  { id: 'water', field: 'sea', dark: true, pin: 0.4,
    view: V(0, 0.6, 0.02, 1.9, 0, 5, 32, 0, 0.01), tall: V(0, 0.6, 0.02, 1.9, 0, 5, 32, 0, 0.01), tallLook: { sun: [2.6, 1.2, 1] },
    look: { wave: 0.004, tide: -1, lines: 1.35, paper: '#0b2748', far: '#f0b184', mid: '#b9657f', top: '#142a5c', below: '#0f2f54', solid: 1, skyHeight: 0.155, water: '#0d2c50', waterInk: '#86bdd8', inkA: '#8fc1da', inkB: '#8fc1da', inkC: '#8fc1da', shade: '#071a33', glow: '#2b5f8a', sun: [8, 1.2, 1], rings: [110, 0.4, 0.9, 0.06], ring: '#ffe0bd', gold: [0, 0, 2], gleam: [0.16, 1], goldInk: '#f0b558', goldLit: '#ffe9b8', haze: [6, 60], crowd: 0.3 } },
  // the name, as an island in the same water
  { id: 'name', field: 'name', tallField: 'nameTall', fit: 0.46, dark: true,
    view: V(0, -0.02, 0, 2.9, 0, 62, 32, 0, 0.1), tall: V(0, -0.02, 0, 6.6, 0, 66, 32, 0, 0.2), tallLook: { haze: [7, 14] }, look: { ground: '#f3f1ea', paper: '#0a2140', far: '#0a2140', mid: '#0a2140', top: '#0a2140', below: '#0a2140', water: '#12497a', waterInk: '#7fc0dc', inkA: '#0c2a50', inkB: '#1b5674', inkC: '#4a4f86', shade: '#9fb6da', glow: '#fff6e2', light: [320, 38], gold: [0, 1, 2.2], goldInk: '#d99b3a', goldLit: '#ffe6ab', haze: [3.4, 7] } },
].map(plate);

/** What the page opens on: the name, lying where the coast is about to be. */
export const OPENING = plate({ id: 'opening', field: 'opening', tallField: 'openingTall', fit: 0.46, dark: false,
  view: V(0.3, 0.1, 0, 1.62, 234, 44, 32, 0, 0.42), tall: V(0.3, 0.1, 0, 5.2, 234, 50, 32, 0, 0.46), look: { ...COAST }, tallLook: { haze: [5.5, 11] } });

/** Between a land that dies away at some distance (`fade`: its middle, and two radii) and one that does not, the rim
    has to come in from far away; so it is the inverse of the radii that mixes, and 0 stands for no rim at all. */
function mixFade(a, b, t) {
  const inverse = (r) => (r > 0 ? 1 / r : 0), radius = (x, y) => { const v = mix(inverse(x), inverse(y), t); return v > 1e-3 ? 1 / v : 0; };
  const [p, q] = a[3] > 0 ? [a, b[3] > 0 ? b : a] : [b, b];
  return [mix(p[0], q[0], t), mix(p[1], q[1], t), radius(a[2], b[2]), radius(a[3], b[3])];
}

/** One look part-way to another. Colours, numbers and lists all mix; words change at half way. */
export function mixLook(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const o = {};
  for (const k in a) {
    const x = a[k], y = b[k];
    o[k] = k === 'fade' ? mixFade(x, y, t) : Array.isArray(x) ? x.map((v, i) => mix(v, y[i], t)) : typeof x === 'number' ? mix(x, y, t) : t < 0.5 ? x : y;
  }
  return o;
}

/** A plate part-way through its stay on the page. `tall` is the width of a tall screen over its height, and 0 on a wide one. */
export function during(p, t, tall) {
  const look = mixLook(p.look, p.to.look, t), view = mixView(tall ? p.tall : p.view, tall ? p.to.tall : p.to.view, t);
  if (tall && p.fit) view.d *= p.fit / tall;
  return { view, look: tall && p.tallLook ? { ...look, ...p.tallLook } : look };
}
