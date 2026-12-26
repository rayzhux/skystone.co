// The same landscapes as pictures, for browsers without WebGL2 and machines too slow to draw the map. They follow
// the page exactly as the map does: one fades into the next, and an edge between paper and night travels with the
// words. The pictures are made from the map itself by tools/pictures.mjs.
import { at, measure, page, sheets, tones } from './page.js';

export function stills(box) {
  const root = document.documentElement, shown = new Map();
  root.classList.remove('has-map'); root.classList.add('has-stills');
  function picture(id) {
    const name = `${id}${page.tall ? '-tall' : ''}`;
    if (!shown.has(name)) {
      const img = new Image();
      img.alt = ''; img.decoding = 'async'; img.src = new URL(`stills/${name}.webp`, import.meta.url);
      box.append(img); shown.set(name, img);
    }
    return shown.get(name);
  }
  function show() {
    const s = sheets(), used = new Map();
    s.shown.forEach((run) => {
      const k = at(scrollY + page.vh / 2, run), clip = `inset(${Math.round(run.top)}px 0 ${Math.round(page.vh - run.end)}px 0)`;
      used.set(picture(page.stops[k.a].plate.id), [1, clip, 1]);
      if (k.b !== k.a) used.set(picture(page.stops[k.b].plate.id), [k.T * k.T * (3 - 2 * k.T), clip, 2]);
    });
    for (const img of shown.values()) { const [much, clip, z] = used.get(img) || [0, '', 0]; img.style.opacity = much; img.style.clipPath = clip; img.style.zIndex = z; }
    tones(s, s.shown.map((run) => { const p = page.stops[at(scrollY + page.vh / 2, run).a].plate; return p.dark ? p.look.top : p.look.paper; }));
  }
  let queued = 0;
  const again = () => { queued ||= requestAnimationFrame(() => { queued = 0; show(); }); };
  measure(box); show();
  addEventListener('scroll', again, { passive: true });
  new ResizeObserver(() => { measure(box); again(); }).observe(document.body);
  addEventListener('resize', () => { measure(box); again(); });
}
