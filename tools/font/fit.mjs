// Fits the giant headings of the still edition. Every row (class "r") gets the width setting that makes it exactly as wide
// as the page at the heading's size, for wide windows and for phones. Run it after changing a heading: npm run fit
//
// A heading carries its two sizes, in cqw: data-fit="19 34". The tool writes them into its style as --fs and --fp, and
// writes --w and --p, the widths, into the style of each row.
import fs from 'node:fs';
import { widthOf, setText } from '../../public/type/glyphs.js';

const MARGIN = 1.25; // each side, in cqw: the same as .giant has in styles.css
const PAGES = ['index.html', 'privacy/index.html'];

const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();

/** The width axis, for a text at a size: every letter is 3.6 units a step wide, with 12 units of space on each side. */
function fit(text, size) {
  let units = 0, fixed = 0;
  for (const ch of setText(text)) { units += widthOf(ch); fixed += ch === ' ' ? 36 : 24; }
  const room = ((100 - 2 * MARGIN) / size) * 1000;
  return Math.max(25, Math.min(300, Math.floor(((room - fixed) / (3.6 * units)) * 10) / 10));
}

let rows = 0;
function fitRow(part, wide, phone) {
  const m = /^<span class="(r[^"]*)"(?: style="[^"]*")?>([\s\S]*)<\/span>(\s*(?:<i[^>]*><\/i>)?)$/.exec(part);
  if (!m) return part;
  rows++;
  const [, name, inner, rest] = m, text = plain(inner);
  return `<span class="${name}" style="--w:${fit(text, wide)};--p:${fit(text, phone)}">${inner}</span>${rest}`;
}

for (const name of PAGES) {
  const file = new URL(`../../public/${name}`, import.meta.url);
  const html = fs.readFileSync(file, 'utf8').replace(/(<(\w+)[^>]*?) data-fit="([\d.]+) ([\d.]+)"(?: style="[^"]*")?>([\s\S]*?)(<\/\2>)/g, (_, open, tag, wide, phone, inner, close) => {
    const out = inner.split(/(?=<span class="r[ "])/).map((part) => fitRow(part, +wide, +phone)).join('');
    return `${open} data-fit="${wide} ${phone}" style="--fs:${wide};--fp:${phone}">${out}${close}`;
  });
  fs.writeFileSync(file, html);
}
console.log(`${rows} rows fitted`);
