// Packs 1024 × 1024 pictures for public/map/land.js: a CDF 9/7 wavelet, one quantiser step, and gzip. The finest
// detail comes last, so a phone can stop at 512 × 512.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from './lib.mjs';

const OUT = path.join(ROOT, 'public/map/land');
export const N = 1024;

const A = [-1.586134342, -0.05298011854, 0.8829110762, 0.4435068522], K = 1.149604398;
function lift(get, set, n) {
  const m = n / 2, e = new Float64Array(m), o = new Float64Array(m);
  for (let i = 0; i < m; i++) { e[i] = get(2 * i); o[i] = get(2 * i + 1); }
  for (let s = 0; s < 4; s += 2) {
    for (let i = 0; i < m; i++) o[i] += A[s] * (e[i] + e[Math.min(m - 1, i + 1)]);
    for (let i = 0; i < m; i++) e[i] += A[s + 1] * (o[i] + o[Math.max(0, i - 1)]);
  }
  for (let i = 0; i < m; i++) { set(i, e[i] * K); set(m + i, o[i] / K); }
}
const LEVELS = 5;
/** Counts of large values for every band, then every band from coarse to fine. */
function pack(a, step) {
  const c = Float64Array.from(a);
  for (let l = 0; l < LEVELS; l++) {
    const n = N >> l;
    for (let y = 0; y < n; y++) lift((i) => c[y * N + i], (i, v) => { c[y * N + i] = v; }, n);
    for (let x = 0; x < n; x++) lift((i) => c[i * N + x], (i, v) => { c[i * N + x] = v; }, n);
  }
  const bands = [[0, 0, N >> LEVELS]];
  for (let l = LEVELS; l > 0; l--) { const n = N >> l; bands.push([n, 0, n], [0, n, n], [n, n, n]); }
  const counts = Buffer.alloc(bands.length * 4), body = [];
  bands.forEach(([x0, y0, n], b) => {   // small values as bytes, the few large ones after them
    const lo = Buffer.alloc(n * n), hi = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const q = Math.round(c[(y0 + y) * N + x0 + x] / step), z = q >= 0 ? 2 * q : -2 * q - 1;
      lo[y * n + x] = Math.min(z, 255); if (z >= 255) hi.push(z - 255);
    }
    const h = Buffer.alloc(hi.length * 4); hi.forEach((v, i) => h.writeUInt32LE(v, i * 4));
    counts.writeUInt32LE(hi.length, b * 4); body.push(lo, h);
  });
  return Buffer.concat([counts, ...body]);
}
/** A file is the number of layers, each layer's length and quantiser step, the layers, and any lines. */
export function write(name, layers, lines = Buffer.alloc(0)) {
  const packed = layers.map(([a, step]) => pack(a, step)), head = Buffer.alloc(4 + layers.length * 8);
  head.writeUInt32LE(layers.length, 0);
  layers.forEach(([, step], i) => { head.writeUInt32LE(packed[i].length, 4 + i * 8); head.writeFloatLE(step, 8 + i * 8); });
  const data = zlib.gzipSync(Buffer.concat([head, ...packed, lines]), { level: 9 }), file = path.join(OUT, `${name}.bin`);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(file, data);
  console.log(`  ${path.relative(ROOT, file)}  ${(data.length / 1024).toFixed(0)} KB`);
}
