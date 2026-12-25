// The page is the film strip. Every scene in the markup says which moment of the film it holds (data-from, data-to);
// while a scene is pinned the film runs between the two, and the scroll from one scene to the next is the camera
// moving. The words of a scene arrive and leave with the same scroll, so nothing here has a clock of its own.
import { clamp, lerp, sstep } from './math.js';

const PARTS = '.hero-place, .hero-title, .hold, .cue, .display, .lede, .prose > p, .fact, .caption > *, .stage .side > *, .client-list > li, .contact-actions, .contact-details > div, .footer-foot > *';

export function createTimeline() {
  const scenes = [...document.querySelectorAll('.scene')].map((el) => ({
    el, pin: el.querySelector('.pin'), from: +el.dataset.from, to: +el.dataset.to, still: el.dataset.still,
    day: el.classList.contains('day'), set: el.matches('.hero, .discipline, .clients .scene'), parts: [...el.querySelectorAll(PARTS)], a: 0, b: 0, key: '',
  }));
  let vh = innerHeight, max = 1, plain = false;

  function measure() {
    const y = scrollY;
    vh = innerHeight;
    max = Math.max(1, document.documentElement.scrollHeight - vh);
    for (const s of scenes) {
      const r = s.el.getBoundingClientRect();
      s.a = Math.min(max, r.top + y);
      s.b = Math.min(max, Math.max(s.a, r.bottom + y - vh));
      s.key = '';
      s.flows = getComputedStyle(s.pin).position === 'relative';
    }
    // a window as tall as the page (a full-page capture, a print) shows every word at once
    plain = vh > innerWidth * 3.2 || vh > 3200;
  }

  /** film time at a scroll position; it slows into each scene and out of it */
  function timeAt(y) {
    const first = scenes[0];
    if (y <= first.a) return first.from;
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i], n = scenes[i + 1];
      if (y <= s.b) return s.b > s.a ? lerp(s.from, s.to, (y - s.a) / (s.b - s.a)) : s.to;
      if (!n) return s.to;
      if (y < n.a) { const x = (y - s.b) / (n.a - s.b); return lerp(s.to, n.from, lerp(x, x * x * (3 - 2 * x), 0.55)); }
    }
    return scenes.at(-1).to;
  }
  /** the scroll position that shows a film time */
  function scrollAt(t) {
    let lo = 0, hi = max;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (timeAt(m) < t) lo = m; else hi = m; }
    return hi;
  }

  /** the scene that owns this scroll position */
  function sceneAt(y) {
    let best = scenes[0], d = Infinity;
    for (const s of scenes) { const k = y < s.a ? s.a - y : y > s.b ? y - s.b : 0; if (k < d) { d = k; best = s; } }
    return best;
  }
  /** where an element's scene comes to rest; a section rests on its first scene */
  function restOf(el) {
    const s = scenes.find((k) => k.el === el || k.el.contains(el)) || scenes.find((k) => el.contains(k.el));
    return s ? { scene: s, y: s === scenes[0] ? 0 : Math.min(max, s.a + Math.min(4, s.b - s.a)) } : null;
  }

  /** a scene with more to read than fits the window scrolls on; the picture rides up with it (in half windows) */
  function ride(y) {
    return scenes.reduce((sum, s) => sum + (s.flows ? (clamp(y - s.a, 0, s.b - s.a) / vh) * 2 * (1 - sstep(0, 0.6, (y - s.b) / vh)) : 0), 0);
  }

  /** place the words for this scroll position */
  function present(y) {
    document.documentElement.classList.toggle('is-riding', ride(y) > 0.03);
    scenes.forEach((s, i) => {
      // words that belong to something in the picture stay where they are and only fade; the others drift
      const quick = s.set, enter = i === 0 ? 1 : quick ? sstep(-0.36, -0.06, (y - s.a) / vh) : sstep(-0.52, -0.12, (y - s.a) / vh);
      const leave = i === scenes.length - 1 ? 1 : 1 - (quick ? sstep(0.0, 0.2, (y - s.b) / vh) : sstep(0.0, 0.36, (y - s.b) / vh));
      const k = plain ? 1 : Math.min(enter, leave);
      const drift = plain ? 0 : clamp(y < s.a ? s.a - y : Math.min(0, s.b - y), -vh, vh);
      const key = k <= 0 ? 'off' : `${k.toFixed(3)} ${drift.toFixed(1)}`;
      if (key === s.key) return;
      s.key = key;
      const n = s.parts.length, up = leave < enter ? -1 : 1;
      s.parts.forEach((p, j) => {
        // one after another, and slower than the scroll itself, the way a title holds while the shot moves on
        const kj = clamp(k * 1.5 - (0.5 * (up > 0 ? j : 0)) / Math.max(1, n - 1));
        p.style.opacity = kj >= 1 ? '' : kj.toFixed(3);
        p.style.transform = kj >= 1 && drift === 0 ? '' : `translate3d(0, ${(-drift * (s.set ? 1 : 0.6) + (1 - kj) * 22 * up).toFixed(1)}px, 0)`;
      });
    });
  }
  /** let the stylesheet have the words back */
  function release() { scenes.forEach((s) => { s.key = ''; s.parts.forEach((p) => { p.style.opacity = p.style.transform = ''; }); }); }

  measure();
  return { scenes, measure, timeAt, scrollAt, sceneAt, restOf, ride, present, release, get max() { return max; }, get vh() { return vh; } };
}
