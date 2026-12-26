// The same landscapes as pictures, for browsers without WebGL2 and machines too slow to draw the map. They follow
// the page exactly as the map does: one fades into the next, and an edge between paper and night travels with the
// words. The pictures are made from the map itself by tools/pictures.mjs.
import { clamp } from './camera.js';
import { at, measure, page, push, sheets, tones, words } from './page.js';

const css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`;

export function stills(box) {
  const root = document.documentElement, frames = new Map(), panel = document.querySelector('.svc-panel');
  root.classList.remove('has-map'); root.classList.add('has-stills');
  const rule = box.appendChild(document.createElement('i'));       // the gold line between paper and night
  rule.className = 'still-rule';
  const gold = document.querySelector('[data-gold]');               // and the one under the practice, which the picture has at its middle
  function frame(plate) {
    const name = `${plate.still || plate.id}${page.tall ? '-tall' : ''}`;
    if (!frames.has(name)) {
      const div = document.createElement('div'), img = new Image();
      div.className = 'still'; div.dataset.still = plate.still || plate.id; img.alt = ''; img.decoding = 'async'; img.src = new URL(`stills/${name}.webp`, import.meta.url);
      // below a picture that has been pushed up its own ground carries on
      img.style.boxShadow = `0 100vh 0 0 ${css(plate.look.paper)}`;
      div.append(img); box.append(div); frames.set(name, div);
    }
    return frames.get(name);
  }
  function show() {
    const s = sheets(), used = new Map(), focus = scrollY + page.vh / 2;
    const plates = s.shown.map((run) => {
      const k = at(focus, run), A = page.stops[k.a], B = page.stops[k.b], clip = `inset(${Math.round(run.top)}px 0 ${Math.round(page.vh - run.end)}px 0)`;
      used.set(frame(A.plate), [1, clip, 1, push(A)]);
      if (A !== B) used.set(frame(B.plate), [k.T * k.T * (3 - 2 * k.T), clip, 2, push(B)]);
      return k.T > 0.5 ? B.plate : A.plate;
    });
    for (const div of frames.values()) {
      const [much, clip, z, up] = used.get(div) || [0, '', 0, 0];
      div.style.opacity = much; div.style.clipPath = clip; div.style.zIndex = z;
      const down = gold && div.dataset.still === 'calm' ? clamp(gold.getBoundingClientRect().top + 1 - page.vh / 2, -page.vh, page.vh / 2) : -up * page.vh;
      div.firstChild.style.transform = down ? `translateY(${down.toFixed(1)}px)` : '';
    }
    const edge = s.edges.find((e) => e.y > 0 && e.y < page.vh);
    rule.style.transform = `translateY(${edge ? edge.y.toFixed(1) : -9}px)`;
    tones(s, plates.map((p) => (p.dark ? p.look.top : p.look.paper)), words());
    // the sheet behind the key is the paper of the landscape on show
    if (panel) { if (panel.classList.contains('on-night') || plates[0].dark) panel.style.removeProperty('--ground'); else panel.style.setProperty('--ground', css(plates[0].look.paper)); }
  }
  let queued = 0;
  const again = () => { queued ||= requestAnimationFrame(() => { queued = 0; show(); }); };
  measure(box); show();
  addEventListener('scroll', again, { passive: true });
  addEventListener('resize', () => { measure(box); again(); });
  new ResizeObserver(() => { measure(box); again(); }).observe(document.body);
}
