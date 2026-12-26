// Makes public/map/land/name.bin, the last landscape on the page: the name itself, as an island.
//
//   node tools/name.mjs
//
// The word is set in the site's display face, and every point of a 1024 × 1024 picture is given its distance from
// the edge of the nearest letter, positive inside the letters and negative in the water around them.
import { launch } from './lib.mjs';
import { N, write } from './pack.mjs';

const FACE = 'Libre Caslon Display', WORD = 'Skystone', WIDTH = 0.76, SCALE = 4;

const browser = await launch();
const page = await browser.newPage();
await page.setContent(`<!doctype html><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${FACE.replace(/ /g, '+')}&display=block"><p style="font:40px '${FACE}'">${WORD}</p>`, { waitUntil: 'networkidle' });
const { mask, size } = await page.evaluate(async ([face, word, width, n]) => {
  await document.fonts.load(`100px "${face}"`, word);
  if (!document.fonts.check(`100px "${face}"`, word)) throw new Error('the display face did not load');
  const c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true });
  g.font = `1000px "${face}"`;
  const full = g.measureText(word), size = 1000 * (width * n) / (full.actualBoundingBoxRight + full.actualBoundingBoxLeft);
  g.font = `${size}px "${face}"`;
  const m = g.measureText(word);
  g.fillText(word, (n - (m.actualBoundingBoxRight + m.actualBoundingBoxLeft)) / 2 + m.actualBoundingBoxLeft, n / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const d = g.getImageData(0, 0, n, n).data, bits = new Uint8Array(n * n / 8);
  for (let i = 0; i < n * n; i++) if (d[i * 4 + 3] > 127) bits[i >> 3] |= 1 << (i & 7);
  let s = ''; for (let i = 0; i < bits.length; i += 32768) s += String.fromCharCode(...bits.subarray(i, i + 32768));
  return { mask: btoa(s), size: size / (n / 1024) };
}, [FACE, WORD, WIDTH, N * SCALE]);
await browser.close();

const M = N * SCALE, bits = Buffer.from(mask, 'base64'), inside = (i) => (bits[i >> 3] >> (i & 7)) & 1;

/** Exact distances to the nearest set point (Felzenszwalb and Huttenlocher), one axis at a time. */
function distance(set) {
  const d = new Float32Array(M * M); for (let i = 0; i < M * M; i++) d[i] = set(i) ? 0 : 1e12;
  const f = new Float64Array(M), v = new Int32Array(M), z = new Float64Array(M + 1);
  const pass = (from, stride) => {
    for (let i = 0; i < M; i++) f[i] = d[from + i * stride];
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < M; q++) {
      let s; do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * (q - p)); } while (s <= z[k] && --k >= 0);
      v[++k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0; for (let q = 0; q < M; q++) { while (z[k + 1] < q) k++; d[from + q * stride] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let x = 0; x < M; x++) pass(x, M);
  for (let y = 0; y < M; y++) pass(y * M, 1);
  return d;
}
const out = distance((i) => inside(i)), within = distance((i) => !inside(i)), S = new Float32Array(N * N);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  let sum = 0;
  for (let j = 0; j < SCALE; j++) for (let i = 0; i < SCALE; i++) { const k = (y * SCALE + j) * M + x * SCALE + i; sum += (out[k] ? 0.5 - Math.sqrt(out[k]) : Math.sqrt(within[k]) - 0.5); }
  S[y * N + x] = sum / SCALE ** 3;
}

// distances meet in sharp creases half way between two letters; further out the water smooths them over
const blur = (a, r) => {
  const o = Float32Array.from(a), line = new Float32Array(N);
  for (const [step, next] of [[1, N], [N, 1]]) for (let k = 0; k < N; k++) for (let turn = 0; turn < 3; turn++) {   // three box blurs come close to a Gaussian
    const at = (i) => k * next + Math.min(N - 1, Math.max(0, i)) * step;
    let sum = 0; for (let i = -r; i <= r; i++) sum += o[at(i)];
    for (let i = 0; i < N; i++) { line[i] = sum / (2 * r + 1); sum += o[at(i + r + 1)] - o[at(i - r)]; }
    for (let i = 0; i < N; i++) o[at(i)] = line[i];
  }
  return o;
};
const sea = S.map((d) => Math.min(d, 0)), RADII = [0, 2, 5, 11, 22, 40], soft = RADII.map((r) => (r ? blur(sea, r) : sea));
const calm = S.map((d, i) => {
  if (d > -8) return d;
  const want = Math.min(RADII.at(-1), (-d - 8) * 0.3); let k = 0; while (k < RADII.length - 2 && RADII[k + 1] < want) k++;
  const t = Math.min(1, (want - RADII[k]) / (RADII[k + 1] - RADII[k]));
  return soft[k][i] * (1 - t) + soft[k + 1][i] * t;
});
console.log(`${WORD}, ${size.toFixed(0)} px`);
write('name', [[calm, 0.12]]);
