// Fits the giant headings of the still edition. Every row (class "r") gets the width setting that makes it exactly as wide
// as the page at the heading's size, for wide windows and for phones. Run it after changing a heading: npm run fit
import fs from 'node:fs';
import { widthOf, setText } from '../../public/type/glyphs.js';

const MARGIN = 1.25; // each side, in cqw: the same as .giant has in styles.css
const page = new URL('../../public/index.html', import.meta.url);

const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
const fit = (text, size) => {
  let units = 0, fixed = 0;
  for (const ch of setText(text)) { units += widthOf(ch); fixed += ch === ' ' ? 36 : 24; }
  const room = ((100 - 2 * MARGIN) / size) * 1000;
  return Math.max(25, Math.min(300, Math.floor(((room - fixed) / (3.6 * units)) * 10) / 10));
};

let rows = 0;
const html = fs.readFileSync(page, 'utf8').replace(/(<(\w+)[^>]*?) data-fit="([\d.]+) ([\d.]+)"(?: style="[^"]*")?>([\s\S]*?)(<\/\2>)/g, (_, open, tag, wide, phone, inner, close) => {
  const out = inner.split(/(?=<span class="r[ "])/).map((part) => {
    const m = /^<span class="(r[^"]*)"(?: style="[^"]*")?>([\s\S]*)<\/span>(\s*(?:<i[^>]*><\/i>)?)$/.exec(part);
    if (!m) return part;
    rows++;
    return `<span class="${m[1]}" style="--w:${fit(plain(m[2]), +wide)};--p:${fit(plain(m[2]), +phone)}">${m[2]}</span>${m[3]}`;
  }).join('');
  return `${open} data-fit="${wide} ${phone}" style="--fs:${wide};--fp:${phone}">${out}${close}`;
});
fs.writeFileSync(page, html);
console.log(`${rows} rows fitted`);
