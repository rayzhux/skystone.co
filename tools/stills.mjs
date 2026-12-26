// Draws the still pictures that stand in for the building where it cannot run (no graphics card, less motion, no
// JavaScript), the card shown when the site is shared, and the touch icon. All of them come from the real page.
//
// Usage: node tools/stills.mjs [name ...]     e.g. node tools/stills.mjs hall court og
import fs from 'node:fs';
import path from 'node:path';
import { base, launch, PUBLIC } from './lib.mjs';

const OUT = path.join(PUBLIC, 'light', 'still');
const DOORS = ['disc', 'order', 'arches', 'stair', 'blade'];
// sel: what to picture, t: solar time, dawn: 0 is the last moment before sunrise, dpr: sharpness, view: window size, q: quality, plain: no joints in the wall,
// white: the wall becomes white, so that the page can multiply the picture onto its own stone
const PICTURES = {
  name: { sel: '.name-wide', t: 8.3, dpr: 2, q: .86 },
  'name-tall': { sel: '.name-tall', t: 8.3, dpr: 3, view: [390, 844], q: .86 },
  dawn: { sel: '.name-wide', t: 6.9, dawn: 0, dpr: 1.6 },
  'dawn-tall': { sel: '.name-tall', t: 6.9, dawn: 0, dpr: 2.5, view: [390, 844] },
  hall: { sel: '.hall', t: 8.55, dpr: 1.6 },
  ...Object.fromEntries(DOORS.map((d) => [d, { sel: `[data-room="${d}"]`, t: 9.25, dpr: 2 }])),
  dial: { sel: '.dial', t: 11.1, dpr: 1.6, plain: true, white: true, area: (b, c) => ({ x: b.x + b.width / 2 - c * 2.15, y: b.y, width: c * 4.3, height: c * 1.9065 * 1.3 }) },
  stones: { sel: '.terrace-all', t: 15.55, dpr: 1.6 },
  court: { sel: '.court', t: 17, dpr: 1.6 },
  stone: { t: 8.6, dpr: 1, tile: 1024, plain: true, q: .93 },
  og: { t: 8.3, dpr: 1, view: [1200, 630], words: true, jpeg: '../og.jpg' },
};

const wanted = process.argv.slice(2), names = wanted.length ? wanted : [...Object.keys(PICTURES), 'icon'];
fs.mkdirSync(OUT, { recursive: true });
const server = await base(), browser = await launch(), press = await (await browser.newContext()).newPage();

// Chromium does the encoding too, so nothing else has to be installed
const encode = async (png, { type = 'image/webp', q = .84, tile = 0, white = false } = {}) => Buffer.from(await press.evaluate(async ({ data, type, q, tile, white }) => {
  const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), w = tile || bmp.width, h = tile || bmp.height, sheet = () => { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d')]; };
  let [c, x] = sheet(); x.drawImage(bmp, 0, 0);
  if (white) {
    const pic = x.getImageData(0, 0, w, h), d = pic.data, m = [0, 1, 2].map((c) => { let sum = 0; for (let i = 0; i < 400; i++) sum += d[(w - 200 + i % 20 + w * (40 + Math.floor(i / 20))) * 4 + c]; return 270 / (sum / 400); });   // a little over white, so that the grain of the wall goes too
    for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, d[i + c] * m[c]); x.putImageData(pic, 0, 0);
  }
  // a tile has to repeat: lay it over a copy of itself moved by half, and fade its own edges out, first across, then down
  if (tile) for (const [dx, dy] of [[tile / 2, 0], [0, tile / 2]]) {
    const [top, m] = sheet(), g = m.createLinearGradient(0, 0, dx * 2, dy * 2); [[0, 0], [.2, 1], [.8, 1], [1, 0]].forEach(([at, a]) => g.addColorStop(at, `rgb(0 0 0 / ${a})`));
    m.drawImage(c, 0, 0); m.globalCompositeOperation = 'destination-in'; m.fillStyle = g; m.fillRect(0, 0, tile, tile);
    const [both, y] = sheet(); for (const k of [-1, 1]) y.drawImage(c, dx * k, dy * k); y.drawImage(top, 0, 0); c = both;
  }
  const b = new Uint8Array(await (await c.convertToBlob({ type, quality: q })).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s);
}, { data: png.toString('base64'), type, q, tile, white }), 'base64');
const save = (file, data) => { fs.writeFileSync(file, data); console.log(`${path.relative(PUBLIC, file)}  ${Math.round(data.length / 1024)} KB`); };

async function draw(name, page) {
  const p = PICTURES[name];
  await page.evaluate(async ({ p }) => {
    const B = window.__building, S = B.S; window.requestAnimationFrame = () => 0; document.documentElement.style.scrollBehavior = 'auto'; S.settled = true;
    if (!p.words) { document.head.insertAdjacentHTML('beforeend', '<style>.nav,.footer,main>*{visibility:hidden}</style>'); S.cuts.length = 0; document.querySelectorAll('[data-cast]').forEach((e) => e.removeAttribute('data-cast')); }
    else document.head.insertAdjacentHTML('beforeend', '<style>.nav,.eyebrow{visibility:hidden}</style>');
    if (p.plain) S.slab = [1e6, 1e6];   // no joints
    if (p.tile) { S.rooms.length = 0; document.querySelectorAll('[data-dial],[data-dark]').forEach((e) => { e.removeAttribute('data-dial'); e.removeAttribute('data-dark'); }); scrollTo(0, 1500); }
    const el = p.sel && [...document.querySelectorAll(p.sel)].find((e) => e.offsetParent);
    if (el) { const b = el.getBoundingClientRect(); scrollTo(0, Math.max(0, b.top + scrollY - Math.max(0, (innerHeight - b.height) / 2))); }
    const due = () => S.rooms.filter((r) => r.on && r.box[3] > scrollY - 100 && r.box[1] < scrollY + innerHeight + 100 && !r.room).length || S.cuts.some((c) => c.on && !c.cut && c.el.getBoundingClientRect().top < innerHeight);
    B.measurePage(); for (let i = 0; i < 600 && due(); i++) await new Promise((f) => setTimeout(f, 50));
    S.rooms.forEach((r) => { r.show = 1; }); S.look = [0, 0]; S.eye = [0, 0]; S.t = S.locked = p.t; S.dawn = p.dawn ?? 1; S.clock = 3; B.measurePage(); B.picture();
  }, { p: { ...p, area: undefined } });
  await page.waitForTimeout(400);
  let clip;
  if (p.tile) clip = { x: 200, y: 20, width: p.tile, height: p.tile };
  else if (p.sel) {
    clip = await page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].find((q) => q.offsetParent), b = e.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height, c: (innerWidth - 0) && parseFloat(getComputedStyle(e).getPropertyValue('--c') ? document.querySelector('.stages').firstElementChild.getBoundingClientRect().width : 0) }; }, p.sel);
    if (p.area) clip = p.area(clip, clip.c); clip = { x: clip.x, y: clip.y, width: clip.width, height: clip.height };
  }
  const png = await page.screenshot({ clip, type: 'png' });
  if (p.jpeg) save(path.join(OUT, p.jpeg), await encode(png, { type: 'image/jpeg', q: .88 })); else save(path.join(OUT, `${name}.webp`), await encode(png, p));
}

// three at a time; each picture has a page of its own
const queue = names.filter((n) => n !== 'icon');
await Promise.all([0, 1, 2].map(async () => {
  for (let name; (name = queue.shift());) {
    const p = PICTURES[name]; if (!p) { console.error(`unknown picture: ${name}`); process.exitCode = 1; continue; }
    const [width, height] = p.view || (p.tile ? [1440, 1100] : [1440, 960]), ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: p.dpr }), page = await ctx.newPage();
    page.on('pageerror', (e) => { console.error(name, e.message); process.exitCode = 1; });
    await page.goto(`${server.url}/?live&noon&dpr=${p.dpr}`, { waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.classList.contains('built'), null, { timeout: 90000 });
    await draw(name, page); await ctx.close();
  }
}));
if (names.includes('icon')) {
  const page = await (await browser.newContext({ viewport: { width: 180, height: 180 } })).newPage(), svg = fs.readFileSync(path.join(PUBLIC, 'favicon.svg'), 'utf8').replace(/rx="[^"]*"/, 'rx="0"');
  await page.setContent(`<link href="https://fonts.googleapis.com/css2?family=Geist:wght@700&display=block" rel="stylesheet"><style>body{margin:0}svg{display:block;width:180px;height:180px}</style>${svg}`, { waitUntil: 'networkidle' });
  save(path.join(PUBLIC, 'apple-touch-icon.png'), await page.screenshot());
}
await browser.close(); await server.close();
