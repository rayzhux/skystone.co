// Makes every still picture on the site from the map itself:
//
//   public/map/key/       the small pictures beside the five disciplines
//   public/map/stills/    each landscape, wide and tall, for browsers that cannot draw the map
//   public/map/og.jpg     the picture that is shown when the site is shared
//   public/apple-touch-icon.png, from public/favicon.svg
//
//   node tools/pictures.mjs            all of them
//   node tools/pictures.mjs key og     only those whose names start with one of these
//
// Run it again after any change to the landscapes, the inks or the engine.
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC, base, launch, studio } from './lib.mjs';

const WIDE = { w: 1600, h: 1000 }, TALL = { w: 720, h: 1360 };
// at the size of a stamp a landscape needs fewer lines, further apart
const KEY = { w: 240, h: 160, size: 256, quality: 0.86 };
const jobs = [
  { name: 'key-massif', out: 'map/key/massif.webp', plate: 'massif', ...KEY, over: { recipe: { every: 90 }, view: { x: 0.05, y: 0.42, d: 1.15, az: 60, el: 13, sx: 0, sy: -0.25 }, look: { gold: [9, 1, 3.4], weight: [0.7, 2.6] } } },
  { name: 'key-dunes', out: 'map/key/dunes.webp', plate: 'dunes', ...KEY, over: { recipe: { every: 13 }, view: { d: 0.55, el: 20, sx: 0, sy: 0 }, look: { gold: [7, 1, 3], weight: [0.8, 2.8] } } },
  { name: 'key-wadis', out: 'map/key/wadis.webp', plate: 'wadis', ...KEY, over: { recipe: { every: 120 }, view: { d: 1.2, el: 60, sx: 0, sy: 0 }, look: { wadiWide: 2, weight: [0.5, 1.8] } } },
  { name: 'key-sheets', out: 'map/key/sheets.webp', plate: 'sheets', ...KEY, over: { recipe: { every: 40 }, view: { d: 0.95, sx: 0, sy: 0 }, look: { sheet: 0.028, gold: [20, 1, 3.6] } } },
  { name: 'key-night', out: 'map/key/night.webp', plate: 'night', ...KEY, over: { at: 1, view: { sx: 0, sy: 0.05, fov: 50 } } },
  { name: 'og', out: 'map/og.jpg', plate: 'name', w: 1200, h: 630, type: 'image/jpeg', quality: 0.9, over: { view: { d: 2.55, el: 66, sy: 0.02 } } },
  ...['coast', 'calm', 'massif', 'dunes', 'wadis', 'sheets', 'night', 'ridges', 'print', 'water', 'name'].flatMap((plate) => [
    { name: `still-${plate}`, out: `map/stills/${plate}.webp`, plate, ...WIDE, quality: 0.72 },
    { name: `still-${plate}-tall`, out: `map/stills/${plate}-tall.webp`, plate, ...TALL, quality: 0.72 },
  ]),
];

const wanted = process.argv.slice(2), mine = (name) => !wanted.length || wanted.some((w) => name.startsWith(w));
const server = await base(process.env.BASE), browser = await launch(), { draw } = await studio(browser, server.url);
for (const { name, out, ...job } of jobs.filter((j) => mine(j.name))) {
  const file = path.join(PUBLIC, out);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await draw(job));
  console.log(`${name.padEnd(20)} ${out.padEnd(30)} ${Math.round(fs.statSync(file).size / 1024)} KB`);
}
if (mine('icon')) {
  // the phone's home screen rounds the corners itself
  const svg = fs.readFileSync(path.join(PUBLIC, 'favicon.svg'), 'utf8').replace(/ rx="\d+"/, ''), page = await browser.newPage({ viewport: { width: 180, height: 180 } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:180px;height:180px}</style>${svg}`);
  await page.screenshot({ path: path.join(PUBLIC, 'apple-touch-icon.png') });
  console.log('icon                 apple-touch-icon.png');
}
await browser.close();
await server.close();
