// Reads the landscapes made by tools/land.mjs: real heights around Dubai, packed as a wavelet and gzipped.
// Runs in a worker, so unpacking a million heights never holds up the page.
//
// Give it { name, file, size }, where the file is its bytes or its address, and it answers { name, size, layers,
// lines }: the first layer is height in metres, the second (where there is sea) the distance from the shore in pixels
// of the full picture, positive on land. A file that holds only distances, like the name, is asked for with `raise`,
// and is given an even height.

const N = 1024, LEVELS = 5;
const A = [-1.586134342, -0.05298011854, 0.8829110762, 0.4435068522], K = 1.149604398;

/** One step of the inverse CDF 9/7 transform along a row or column of n values, spaced `stride` apart. */
function unlift(a, from, stride, n, e, o) {
  const m = n >> 1;
  for (let i = 0; i < m; i++) { e[i] = a[from + i * stride] / K; o[i] = a[from + (m + i) * stride] * K; }
  for (let s = 2; s >= 0; s -= 2) {
    const p = A[s + 1], q = A[s];
    e[0] -= p * 2 * o[0];
    for (let i = 1; i < m; i++) e[i] -= p * (o[i] + o[i - 1]);
    for (let i = 0; i < m - 1; i++) o[i] -= q * (e[i] + e[i + 1]);
    o[m - 1] -= q * 2 * e[m - 1];
  }
  for (let i = 0; i < m; i++) { a[from + 2 * i * stride] = e[i]; a[from + (2 * i + 1) * stride] = o[i]; }
}

function unpack(bytes, start, step, size) {
  const view = new DataView(bytes.buffer, bytes.byteOffset), a = new Float32Array(size * size);
  const bands = [[0, 0, N >> LEVELS]];
  for (let l = LEVELS; l > 0; l--) { const n = N >> l; bands.push([n, 0, n], [0, n, n], [n, n, n]); }
  let at = start + bands.length * 4;
  bands.forEach(([x0, y0, n], b) => {
    const large = view.getUint32(start + b * 4, true), lo = at, hi = at + n * n;
    at = hi + large * 4;
    if (Math.max(x0, y0) + n > size) return;   // finer than we were asked for
    let k = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let z = bytes[lo + y * n + x];
      if (z === 255) z += view.getUint32(hi + 4 * k++, true);
      if (z) a[(y0 + y) * size + x0 + x] = (z & 1 ? -(z + 1) / 2 : z / 2) * step;
    }
  });
  const e = new Float32Array(size >> 1), o = new Float32Array(size >> 1);
  for (let n = (N >> LEVELS) * 2; n <= size; n *= 2) {
    for (let x = 0; x < n; x++) unlift(a, x, size, n, e, o);
    for (let y = 0; y < n; y++) unlift(a, y * size, 1, n, e, o);
  }
  if (size < N) { const g = size / N; for (let i = 0; i < a.length; i++) a[i] *= g; }   // each level left out doubles the scale
  return a;
}

export async function read(file, size, raise = false) {
  const res = typeof file === 'string' ? await fetch(file) : new Response(file);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  const stream = res.body.pipeThrough(new DecompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer()), view = new DataView(bytes.buffer);
  const count = view.getUint32(0, true), layers = [];
  let at = 4 + count * 8;
  for (let i = 0; i < count; i++) {
    layers.push(unpack(bytes, at, view.getFloat32(8 + i * 8, true), size));
    at += view.getUint32(4 + i * 8, true);
  }
  if (raise) layers.unshift(layers[0].map((d) => (d > 0 ? 100 * (1 - Math.exp(-d / 9)) : 0)));
  return { size, layers, lines: at < bytes.length ? bytes.slice(at) : null };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data: { name, file, size, raise } }) => {
    try {
      const land = await read(file, size, raise);
      self.postMessage({ name, ...land }, [...land.layers.map((l) => l.buffer), ...(land.lines ? [land.lines.buffer] : [])]);
    } catch (error) {
      self.postMessage({ name, error: String(error) });
    }
  };
}
