// Turns filled shapes into distance fields: every texel says how far it is from the nearest edge.
// Runs in a worker; `field` is also exported for browsers where the worker cannot start.
const INF = 1e20;

function line(f, d, v, z, n, at, step) {
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 0; q < n; q++) d[q] = f[at + q * step];
  for (let q = 1; q < n; q++) {
    let s;
    do { const r = v[k]; s = (d[q] - d[r] + q * q - r * r) / (2 * (q - r)); } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k]; f[at + q * step] = d[r] + (q - r) * (q - r); }
}
function edt(g, w, h) {
  const n = Math.max(w, h), d = new Float64Array(n), v = new Uint32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) line(g, d, v, z, h, x, w);
  for (let y = 0; y < h; y++) line(g, d, v, z, w, y * w, 1);
}
// alpha: coverage 0..255. Returns signed distance in texels, positive inside.
export function field(alpha, w, h) {
  const n = w * h, out = new Float64Array(n), inn = new Float64Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = alpha[i] / 255;
    if (a >= 1) { out[i] = 0; inn[i] = INF; } else if (a <= 0) { out[i] = INF; inn[i] = 0; } else { const d = .5 - a; out[i] = d > 0 ? d * d : 0; inn[i] = d < 0 ? d * d : 0; }
  }
  edt(out, w, h); edt(inn, w, h);
  for (let i = 0; i < n; i++) r[i] = Math.sqrt(inn[i]) - Math.sqrt(out[i]);
  return r;
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data: { id, alpha, w, h } }) => { const r = field(alpha, w, h); self.postMessage({ id, r }, [r.buffer]); };
}
