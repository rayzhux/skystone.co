// Lettering as a distance field, so a word can be set into the stone, stirred with it, and stay sharp.

const INF = 1e20;
/** Exact Euclidean distance transform (Felzenszwalb and Huttenlocher), one row or column at a time. */
function edt1d(f, d, v, z, n) {
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1, k = 0; q < n; q++) {
    let s;
    do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    d[q] = (q - r) * (q - r) + f[r];
  }
}
function edt(grid, w, h) {
  const n = Math.max(w, h);
  const f = new Float64Array(n), d = new Float64Array(n), z = new Float64Array(n + 1), v = new Uint16Array(n);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1d(f, d, v, z, h);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    edt1d(f, d, v, z, w);
    for (let x = 0; x < w; x++) grid[y * w + x] = Math.sqrt(d[x]);
  }
}

/**
 * Draw lines of text and return a signed distance texture.
 * Values run -1 to 1 (positive inside). Lines are stacked upwards from the last, and the ink can be fitted to a
 * width with `place`.
 */
export function createWord(gl, lines, { font, size = 260, tracking = 0, leading = 0.86, pad = 0.16, align = 'left' }) {
  const c = document.createElement('canvas');
  let g = c.getContext('2d', { willReadFrequently: true });
  const set = () => { g.font = font(size); g.textBaseline = 'alphabetic'; if ('letterSpacing' in g) g.letterSpacing = `${tracking * size}px`; };
  set();
  const m = lines.map((t) => g.measureText(t));
  const left = Math.max(...m.map((x) => x.actualBoundingBoxLeft)), right = Math.max(...m.map((x) => x.actualBoundingBoxRight));
  const asc = m[0].actualBoundingBoxAscent, desc = m[m.length - 1].actualBoundingBoxDescent;
  const p = Math.ceil(pad * size);
  const inkW = left + right, inkH = asc + desc + (lines.length - 1) * leading * size;
  const w = (c.width = Math.ceil(inkW + p * 2)), h = (c.height = Math.ceil(inkH + p * 2));
  g = c.getContext('2d', { willReadFrequently: true });
  set();
  g.fillStyle = '#fff';
  lines.forEach((t, i) => {
    const wd = m[i].actualBoundingBoxRight + m[i].actualBoundingBoxLeft;
    const off = align === 'right' ? inkW - wd : align === 'center' ? (inkW - wd) / 2 : 0;
    g.fillText(t, p + m[i].actualBoundingBoxLeft + off, p + asc + i * leading * size);
  });
  const px = g.getImageData(0, 0, w, h).data;
  const outer = new Float64Array(w * h), inner = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = px[i * 4 + 3] / 255;
    outer[i] = a >= 1 ? 0 : a <= 0 ? INF : Math.max(0, 0.5 - a) ** 2;
    inner[i] = a >= 1 ? INF : a <= 0 ? 0 : Math.max(0, a - 0.5) ** 2;
  }
  edt(outer, w, h);
  edt(inner, w, h);
  const out = new Float32Array(w * h);
  const range = pad * size; // distances are clamped to the padding
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const d = (inner[i] - outer[i]) / range; // positive inside
    out[(h - 1 - y) * w + x] = Math.max(-1, Math.min(1, d));
  }
  // a light blur takes out the ripple that antialiased edges leave in the distances
  for (const [dx, dy] of [[1, 0], [0, w], [1, 0], [0, w]]) {
    const step = dx + dy;
    const prev = out.slice(0, step);
    for (let i = step; i < w * h - step; i++) { const v = out[i], k = i % step; const n = (prev[k] + 2 * v + out[i + step]) / 4; prev[k] = v; out[i] = n; }
  }
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, out);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  // points: a scatter of places inside the letters, for asking how much of the word can be seen
  const points = [], step = Math.max(6, Math.round(size / 9));
  for (let y = step >> 1; y < h; y += step) for (let x = step >> 1; x < w; x += step) if (out[y * w + x] > 0.05) points.push([x / w, y / h]);
  // box is where the ink sits; range is the largest distance held, as a fraction of the texture's height
  return { tex, aspect: w / h, box: { x: p / w, y: p / h, w: inkW / w, h: inkH / h }, range: range / h, points, dispose: () => gl.deleteTexture(tex) };
}

/** GLSL: lettering set into the stone in mother of pearl, with a fine line of metal around it. */
export const INLAY = `
uniform sampler2D uWord;
uniform vec4 uWordBox;                 // x, y, width, height of the lettering in slab units
uniform float uWordOn, uWordRange, uWordFat;
uniform vec2 uSunAt;                   // where the light comes from

// signed distance to the lettering, in device pixels, positive inside
float letters(vec2 wp){
  vec2 q = clamp((wp - uWordBox.xy) / uWordBox.zw, 0., 1.);
  return textureLod(uWord, q, 0.).r * uWordRange * uWordBox.w * uRes.y + uWordFat * uPx;
}
vec3 pearl(vec2 wp, vec2 p){
  vec4 n1 = broad(wp * vec2(.62, 1.1) + 3.);
  float n2 = nz(wp, vec2(3.1, 1.2), n1.rg * .35).g;
  float ph = n1.r * 2.2 + n2 * .5 + dot(wp, vec2(.7, 1.5)) + dot(uLight.xy, vec2(.55, .4)) + uTime * .012;
  vec3 irid = .5 + .5 * cos(6.2831 * (ph + vec3(0., .33, .67)));
  vec3 c = mix(vec3(.80, .775, .73), ramp(.96) * .82, .4);
  c *= (.92 + .13 * n2) * mix(vec3(1.), .74 + .5 * irid, .26);
  vec2 l = p - uLight.xy;
  return c + .10 * smoothstep(.62, .9, n1.g) + .10 * exp(-dot(l, l) / .02) * uLight.z;
}
// wp: where we are in the lettering (after any stirring); p: where we are on the screen
void inlay(inout vec3 c, vec2 wp, vec2 p, float amount){
  float raw = letters(wp);
  vec2 g = vec2(dFdx(raw), dFdy(raw));
  float sd = raw / clamp(length(g), .35, 40.);          // stays sharp however far it is stretched
  if (amount <= 0. || sd < -60. * uPx) return;
  float inside = smoothstep(-.6, .6, sd), edge = 1.15 * uPx;
  float line = smoothstep(-edge - .6, -edge + .6, sd) * (1. - inside);
  vec2 ld = normalize(uSunAt - p + 1e-4);
  float facing = dot(-g, ld) / max(length(g), 1e-3), bev = exp(-max(sd, 0.) / (1.6 * uPx));
  vec3 k = pearl(wp, p);
  k *= 1. - .30 * bev * max(-facing, 0.);
  k += .16 * bev * max(facing, 0.);
  float sh = letters(wp + ld * 5. * uPx / uRes.y);
  c *= 1. - .55 * smoothstep(-9. * uPx, uPx, sh) * (1. - inside) * amount;
  c = mix(c, metal(p, .05), line * amount);
  c = mix(c, k, inside * amount);
}
`;

/** The best place for a word on a piece: above its label or beside it, whichever lets it be larger. */
export function seat(word, zone, view, most = 1) {
  const a = view.aspect, m = Math.max(22, view.w * 0.045) / view.h, top = zone.H - 86 / view.h, l = zone.label;
  const ratio = (word.box.w * word.aspect) / word.box.h;
  const rooms = [[-a / 2 + m, l ? l.y1 + 0.045 : 0.1, a / 2 - m, top]];
  if (l && l.x1 < a / 2 - 0.5) rooms.push([l.x1 + m, 0.09, a / 2 - m, top]);
  let best = null;
  for (const [x0, y0, x1, y1] of rooms) {
    const w = Math.min((x1 - x0) * most, (y1 - y0) * ratio * most);
    if (!best || w > best.w * 1.04) best = { w, x: (x0 + x1 - w) / 2, y: (y0 + y1 - w / ratio) / 2 };
  }
  return place(word, best.x, best.y, best.w);
}

/** Fit a word into a width, with its ink starting at (x, y). Returns the uniforms INLAY needs. */
export function place(word, x, y, width) {
  const w = width / word.box.w, h = w / word.aspect;
  return { uWord: word.tex, uWordBox: [x - word.box.x * w, y - word.box.y * h, w, h], uWordRange: word.range, uWordOn: 1, uWordFat: 0, inkH: word.box.h * h };
}
