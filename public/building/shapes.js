// Draws shapes or words on a hidden canvas and asks the worker how far every point is from their edges.
import { field } from './distance.js';

let worker = null, next = 0; const waiting = new Map();
try {
  worker = new Worker(new URL('./distance.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data.r); waiting.delete(data.id); };
  worker.onerror = () => { worker = null; waiting.forEach((done, id) => { const j = done.job; waiting.delete(id); done(field(j.alpha, j.w, j.h)); }); };
} catch { worker = null; }

function distance(alpha, w, h) {
  if (!worker) return Promise.resolve(field(alpha, w, h));
  return new Promise((resolve) => { const id = next++; const done = (r) => resolve(r); done.job = { alpha, w, h }; waiting.set(id, done); worker.postMessage({ id, alpha, w, h }); });
}

// paint(ctx) draws in black on transparent; returns signed distance in canvas texels, positive inside the ink
export function measure(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; paint(x);
  const d = x.getImageData(0, 0, w, h).data, alpha = new Uint8Array(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
  return distance(alpha, w, h);
}

export function ringPath(rings, k) {
  const p = new Path2D();
  for (const r of rings) { for (let i = 0; i < r.length; i += 2) p[i ? 'lineTo' : 'moveTo'](r[i] * k, r[i + 1] * k); p.closePath(); }
  return p;
}
