// Sets any line of text as large as a space allows, breaking it into even rows. Every letter is on springs, so when the
// text changes, the letters that are already there make room for the new ones.
import { widthOf, stems, point } from './glyphs.js';
import { STEMMY } from './word.js';
import { Spring, clamp } from './math.js';

const ST = [0, 0];
const HOLLOW = { '?': '¿', '!': '¡' }; // the dot itself is the point of these
const TAIL = 0.52; // room for the full stop, next to letters that are about 1 wide

class Cell {
  constructor(ch, wait) {
    this.ch = ch;
    this.wait = wait;
    this.x = null;
  }

  put(x, y, w, h) {
    if (!this.x) {
      // it grows out of the bottom of its row
      this.x = new Spring(x + w / 2, 3, 0.62); this.w = new Spring(0, 3, 0.62);
      this.y = new Spring(y + h, 3, 0.6); this.h = new Spring(0, 3, 0.6);
    }
    this.x.to = x; this.y.to = y; this.w.to = w; this.h.to = h;
  }

  step(dt) {
    if ((this.wait -= dt) > 0 || !this.x) return;
    this.x.step(dt); this.y.step(dt); this.w.step(dt); this.h.step(dt);
  }
}

export class Setter {
  constructor() {
    this.cells = []; // one per character, spaces included
    this.going = []; // letters on their way out
    this.rows = null; // fixed rows, or null to break the text where it fits
    this.dot = { x: 0, y: 0, r: 0 }; // where the full stop belongs
    this.key = '';
  }

  /** What to set: a string, or a list of rows. `stagger` is the pause between one new letter and the next, in seconds. */
  set(text, stagger = 0) {
    const fixed = Array.isArray(text);
    let str = fixed ? text.join('\n') : text.trim().replace(/ +/g, ' ').replace(/\.$/, '');
    const last = str.slice(-1);
    if (HOLLOW[last]) str = str.slice(0, -1) + HOLLOW[last];
    if (str === this.text) return this;
    const now = [...str], was = this.cells;
    let a = 0, b = 0;
    while (a < now.length && a < was.length && was[a].ch === now[a]) a++;
    while (b < now.length - a && b < was.length - a && was[was.length - 1 - b].ch === now[now.length - 1 - b]) b++;
    for (const c of was.slice(a, was.length - b)) if (c.x) { c.y.to = c.y.to + c.h.to; c.h.to = 0; c.wait = 0; this.going.push(c); }
    const fresh = now.slice(a, now.length - b).map((ch, i) => new Cell(ch, i * stagger));
    this.cells = [...was.slice(0, a), ...fresh, ...was.slice(was.length - b)];
    this.text = str;
    this.fixed = fixed;
    this.key = '';
    return this;
  }

  /** Breaks the characters into `n` rows of about the same width. Returns [first, end) for each row. */
  split(n) {
    const { cells } = this, words = [];
    let from = 0, w = 0;
    cells.forEach((c, i) => {
      if (c.ch === ' ' || c.ch === '\n') { words.push([from, i, w]); from = i + 1; w = 0; } else w += widthOf(c.ch);
    });
    words.push([from, cells.length, w + TAIL]);
    if (this.fixed) return this.text.split('\n').reduce((r, row) => { const s = r.length ? r[r.length - 1][1] + 1 : 0; r.push([s, s + [...row].length]); return r; }, []);
    n = Math.min(n, words.length);
    const space = widthOf(' '), mean = (words.reduce((s, q) => s + q[2], 0) + space * (words.length - n)) / n;
    // the cheapest way to end row r with word j
    const cost = [new Array(words.length + 1).fill(Infinity)], cut = [[]];
    cost[0][0] = 0;
    for (let r = 1; r <= n; r++) {
      cost[r] = new Array(words.length + 1).fill(Infinity);
      cut[r] = [];
      for (let j = r; j <= words.length; j++) {
        let sum = -space;
        for (let i = j; i >= r; i--) {
          sum += words[i - 1][2] + space;
          const c = cost[r - 1][i - 1] + (sum - mean) ** 2;
          if (c < cost[r][j]) { cost[r][j] = c; cut[r][j] = i - 1; }
        }
      }
    }
    const rows = [];
    for (let r = n, j = words.length; r > 0; r--) { const i = cut[r][j]; rows.unshift([words[i][0], words[j - 1][1]]); j = i; }
    return rows;
  }

  layout(x0, y0, x1, y1, gap, lead) {
    const key = `${x0}|${Math.round(y0)}|${x1}|${Math.round(y1)}`;
    if (key === this.key || !this.cells.length) return this;
    this.key = key;
    const { cells } = this, W = x1 - x0, H = y1 - y0;
    const units = cells.reduce((s, c) => s + widthOf(c.ch), TAIL);
    const rows = this.split(clamp(Math.round(Math.sqrt((0.66 * units * H) / W)), 1, 7));
    const h = (H - lead * (rows.length - 1)) / rows.length;
    rows.forEach(([a, b], j) => {
      const end = j === rows.length - 1, last = cells[b - 1]?.ch, tail = end && last !== '¿' && last !== '¡';
      let sum = tail ? TAIL : 0;
      for (let i = a; i < b; i++) sum += widthOf(cells[i].ch);
      const unit = (W - gap * (b - a - (tail ? 0 : 1))) / sum, y = y0 + j * (h + lead);
      let x = x0;
      for (let i = a; i < b; i++) {
        const w = widthOf(cells[i].ch) * unit;
        cells[i].put(x, y, w, h);
        x += w + gap;
      }
      if (!end) return;
      stems(0.96, unit, h, 2, ST);
      if (tail) {
        const r = Math.max(2, Math.min(unit * TAIL * 0.5, h * 0.42, Math.max(ST[0] * 0.62, unit * 0.2)));
        this.dot = { x: x + (unit * TAIL) / 2, y: y + h - r, r };
      } else {
        const c = cells[b - 1], w = c.w.to, o = point(last === '¿' ? '?' : '!', w, h, Math.min(ST[0], w * (STEMMY[last] || 0.44)));
        this.dot = { x: c.x.to + o.x, y: y + o.y, r: Math.max(o.r, 3) };
      }
    });
    return this;
  }

  step(dt) {
    for (const c of this.cells) c.step(dt);
    for (const c of this.going) c.step(dt);
    if (this.going.length) this.going = this.going.filter((c) => c.h.x > 1 || c.h.v > 60);
  }

  /** Straight to where everything belongs. */
  settle() {
    this.going.length = 0;
    for (const c of this.cells) if (c.x) { c.wait = 0; for (const s of [c.x, c.y, c.w, c.h]) s.set(s.to); }
  }

  draw(stage, color) {
    for (const list of [this.going, this.cells]) {
      for (const { ch, x, y, w, h, wait } of list) {
        if (!x || wait > 0 || ch === ' ' || ch === '\n' || h.x < 2 || w.x < 2) continue;
        const top = y.x, low = y.x + h.x;
        stems(0.96, w.x / widthOf(ch), h.x, 2, ST);
        stage.letter(ch, x.x, w.x, () => top, () => low, Math.min(ST[0], w.x * (STEMMY[ch] || 0.44)), ST[1], 1, color);
      }
    }
  }
}
