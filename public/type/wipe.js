// Going somewhere. The name of the place comes up over the window, closes until it is solid, and opens again on the other
// side, so the way from one section or page to the next is through the letters.
import { Sheet } from './sheet.js';
import { Word } from './word.js';
import { clamp, lerp, range, smooth, outCubic, inOut, rgb, alpha } from './math.js';

const COVER = 0.62, REVEAL = 0.78; // seconds
const KEY = 'skystone-way';

export class Wipe {
  constructor() {
    const c = document.createElement('canvas');
    c.className = 'wipe';
    c.setAttribute('aria-hidden', 'true');
    c.hidden = true;
    document.body.append(c);
    this.canvas = c;
    this.sheet = new Sheet(c);
    this.busy = false;
  }

  prepare(name, color, x) {
    this.word = new Word(name);
    this.color = rgb(color);
    this.canvas.hidden = false;
    const W = innerWidth, H = Math.max(innerHeight, this.canvas.offsetHeight);
    this.sheet.resize(W, H, Math.min(devicePixelRatio || 1, 2, Math.sqrt(6e6 / (W * H))));
    this.x = x ?? W / 2;
  }

  /** The letters between two curves, k of the way to being solid. */
  paint(top, bottom, k, sway) {
    const { sheet, word, color } = this, { w, h } = sheet;
    const m = clamp(w * 0.0125, 8, 22), gap = clamp(w * 0.0062, 3, 11);
    sheet.begin();
    word.layout(m, w - m, gap);
    word.lean(lerp(-w * 0.1, w * 1.1, sway), 0.9 * (1 - k), w * 0.16);
    word.f.set(word.to);
    word.layout(m * (1 - k), w - m * (1 - k), gap * (1 - k));
    word.draw(sheet, top, bottom, 1, color, { solid: k, gap: gap + m, hair: 2 });
    if (k > 0.9) sheet.rect(0, 0, w, h, alpha(color, range(k, 0.9, 1)));
    sheet.end();
  }

  /** Comes up from the bottom, first under the place that was pressed. */
  cover(e) {
    const { w, h } = this.sheet, x0 = this.x;
    const rise = (x) => outCubic(clamp(e * 1.3 - (Math.abs(x - x0) / w) * 0.3));
    this.paint((x) => h * (1 - rise(x)), () => h, smooth(range(e, 0.42, 0.97)), e);
  }

  /** Opens, and leaves through the top. */
  reveal(e) {
    const { w, h } = this.sheet, x0 = this.x;
    const go = (x) => inOut(clamp(range(e, 0.12, 1) * 1.25 - (Math.abs(x - x0) / w) * 0.25));
    this.paint(() => -2, (x) => h * (1 - go(x)), 1 - smooth(range(e, 0, 0.4)), 1 - e * 0.7);
  }

  play(seconds, draw) {
    return new Promise((done) => {
      let t0 = 0;
      const tick = (now) => {
        t0 ||= now;
        const e = Math.min(1, (now - t0) / 1000 / seconds);
        draw.call(this, e);
        if (e < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
  }

  /** Covers the page, calls `act` while nothing can be seen, and opens on the result. */
  async through(name, color, x, act) {
    if (this.busy) return;
    this.busy = true;
    this.prepare(name, color, x);
    await this.play(COVER, this.cover);
    act();
    // one frame for the page underneath to draw itself in its new place
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await this.play(REVEAL, this.reveal);
    this.clear();
  }

  /** Covers the page and leaves for another one, which opens it from the other side. */
  async leave(name, color, x, href) {
    if (this.busy) return;
    this.busy = true;
    this.prepare(name, color, x);
    await this.play(COVER, this.cover);
    try { sessionStorage.setItem(KEY, JSON.stringify({ name, color, at: Date.now() })); } catch { /* the next page simply appears */ }
    location.href = href;
  }

  /** On a page that was reached through a wipe: opens it. The head of the page has kept it covered until now. */
  async arrive() {
    const from = arriving();
    if (!from) return;
    this.busy = true;
    this.prepare(from.name, from.color, innerWidth / 2);
    this.reveal(0);
    document.documentElement.classList.remove('arriving');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await this.play(REVEAL, this.reveal);
    this.clear();
  }

  clear() {
    this.busy = false;
    this.canvas.hidden = true;
    this.canvas.width = this.canvas.height = 1; // gives the memory back
  }
}

/** The transition that led to this page, if it has only just happened. */
function arriving() {
  try {
    const from = JSON.parse(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return from && Date.now() - from.at < 8000 ? from : null;
  } catch {
    return null;
  }
}

