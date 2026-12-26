// Makes the landscapes in public/map/land/ from real elevation data.
//
//   node tools/land.mjs [coast] [massif] [dunes]      (all three by default)
//
// The source is SRTM, one arc-second (about 30 m), from NASA and the USGS, which is in the public domain. The
// tiles are read from .land-cache/, or downloaded into it from the public Terrain Tiles bucket on AWS.
//
// Each landscape becomes one small file, a 1024 × 1024 picture of heights packed as a wavelet. The finest detail
// comes last, so a phone can stop at 512 × 512. public/map/land.js reads them.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from './lib.mjs';
import { N, write } from './pack.mjs';

const CACHE = path.join(ROOT, '.land-cache');
const SOURCE = 'https://elevation-tiles-prod.s3.amazonaws.com/skadi';

// bounds in degrees; smooth is in source pixels; step is the coarsest height error allowed, in metres
const PLACES = {
  coast: { lat: [26.0, 26.45], lon: [56.09, 56.59], smooth: 1.7, step: 5, sea: true },        // Musandam
  massif: { lat: [25.665, 26.025], lon: [55.955, 56.355], smooth: 1.9, step: 5, sea: true, wadis: true }, // Jebel Jais, Wadi Bih
  dunes: { lat: [22.25, 22.694], lon: [54.167, 54.611], smooth: 2.6, step: 1.1, level: 60 },  // Liwa
};

// ---------------------------------------------------------------- reading the tiles
async function tile(lat, lon) {
  const name = `N${lat}E${String(lon).padStart(3, '0')}`;
  const file = path.join(CACHE, `${name}.hgt.gz`);
  if (!fs.existsSync(file)) {
    console.log('downloading', name);
    const res = await fetch(`${SOURCE}/N${lat}/${name}.hgt.gz`);
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const raw = zlib.gunzipSync(fs.readFileSync(file));
  return (row, col) => raw.readInt16BE((row * 3601 + col) * 2);
}

/** Heights between the bounds, north at the top, one value per arc-second. */
async function read({ lat, lon }) {
  const top = Math.round(lat[1] * 3600), left = Math.round(lon[0] * 3600);
  const h = Math.round((lat[1] - lat[0]) * 3600), w = Math.round((lon[1] - lon[0]) * 3600);
  const a = new Float32Array(w * h), tiles = new Map();
  for (let y = 0; y < h; y++) {
    const ls = top - y, la = Math.ceil(ls / 3600) - 1, row = (la + 1) * 3600 - ls;
    for (let x = 0; x < w; x++) {
      const os = left + x, lo = Math.floor(os / 3600), key = la * 1000 + lo;
      if (!tiles.has(key)) tiles.set(key, await tile(la, lo));
      a[y * w + x] = tiles.get(key)(row, os - lo * 3600);
    }
  }
  return { a, w, h };
}

// ---------------------------------------------------------------- image tools
function gaussian({ a, w, h }, sigma) {
  const r = Math.ceil(sigma * 3), k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const t = new Float32Array(w * h), out = new Float32Array(w * h);
  const at = (i, n) => (i < 0 ? -i - 1 : i >= n ? 2 * n - 1 - i : i);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    if (x >= r && x < w - r) for (let i = -r; i <= r; i++) s += a[y * w + x + i] * k[i + r];
    else for (let i = -r; i <= r; i++) s += a[y * w + at(x + i, w)] * k[i + r];
    t[y * w + x] = s;
  }
  for (let y = 0; y < h; y++) for (let i = -r; i <= r; i++) {
    const src = at(y + i, h) * w, dst = y * w, c = k[i + r];
    for (let x = 0; x < w; x++) out[dst + x] += t[src + x] * c;
  }
  return { a: out, w, h };
}
const disk = (r) => {
  const o = [];
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + 0.5) o.push([x, y]);
  return o;
};
function morph(m, w, h, shape, grow) {   // dilate or erode; outside the picture counts as unset
  const out = new Uint8Array(w * h).fill(grow ? 0 : 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [dx, dy] of shape) {
    const X = x + dx, Y = y + dy, v = X >= 0 && Y >= 0 && X < w && Y < h ? m[Y * w + X] : grow ? 0 : 1;
    if (grow ? v : !v) { out[y * w + x] = grow ? 1 : 0; break; }
  }
  return out;
}
/** Sets every patch of `value` smaller than `min` to the other value. */
function despeckle(m, w, h, value, min) {
  const seen = new Uint8Array(w * h), stack = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || m[s] !== value) continue;
    const patch = [s]; seen[s] = 1; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < w * h && !seen[j] && m[j] === value) { seen[j] = 1; patch.push(j); stack.push(j); }
      }
    }
    if (patch.length < min) for (const i of patch) m[i] = value ? 0 : 1;
  }
  return m;
}
/** Distance in pixels to the nearest set pixel (Felzenszwalb and Huttenlocher). */
function distance(m, w, h) {
  const INF = 1e12, f = new Float64Array(w * h), n = Math.max(w, h);
  for (let i = 0; i < w * h; i++) f[i] = m[i] ? 0 : INF;
  const d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n);
  const pass = (len, get, set) => {
    for (let i = 0; i < len; i++) g[i] = get(i);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s;
      do { const p = v[k]; s = (g[q] + q * q - g[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + g[v[k]]; }
    for (let i = 0; i < len; i++) set(i, d[i]);
  };
  for (let x = 0; x < w; x++) pass(h, (i) => f[i * w + x], (i, q) => { f[i * w + x] = q; });
  for (let y = 0; y < h; y++) pass(w, (i) => f[y * w + i], (i, q) => { f[y * w + i] = q; });
  return Float32Array.from(f, Math.sqrt);
}
function resample({ a, w, h }, n) {   // Catmull–Rom
  const out = new Float32Array(n * n), cr = (t) => [
    -0.5 * t + t * t - 0.5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, 0.5 * t + 2 * t * t - 1.5 * t ** 3, -0.5 * t * t + 0.5 * t ** 3];
  const lim = (i, m) => Math.min(m - 1, Math.max(0, i));
  for (let y = 0; y < n; y++) {
    const sy = (y + 0.5) * h / n - 0.5, y0 = Math.floor(sy), ky = cr(sy - y0);
    for (let x = 0; x < n; x++) {
      const sx = (x + 0.5) * w / n - 0.5, x0 = Math.floor(sx), kx = cr(sx - x0);
      let s = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += a[lim(y0 - 1 + j, h) * w + lim(x0 - 1 + i, w)] * ky[j] * kx[i];
      out[y * n + x] = s;
    }
  }
  return out;
}

// ---------------------------------------------------------------- the shoreline
// Where the radar saw no land, the tiles are filled in with smooth ramps, so the shore is not simply where the
// height is zero. True land is rough at the scale of a pixel, and that is what tells the two apart.
function landMask({ a, w, h }) {
  const rough = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, dx = Math.abs(a[i - 1] - 2 * a[i] + a[i + 1]), dy = Math.abs(a[i - w] - 2 * a[i] + a[i + w]);
    rough[i] = dx >= 1.5 || dy >= 1.5 ? 1 : 0;
  }
  const share = new Float32Array(w * h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    let s = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) s += rough[(y + j) * w + x + i];
    share[y * w + x] = s / 25;
  }
  const at = (t) => Uint8Array.from(a, (v, i) => (v > 2 && share[i] > t ? 1 : 0));
  const near = at(0.4), d3 = disk(3), d1 = disk(1).concat([[1, 1], [1, -1], [-1, 1], [-1, -1]]);
  let m = morph(morph(at(0.55), w, h, d3, false), w, h, d3, true);
  despeckle(m, w, h, 1, 90);
  for (let k = 0; k < 2; k++) m = morph(m, w, h, d1, true).map((v, i) => v && (m[i] || near[i]) ? 1 : 0);
  m = morph(morph(m, w, h, d3, true), w, h, d3, false);
  despeckle(m, w, h, 0, 500);   // valley floors
  return despeckle(m, w, h, 1, 90);
}

/** Height and signed distance from the shore (positive on land), both N × N. The distance is in pixels of N. */
function coastal(src, smooth) {
  const { w, h } = src, m = landMask(src);
  const inner = distance(m.map((v) => 1 - v), w, h), outer = distance(m, w, h);
  const raw = { a: inner.map((v, i) => v - outer[i]), w, h };
  // near the shore the water lines follow it closely; further out they are drawn more simply
  const near = gaussian(raw, 2).a, mid = gaussian(raw, 7).a, far = gaussian(raw, 18).a;
  const step = (v) => Math.min(1, Math.max(0, v));
  const shore = near.map((v, i) => {
    const d = -raw.a[i], k = step(d / 60), k2 = step((d - 60) / 160);
    return (v * (1 - k) + mid[i] * k) * (1 - k2) + far[i] * k2;
  });
  const land = gaussian({ a: src.a.map((v, i) => (m[i] ? Math.max(v, 3) : 0)), w, h }, smooth);
  const S = resample({ a: shore, w, h }, N).map((v) => v * N / h);
  const H = resample(land, N).map((v, i) => (S[i] > 0 ? Math.max(v, 0) : 0));
  return { H, S };
}

// ---------------------------------------------------------------- the wadis
// Water runs downhill: fill the hollows from the sea inwards, send every cell's water to its steepest neighbour,
// and add it up. The cells that gather enough of it are the streams.
function wadis(H, S, least = 170) {
  const n = N, F = Float64Array.from(H), down = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n), order = [];
  const near = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
  const heap = [], less = (i, j) => F[i] < F[j];
  const push = (v) => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], heap[i])) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } }
    return top;
  };
  for (let i = 0; i < n * n; i++) if (S[i] <= 0) done[i] = 1;
  for (let i = 0; i < n * n; i++) {
    if (S[i] <= 0) continue;
    const x = i % n, y = (i / n) | 0;
    if (x === 0 || y === 0 || x === n - 1 || y === n - 1 || S[i - 1] <= 0 || S[i + 1] <= 0 || S[i - n] <= 0 || S[i + n] <= 0) { done[i] = 1; push(i); }
  }
  while (heap.length) {
    const i = pop(); order.push(i);
    const x = i % n, y = (i / n) | 0;
    for (const [dx, dy] of near) {
      const X = x + dx, Y = y + dy, j = Y * n + X;
      if (X < 0 || Y < 0 || X >= n || Y >= n || done[j]) continue;
      done[j] = 1; F[j] = Math.max(F[j], F[i] + 1e-4); down[j] = i; push(j);
    }
  }
  const water = new Float64Array(n * n).fill(1);
  for (const i of order) {
    if (down[i] < 0) continue;
    const x = i % n, y = (i / n) | 0; let best = 0;
    for (const [dx, dy] of near) {
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= n || Y >= n) continue;
      const s = (F[i] - F[Y * n + X]) / (dx && dy ? Math.SQRT2 : 1);
      if (s > best) { best = s; down[i] = Y * n + X; }
    }
  }
  for (let k = order.length - 1; k >= 0; k--) if (down[order[k]] >= 0) water[down[order[k]]] += water[order[k]];
  // the largest catchment is Wadi Bih's; keep only what runs into it
  let mouth = 0; for (const i of order) if (down[i] < 0 && water[i] > water[mouth]) mouth = i;
  const mine = new Uint8Array(n * n), dist = new Float64Array(n * n);
  mine[mouth] = 1;
  for (const i of order) if (down[i] >= 0 && mine[down[i]]) { mine[i] = 1; dist[i] = dist[down[i]] + Math.hypot(i % n - down[i] % n, ((i / n) | 0) - ((down[i] / n) | 0)); }
  const feeds = new Uint8Array(n * n);
  for (const i of order) if (mine[i] && water[i] >= least && down[i] >= 0) feeds[down[i]]++;
  const lines = [];
  for (const i of order) {
    if (!mine[i] || water[i] < least || feeds[i] === 1) continue;   // start at springs and just below each meeting
    const line = [i]; let j = down[i];
    while (j >= 0) { line.push(j); if (feeds[j] !== 1) break; j = down[j]; }
    if (line.length > 3) lines.push(line);
  }
  const far = Math.max(...lines.map((l) => dist[l[0]]));
  return { mouth, area: water[mouth], lines: lines.map((l) => smoothLine(l.map((i) => [i % n + 0.5, ((i / n) | 0) + 0.5, water[i], dist[i] / far]))) };
}
function smoothLine(p) {
  for (let k = 0; k < 6; k++) p = p.map((q, i) => (i && i < p.length - 1 ? [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4, q[2], q[3]] : q));
  return p.filter((_, i) => i % 3 === 0 || i === p.length - 1);
}
/** x, y (0–65535 across the picture), distance from the mouth (0–255), and width (0–255), line by line. */
function packWadis({ lines, area }) {
  const points = lines.reduce((s, l) => s + l.length, 0), b = Buffer.alloc(4 + lines.length * 2 + points * 6);
  b.writeUInt16LE(lines.length, 0); b.writeUInt16LE(points, 2);
  let o = 4; for (const l of lines) { b.writeUInt16LE(l.length, o); o += 2; }
  for (const l of lines) for (const [x, y, w, d] of l) {
    b.writeUInt16LE(Math.round(x / N * 65535), o); b.writeUInt16LE(Math.round(y / N * 65535), o + 2);
    b.writeUInt8(Math.round(d * 255), o + 4); b.writeUInt8(Math.round(Math.sqrt(w / area) * 255), o + 5); o += 6;
  }
  return b;
}

// ---------------------------------------------------------------- make them
const wanted = process.argv.slice(2);
for (const [name, p] of Object.entries(PLACES)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const src = await read(p);
  console.log(name, `${src.w} × ${src.h}`, `${((p.lat[1] - p.lat[0]) * 111.2).toFixed(1)} km north to south`);
  if (p.sea) {
    const { H, S } = coastal(src, p.smooth);
    console.log('  highest', Math.max(...Array.from({ length: N }, (_, y) => Math.max(...H.subarray(y * N, y * N + N)))).toFixed(0), 'm');
    let lines;
    if (p.wadis) { const w = wadis(H, S); lines = packWadis(w); console.log(`  wadis: ${w.lines.length} lines, catchment ${(w.area * ((p.lat[1] - p.lat[0]) * 111.2 / N) ** 2).toFixed(0)} km²`); }
    write(name, [[H, p.step], [S, 0.4]], lines);
  } else {
    // the ground under the dunes rises to the south; most of that is taken out, so the dunes read evenly
    const wide = gaussian(src, p.level).a, near = gaussian(src, p.smooth);
    const a = near.a.map((v, i) => v - wide[i] * 0.75), low = Float32Array.from(a).sort()[Math.floor(a.length * 0.002)];
    const H = resample({ ...near, a: a.map((v) => Math.max(0, v - low)) }, N);
    console.log('  highest', Math.max(...Array.from({ length: N }, (_, y) => Math.max(...H.subarray(y * N, y * N + N)))).toFixed(0), 'm');
    write(name, [[H, p.step]]);
  }
}
