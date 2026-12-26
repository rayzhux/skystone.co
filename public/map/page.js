// Where the reader is, and what that means for the pictures behind the page and the words in front of them.
//
// Every element with data-plate="…" is a stretch of scrolling that belongs to one plate of the atlas. Neighbours of
// the same tone flow into one another. Where paper gives way to night the page has an edge instead: it is fixed to
// the join between the two sections and scrolls with them, so words are always on the sheet they were set for.
import { PLATES } from './atlas.js';
import { clamp, mix } from './camera.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const plates = Object.fromEntries(PLATES.map((p) => [p.id, p]));
export const flowing = matchMedia('(max-width: 899px)');
export const page = { vw: innerWidth, vh: innerHeight, tall: 0, bar: 42, stops: [], runs: [] };

/** Reads the page: the stretches in order, and the runs of them that share a tone. */
export function measure(box) {
  page.vw = box.clientWidth; page.vh = box.clientHeight; page.tall = page.vw < page.vh * 0.8 ? page.vw / page.vh : 0;
  const name = nav?.querySelector('.wordmark')?.getBoundingClientRect();
  if (name) page.bar = name.top + name.height / 2;          // the height at which the menu needs to be readable
  // beside the key to the disciplines the stretches are empty steps; in one narrow column each discipline carries its own
  const wanted = flowing.matches ? '[data-plate]:not(.svc-step), [data-plate-flow]' : '[data-plate]';
  page.stops = $$(wanted).map((el) => { const r = el.getBoundingClientRect(); return { plate: plates[el.dataset.plate || el.dataset.plateFlow], top: r.top + scrollY, end: r.bottom + scrollY, quick: el.matches('.svc-step'), words: $('[data-pin]', el) }; });
  // what stands between two stretches, such as the heading over the disciplines on a phone, belongs to the second
  page.stops.forEach((s, i, all) => { if (i) s.top = Math.min(s.top, all[i - 1].end); });
  page.runs = [];
  page.stops.forEach((s, i) => { const last = page.runs.at(-1); if (last && last.dark === s.plate.dark) last.to = i; else page.runs.push({ dark: s.plate.dark, from: i, to: i }); });
}

/** Within a run: which plates are on show at a height on the page, how far one has turned into the other, and how far each stay has got. */
export function at(focus, run) {
  const { stops, vh } = page;
  let i = run.from;
  while (i < run.to && focus >= stops[i + 1].top) i++;
  const reach = (k) => (k < run.from || k >= run.to ? 0 : Math.min(vh * 0.4, 0.42 * Math.min(stops[k].end - stops[k].top, stops[k + 1].end - stops[k + 1].top)));
  const a = stops[i], from = a.top + reach(i - 1), to = a.end - reach(i), stay = clamp((focus - from) / Math.max(1, to - from));
  if (i > run.from && focus < from) return { a: i - 1, b: i, T: 0.5 + (focus - a.top) / (2 * reach(i - 1)), stay: 0 };
  if (i < run.to && focus > to) return { a: i, b: i + 1, T: 0.5 - (a.end - focus) / (2 * reach(i)), stay: 1 };
  return { a: i, b: i, T: 0, stay };
}

/** Where a landscape has a bright sky, the words push its horizon up ahead of them, so that they are always over the
    land. How far, as a share of the screen. */
export function push(stop) {
  return stop.words && stop.plate.pin ? Math.max(0, stop.plate.pin - stop.words.getBoundingClientRect().top / page.vh) : 0;
}

/** The runs on the screen, from the top down, with where each starts and ends; and the edges on or near it. */
export function sheets() {
  const { stops, runs, vh } = page;
  // the key to the disciplines stays where it is while its steps go by, so there the edge may cross at twice the pace
  const join = (k) => { const s = stops[runs[k].from], y = s.top - scrollY; return s.quick ? vh / 2 + (y - vh / 2) * 2 : y; };
  const cuts = runs.map((r, k) => (k ? join(k) : -Infinity)), reach = Math.min(vh * 0.4, 380);
  return {
    shown: runs.map((r, k) => ({ ...r, top: Math.max(0, cuts[k]), end: Math.min(vh, cuts[k + 1] ?? Infinity) })).filter((r) => r.end > r.top),
    edges: cuts.slice(1).map((y, k) => ({ y, above: reach, below: reach, beside: 30, ink: stops[runs[k + 1].from].plate.look.paper, dark: runs[k + 1].dark })).filter((e) => e.y > -reach && e.y < vh + reach),
  };
}
/** How far an edge has covered the sheet at a height on the screen, beside words. */
const covered = (e, y) => { const n = clamp(1 - Math.abs(y - e.y) / e.beside); return clamp(n * n * (3 - 2 * n) * 1.4); };

// ---------------------------------------------------------------- the words
const quiet = $$('[data-quiet]:not([data-place]), [data-quiet-flow]').map((el) => ({ el, soft: +(el.dataset.quiet || el.dataset.quietFlow), edge: el.dataset.edge || '', island: 'island' in el.dataset ? 1 : 0 }));
/** The boxes of words on or near the screen, in CSS pixels: left, top, right, bottom, how softly the lines stop before them, and whether water lines ring them. */
export function words() {
  const { vw, vh } = page, k = vw < 760 ? 0.55 : 1, list = [];
  for (const { el, soft, edge, island } of quiet) {
    if (flowing.matches ? el === panel : el.dataset.quietFlow) continue;
    const r = el.getBoundingClientRect(), far = soft * k;
    if (r.bottom < -far || r.top > vh + far || r.width < 8) continue;
    list.push([edge.includes('l') ? -400 : r.left - 8, r.top - 6, edge.includes('r') ? vw + 400 : r.right + 8, r.bottom + 6, far, island]);
  }
  return list;
}
const nav = $('[data-nav]'), place = $('[data-place]'), panel = $('.svc-panel:not(.svc-twin)'), twin = $('.svc-twin'), last = $('.svc[data-plate-flow="night"]'), bar = $('meta[name="theme-color"]');
const now = new Map();
function tone(el, dark) { if (!el || now.get(el) === dark) return; now.set(el, dark); el.classList.toggle('on-night', dark); el.classList.toggle('on-paper', !dark); }
let strip = '', cut = '';

/** Gives the menu, the key and the place name the tone of the sheet they are over. `colours` are the sheets' own at the
    top of the screen; the place name adds its own box to `boxes` when it is showing. `early`: the place is not there yet. */
export function tones({ shown, edges }, colours, boxes, early = false) {
  const line = page.bar, under = shown.findIndex((r) => r.end > line), i = under < 0 ? shown.length - 1 : under;
  let c = colours[i], dark = shown[i].dark;
  for (const e of edges) { const m = covered(e, line); if (m > 0) c = c.map((v, k) => mix(v, e.ink[k], m)); if (m > 0.5) dark = e.dark; }
  tone(nav, dark);
  const css = `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`;
  if (css !== strip) { strip = css; nav?.style.setProperty('--strip', css); if (bar) bar.content = `#${c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`; }
  // the place name is at the foot of the screen, and names what is in the middle of it: it steps aside while an edge
  // passes between the two, and wherever the page's own words need the room
  if (place) {
    const { vh } = page, r = place.getBoundingClientRect(), crossed = edges.some((e) => e.y > vh * 0.5 - 20 && e.y < vh + e.above);
    const away = early || crossed || boxes.some((b) => b[1] < r.bottom + 6 && b[3] > r.top - 6 && b[0] < r.right && b[2] > r.left);
    place.classList.toggle('is-cut', away);
    tone(place, shown.at(-1).dark);
    if (!away && place.classList.contains('is-in')) boxes.push([r.left - 8, r.top - 6, r.right + 8, r.bottom + 6, 24, 0]);
  }
  // an edge that crosses the key shows one half of it in each tone, using a second copy
  last?.classList.toggle('on-night', flowing.matches);
  if (!panel || !twin) return;
  const k = page.runs.findIndex((r) => r.dark), e = flowing.matches || k < 1 ? null : edges.find((v) => v.ink === page.stops[page.runs[k].from].plate.look.paper), box = panel.getBoundingClientRect();
  const past = !flowing.matches && k > 0 && scrollY + page.vh / 2 > page.stops[page.runs[k].from].top, y = e ? e.y - box.top : past ? -1 : 1e4;
  const next = y <= 0 ? 'night' : y >= box.height ? 'paper' : `${y.toFixed(1)}px`;
  if (next === cut) return;
  cut = next;
  const split = next.endsWith('px');
  tone(panel, next === 'night');
  panel.style.maskImage = split ? `linear-gradient(#000 ${next}, transparent ${next})` : '';
  twin.style.maskImage = split ? `linear-gradient(transparent ${next}, #000 ${next})` : '';
  twin.style.visibility = split ? 'visible' : 'hidden';
}
