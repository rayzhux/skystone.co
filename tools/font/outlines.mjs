// The typeface as outlines, for the font file. The letters in public/type/glyphs.js are drawn for one box at a time; a
// variable font needs the same letters at a few fixed sizes, point for point alike, and blends between them.
//
// Usage: node tools/font/outlines.mjs | python3 tools/font/build.py public/type/skystone-elastic.woff2
import { Pen, draw, stems, widthOf } from '../../public/type/glyphs.js';
import { STEMMY } from '../../public/type/word.js';

const CAP = 700, SIDE = 12, HAIR = 9;
const CHARS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&@?!.,:;\'"-–—+=/()%$€#£’‘“” '];
const WEIGHTS = [100, 900], WIDTHS = [25, 100, 300];

/** Always the same number of points, whatever the size: straight runs have no steps, and corners are two quadratics. */
class FontPen extends Pen {
  constructor() { super(1e9); this.on = []; }
  reset() { super.reset(); this.on = []; return this; }
  push(lx, ly, rx, ry, on = 1) { super.push(lx, ly, rx, ry); this.on?.push(on); }
  line(lx, ly, rx, ry) { this.push(lx, ly, rx, ry); }
  arc(lx, ly, la, lb, rx, ry, ra, rb, ax, ay, bx, by) {
    // where the tangents of the superellipse meet: the curve runs through the middle of the two control points
    const c = 2 * (1 - Math.pow(Math.SQRT1_2, 0.86));
    const at = (p, q, on) => this.push(lx - ax * la * p + bx * lb * q, ly - ay * la * p + by * lb * q, rx - ax * ra * p + bx * rb * q, ry - ay * ra * p + by * rb * q, on);
    at(c, 0, 0); at(0, c, 0); at(0, 1, 1);
  }
  bar(x0, y0, x1, y1) { this.open(x0, y0, x1, y0); this.line(x0, y1, x1, y1); }
  dot(cx, cy, rx, ry = rx) {
    const c = Math.SQRT2 - 1;
    this.open(cx, cy - ry, cx, cy - ry);
    for (const [x, y, on] of [[c, -1, 0], [1, -c, 0], [1, 0, 1], [1, c, 0], [c, 1, 0], [0, 1, 1]]) this.push(cx - x * rx, cy + y * ry, cx + x * rx, cy + y * ry, on);
  }
}

const pen = new FontPen();
const masters = [];
for (const wdth of WIDTHS) for (const wght of WEIGHTS) {
  const unit = 3.6 * wdth, st = stems(wght === 900 ? 1 : 0, unit, CAP, HAIR);
  const glyphs = {};
  for (const ch of CHARS) {
    const w = widthOf(ch) * unit;
    pen.reset();
    draw(pen, ch, w, CAP, Math.min(st[0], w * (STEMMY[ch] || 0.44)), st[1], 1);
    const { v, starts, strips, on } = pen, contours = [];
    for (let i = 0; i < strips; i++) {
      const left = [], right = [];
      for (let j = starts[i]; j < starts[i + 1]; j += 4) {
        const f = on[j / 4];
        left.push([v[j] + SIDE, CAP - v[j + 1], f]);
        right.unshift([v[j + 2] + SIDE, CAP - v[j + 3], f]);
      }
      contours.push([...left, ...right]);
    }
    glyphs[ch] = { advance: ch === ' ' ? w + SIDE * 3 : w + SIDE * 2, contours };
  }
  masters.push({ wdth, wght, glyphs });
}
process.stdout.write(JSON.stringify({ cap: CAP, masters }));
