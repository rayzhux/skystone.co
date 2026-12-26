// Makes public/map/land/stars.bin: every star visible to the naked eye, and the lines of the constellations.
//
//   node tools/stars.mjs
//
// The catalogue comes from d3-celestial by Olaf Frohn (BSD-3-Clause; see docs/MAP.md), which draws on Hipparcos.
// The files are read from .land-cache/, or downloaded into it. public/map/sky.js reads the result.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from './lib.mjs';

const CACHE = path.join(ROOT, '.land-cache');
const SOURCE = 'https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data';
async function json(name) {
  const file = path.join(CACHE, name);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, Buffer.from(await (await fetch(`${SOURCE}/${name}`)).arrayBuffer()));
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')).features;
}
const ra = (deg) => Math.round((((deg % 360) + 360) % 360) / 360 * 65535);
const dec = (deg) => Math.round(deg / 90 * 32767);
const byte = (v) => Math.min(255, Math.max(0, Math.round(v)));

const stars = (await json('stars.6.json'))
  .map((f) => ({ at: f.geometry.coordinates, mag: f.properties.mag, bv: parseFloat(f.properties.bv) || 0 }))
  .sort((a, b) => a.mag - b.mag);   // brightest first, so a phone can take the first few thousand
const figures = (await json('constellations.lines.json')).flatMap((f) => f.geometry.coordinates).filter((l) => l.length > 1);
const points = figures.reduce((s, l) => s + l.length, 0);

const b = Buffer.alloc(6 + stars.length * 6 + figures.length + points * 4);
b.writeUInt16LE(stars.length, 0); b.writeUInt16LE(figures.length, 2); b.writeUInt16LE(points, 4);
let o = 6;
for (const s of stars) {
  b.writeUInt16LE(ra(s.at[0]), o); b.writeInt16LE(dec(s.at[1]), o + 2);
  b.writeUInt8(byte((s.mag + 2) * 30), o + 4); b.writeUInt8(byte((s.bv + 0.4) / 2.4 * 255), o + 5); o += 6;
}
for (const l of figures) b.writeUInt8(l.length, o++);
for (const l of figures) for (const p of l) { b.writeUInt16LE(ra(p[0]), o); b.writeInt16LE(dec(p[1]), o + 2); o += 4; }
const out = path.join(ROOT, 'public/map/land/stars.bin'), data = zlib.gzipSync(b, { level: 9 });
fs.writeFileSync(out, data);
console.log(`${stars.length} stars, ${figures.length} lines: ${(data.length / 1024).toFixed(0)} KB`);
