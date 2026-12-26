// Joins the page to the map: decides what to draw behind the words, and draws it.
//
// The canvas stays behind the page. page.js says which plates of the atlas are on the screen and how far one has
// flowed into the next; engraver.js draws them. The words are never drawn over: whatever carries data-quiet is
// measured, and the lines taper away before they reach it.
//
// Nothing here is needed to read the page. Without WebGL2, or on a machine too slow to draw the map, still pictures
// of the same landscapes take its place (stills.js).
import { open } from './gl.js';
import { Engraver } from './engraver.js';
import { FIELDS, OPENING, PLATES, during, mixLook } from './atlas.js';
import { camera, clamp, mix, mixView, project, ray, smooth } from './camera.js';
import { readStars, sidereal } from './sky.js';
import { at, measure, page, push, sheets, tones, words } from './page.js';
import { stills } from './stills.js';

const root = document.documentElement, params = new URLSearchParams(location.search);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const here = new URL('.', import.meta.url), file = (name) => new URL(`land/${name}.bin`, here);
const box = document.getElementById('map'), canvas = box?.querySelector('canvas');
const plates = Object.fromEntries(PLATES.map((p) => [p.id, p]));

/** Kilometres in one point of the full picture. */
const KM = { coast: 0.45 * 111.2 / 1024, massif: 0.36 * 111.2 / 1024 };

function start(gl) {
  const small = Math.min(screen.width, screen.height) < 700 || (navigator.deviceMemory || 8) <= 3;
  const e = new Engraver(gl, { size: small ? 512 : 1024, mesh: small ? 300 : 512 });
  for (const [name, recipe] of Object.entries(FIELDS)) e.define(name, recipe);

  // ---- the land, fetched and unpacked in a worker: what the reader sees first comes first
  const heights = {}, asked = {}, waiting = {};
  let short = true;                // whether the last frame had to do without something
  const worker = new Worker(new URL('land.js', here), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.error) { lost(data.name, data.error); return; }
    e.addLand(data.name, data); heights[data.name] = data; waiting[data.name]?.(); if (short) wake();
  };
  worker.onerror = () => stop();
  /** Without its land a landscape cannot be drawn: the still pictures take over. */
  const lost = (name, why) => { console.warn('map:', name, why); stop(); };
  const land = (name) => (asked[name] ||= fetch(file(name)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).then(
    (bytes) => new Promise((done) => { waiting[name] = done; worker.postMessage({ name, file: bytes, size: e.size, raise: name === 'name' }, [bytes]); }),
    (error) => lost(name, error.message),
  ));
  const need = (plate) => {
    const l = FIELDS[plate.field].land;
    if (l) land(l);
    if (plate.look.stars) asked.stars ||= readStars(file('stars')).then((s) => { e.addStars(s, small ? 2600 : 5044); wake(); }).catch(() => {});
  };
  const ready = (p) => e.has(p.field), field = (p) => (page.tall && p.tallField) || p.field;

  /** Gets the landscapes further down the page ready, one at a time, whenever nothing is moving. */
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 200));
  function ahead() {
    const next = page.stops.map((s) => s.plate).find((p) => !e.fields[field(p)]);
    if (!next || asleep) return;
    need(next);
    const l = FIELDS[next.field].land;
    (l ? land(l) : Promise.resolve()).then(() => idle(() => {
      if (asleep) return;
      if (performance.now() - moved < 250 || document.hidden) { setTimeout(ahead, 400); return; }
      if (ready(next)) { e.field(field(next)); ahead(); }
    }));
  }

  // ---- the size of the drawing: never coarser than the screen's own points, finer where the machine can keep up, and
  // no more than ten million pixels to begin with
  let dpr = Math.max(1, Math.min(devicePixelRatio || 1, 2, Math.sqrt(1e7 / (page.vw * page.vh)))), light = false, gap = false, slow = 0, frames = 0;
  function fit() { const w = Math.round(page.vw * dpr), h = Math.round(page.vh * dpr); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }
  /** Steps down when frames come late: fewer points, then a looser grid. A machine that still cannot keep up is given the
      still pictures. */
  function pace(ms) {
    const long = ms > 400, first = long && !gap; gap = long;
    if (first) return;                     // one long wait is the browser's own; two in a row are the drawing's
    frames++; slow = mix(slow, Math.min(ms, 400), frames < 8 ? 0.3 : 0.1);
    if (frames < 10 || slow < 27) return;
    const hopeless = slow > 150 || (slow > 95 && light && frames > 30);
    if (dpr > 1) { dpr = Math.max(1, dpr - (slow > 45 ? 1 : 0.5)); frames = slow = 0; fit(); }
    else if (hopeless && !params.has('map')) stop();
    else if (!light) { light = true; e.coarser(); frames = slow = 0; }
  }

  // ---- the opening: the name lies in the water, then re-forms as the coast
  let opening = !('opening' in box.dataset) || still || scrollY > innerHeight * 0.5 || params.has('settled') ? null : { t: 0, T: 0 };

  // ---- the line under the pointer
  const pointer = { x: -1, y: -1, on: false, lean: 0, lit: 0, at: 0 }, tag = box.querySelector('[data-readout]');
  if (tag && matchMedia('(hover: hover) and (pointer: fine)').matches && !still) {
    addEventListener('pointermove', (ev) => { pointer.x = ev.clientX; pointer.y = ev.clientY; pointer.on = !ev.target.closest?.('a, button, [data-quiet]'); wake(); }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.on = false; wake(); });
  }
  /** What the pointer is over: walks along the line of sight until it goes underground. */
  function touch(view, plate) {
    const r = FIELDS[plate.field], l = heights[r.land];
    if (!pointer.on || r.kind !== 'land' || !KM[r.land] || !l) return null;
    const cam = camera(view, page.vw / page.vh), d = ray(cam, (pointer.x / page.vw) * 2 - 1, 1 - (pointer.y / page.vh) * 2), n = l.size;
    const sample = (k, x, y) => l.layers[k][clamp(Math.round((0.5 - y / 2) * n - 0.5), 0, n - 1) * n + clamp(Math.round((x / 2 + 0.5) * n - 0.5), 0, n - 1)];
    if (d[2] >= 0) return null;
    const margin = 1 - (r.margin || 0), top = Math.max(0, (0.26 - cam.eye[2]) / d[2]), floor = -cam.eye[2] / d[2], steps = 160;
    let x = 0, y = 0;
    for (let i = 0; i <= steps; i++) {
      const t = mix(top, floor, i / steps); x = cam.eye[0] + d[0] * t; y = cam.eye[1] + d[1] * t;
      if (Math.abs(x) < margin && Math.abs(y) < margin && cam.eye[2] + d[2] * t <= sample(0, x, y) * r.up) break;
    }
    if (Math.abs(x) > margin || Math.abs(y) > margin) return null;
    const h = sample(0, x, y), s = l.layers[1] ? sample(1, x, y) : 1;
    return s > 0 ? { at: h / r.every, text: `${Math.round(h / 10) * 10} m`.replace(/\B(?=(\d{3})+(?!\d))/, ',') } : { at: -((-s) ** 0.62) * r.shore, text: `${(-s * KM[r.land]).toFixed(1)} km from shore` };
  }

  // ---- one frame
  let place = scrollY + innerHeight / 2, last = 0, time = 0, turned = sidereal(), clock = 0, drawn = 0;
  const line = document.querySelector('[data-gold]'), held = new Map();
  const pinned = (d, stop) => { const up = push(stop); return up ? { view: { ...d.view, sy: d.view.sy + up * 2 }, look: d.look, up } : d; };
  /** One landscape, or one part-way to the next, for a stretch of the page that shares a tone. */
  function scene(run) {
    const { stops, tall, vh, vw } = page, k = at(place, run), A = stops[k.a].plate, B = stops[k.b].plate;
    need(A); need(B); if (stops[k.b + 1]) need(stops[k.b + 1].plate);
    const a = pinned(during(A, k.a === k.b ? k.stay : 1, tall), stops[k.a]), b = pinned(during(B, 0, tall), stops[k.b]), t = k.a === k.b ? 0 : still ? +(k.T > 0.5) : smooth(k.T);
    let s = { A, B, t, view: mixView(a.view, b.view, t), look: mixLook(a.look, b.look, t), plate: t < 0.5 ? A : B };
    // hold the last landscape until the next one has arrived
    if (!ready(A) || !ready(B)) {
      short = true;
      const one = ready(A) ? A : ready(B) ? B : held.get(run.from);
      if (!one || !ready(one)) return null;
      s = { A: one, B: one, t: 0, ...pinned(during(one, 0, tall), stops[one === A ? k.a : k.b]), plate: one };
    }
    held.set(run.from, s.plate);
    // the gold line of the practice is kept under its heading: the map is slid until the two meet
    if (line && (s.A.id === 'calm' || s.B.id === 'calm')) {
      const want = 1 - (line.getBoundingClientRect().top / vh) * 2, much = s.A.id === 'calm' ? (s.B.id === 'calm' ? 1 : 1 - s.t) : s.t;
      const calm = during(plates.calm, 0, tall).view, now = project(camera({ ...calm, sy: 0 }, vw / vh), [0, 0, 0]);
      if (now) s.view.sy = mix(s.view.sy, want - now[1], much);
    }
    // while an edge crosses the screen the landscapes on both sides of it follow at a quarter of its pace
    s.view.sy += 0.5 * ((s.t || a.up ? 0 : 1 - run.end / vh) - run.top / vh);
    return s;
  }
  function draw(now) {
    const dt = Math.min(0.1, (now - last) / 1000 || 0.016), { vh, vw, tall } = page; last = now;
    time += dt * (still ? 0 : awake(now));
    const target = scrollY + vh / 2;
    place = still ? target : mix(target, place, Math.exp(-dt * 9));
    if (Math.abs(target - place) < 0.3) place = target;
    short = false;
    const on = sheets(), scenes = on.shown.map(scene);
    let reveal;
    if (opening) {
      const coast = page.stops[0].plate, from = during(OPENING, 0, tall);
      need(OPENING); need(coast);
      if (!ready(OPENING) || !e.compiled) { short = true; return; }
      opening.t += dt;
      const s = scenes[0], left = !on.shown.some((r) => r.from === 0) || (s && (s.A !== coast || s.B !== coast));
      if (opening.t > 1.9 && ready(coast)) opening.T = Math.min(1, opening.T + dt / (left ? 0.5 : 3));
      if (opening.T < 1 && on.shown[0].from === 0) {
        const t = smooth(opening.T), to = s || during(coast, 0, tall), out = clamp(opening.t / 1.5);
        scenes[0] = { A: OPENING, B: coast, t, view: mixView(from.view, to.view, t), look: mixLook(from.look, to.look, t), plate: coast };
        reveal = [out * out * 90, -6 + out * 60];
      } else opening = null;
    }
    if (!e.compiled || scenes.some((s) => !s)) { short = true; return; }
    const quiet = words();
    tones(on, scenes.map((s) => (s.plate.dark ? s.look.top : s.look.paper)), quiet, opening && opening.T < 0.8);
    // the light leans a little towards the pointer, and drifts when nothing else moves
    pointer.lean = mix(still || pointer.x < 0 ? 0 : (pointer.x / vw - 0.5) * 26, pointer.lean, Math.exp(-dt * 2.4));
    if (now - clock > 20000) { clock = now; turned = sidereal(); }
    const over = pointer.on && !opening ? on.shown.findIndex((r) => pointer.y >= r.top && pointer.y < r.end) : -1, hit = over < 0 || scenes[over].t ? null : touch(scenes[over].view, scenes[over].plate);
    pointer.lit = mix(hit ? 1 : 0, pointer.lit, Math.exp(-dt * 7));
    if (hit) { pointer.at = hit.at; pointer.run = over; if (tag.textContent !== hit.text) tag.textContent = hit.text; tag.style.transform = `translate(${Math.min(pointer.x + 16, vw - 150)}px, ${pointer.y - 34}px)`; }
    if (tag) tag.style.opacity = hit ? 1 : 0;
    let frame;
    scenes.forEach((s, i) => {
      const { top, end } = on.shown[i], light = [s.look.light[0] + pointer.lean + 5 * Math.sin(time * 0.16), s.look.light[1]];
      frame = {
        a: field(s.A), b: field(s.B), t: s.t, view: s.view, look: { ...s.look, light }, time, dpr, sidereal: turned, quiet, reveal, clip: scenes.length > 1 ? [top, end] : null,
        flow: ((time * 0.16) % 5) * s.look.tide, glint: 0.6 + pointer.lean * 0.03 + Math.sin(time * 0.3) * 0.25,
        touch: pointer.lit > 0.01 && pointer.run === i ? [pointer.at, pointer.lit] : null,
      };
      e.draw(frame);
    });
    for (const edge of on.edges) e.edge(frame, edge);
    if (!drawn++) { root.classList.add('has-map'); box.classList.add('is-live'); }
    if (!opening && !ahead.begun && !navigator.connection?.saveData && !params.has('hold')) { ahead.begun = true; ahead(); }
  }

  // ---- drawing only when there is something to see
  let queued = 0, moved = 0, before = 0, asleep = true;
  /** The water runs down when the reader has done nothing for a while: 1 while awake, 0 at rest. */
  const awake = (now) => (opening ? 1 : clamp(1 - (now - moved - 40000) / 4000));
  function loop(now) {
    queued = 0;
    if (asleep || document.hidden) return;
    const busy = opening || now - moved < 900;
    if (!busy && now - before < 30) { queued = requestAnimationFrame(loop); return; }      // at rest, half the frames are enough
    if (before && busy) pace(now - before);
    if (asleep) return;
    before = now;
    try { draw(now); } catch (error) { console.warn('map:', error.message); stop(); return; }
    if (still ? scrollY + page.vh / 2 === place && e.compiled && now - moved > 700 : !awake(now)) { before = 0; return; }
    queued = requestAnimationFrame(loop);
  }
  function wake() { moved = performance.now(); if (!queued && !asleep) queued = requestAnimationFrame(loop); }
  function stop() { if (stop.done) return; stop.done = asleep = true; worker.terminate(); if (tag) tag.style.opacity = 0; stills(box); }
  addEventListener('scroll', wake, { passive: true });
  new ResizeObserver(() => { measure(box); fit(); wake(); }).observe(box);
  new ResizeObserver(() => { measure(box); wake(); }).observe(document.body);
  document.addEventListener('visibilitychange', () => { last = before = performance.now(); wake(); });
  canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); stop(); });
  document.fonts?.ready.then(() => { measure(box); wake(); });

  measure(box); fit();
  if (opening) { land('name'); land('coast'); } else sheets().shown.forEach((run) => need(page.stops[at(place, run).a].plate));
  asleep = params.has('hold');    // for the tools: ?hold draws nothing until it is told to, and then exactly one frame
  window.__map = {
    engraver: e, plates, page, state: () => ({ dpr, light, slow, opening: opening && { ...opening }, place, drawn, stopped: !!stop.done }),
    ready: () => e.compiled && sheets().shown.every((run) => { const k = at(scrollY + page.vh / 2, run); return [k.a, k.b].every((i) => { const p = page.stops[i].plate; need(p); return ready(p) && (!p.look.stars || e.heavens); }); }),
    paint: (seconds, begin) => { if (begin) opening = { ...begin }; else if (params.has('hold')) opening = null; measure(box); fit(); place = scrollY + page.vh / 2; time = seconds ?? time; last = moved = performance.now(); draw(last); },
  };
  wake();
}

if (canvas) {
  const gl = params.has('stills') || !('DecompressionStream' in window) ? null : open(canvas);
  if (gl) start(gl); else stills(box);
}
