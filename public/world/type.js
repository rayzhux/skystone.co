// Words that live in the world. The wordmark and the stage numerals are solid letters, extruded from the font's own
// outlines; the discipline titles are set from the webfont into an atlas and stand in the scene letter by letter.
// Both are depth-tested, fogged and focused like everything else.
import { createBuffer, createVAO, createTexture, startProgram } from './gl.js';
import { FRAME, COMMON, SKY, SHADOW } from './glsl.js';
import G from './glyphs.js';

const BAND = 0.05;     // em: how far in from its edge a letter knows where the edge is
const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler3D;\n';

const SOLID_VS = HEAD + FRAME + COMMON + `
layout(location = 0) in vec3 aPos;     // em units, z 0 at the face
layout(location = 1) in vec4 aNrm;     // w: 1 on the face
layout(location = 2) in float aLetter; // 0..1 along the word
uniform mat4 uModel;
uniform float uDeep, uRise;
out vec3 vW, vN;
out vec3 vP;
flat out float vFace, vShow;
void main() {
  vec3 p = aPos * vec3(1.0, 1.0, uDeep);
  float s = smoothstep(0.0, 1.0, clamp(uRise * 1.7 - aLetter * 0.7, 0.0, 1.0));
  p.y -= (1.0 - s) * 1.05;
  vec4 w = uModel * vec4(p, 1.0);
  vW = w.xyz; vN = normalize(mat3(uModel) * aNrm.xyz); vP = vec3(aPos.xy, aLetter); vFace = step(0.5, aNrm.w); vShow = s;
  gl_Position = uVP * w;
}`;
const SOLID_FS = HEAD + FRAME + COMMON + SKY + SHADOW + `
in vec3 vW, vN, vP;
flat in float vFace, vShow;
uniform mat4 uModel;
uniform vec3 uFaceCol, uSideCol;
uniform float uSunward;
uniform vec4 uBox;            // where the edge map sits, in em: x, y, 1 / width, 1 / height
uniform sampler2D uEdge;      // direction in from the nearest edge, and how far
uniform sampler3D uNoise;
out vec4 o;
void main() {
  vec3 V = normalize(vW - uCam.xyz), N = normalize(vN);
  float cs = max(dot(V, uSun.xyz), 0.0), toSun = pow(cs, 90.0), glow = pow(cs, 14.0);
  vec3 c;
  if (vFace > 0.5) {
    // a chamfer runs round every face and catches the light that comes from behind
    vec3 e = texture(uEdge, (vP.xy - uBox.xy) * uBox.zw).rgb;
    float d = e.b * ${BAND.toFixed(3)}, b = 1.0 - smoothstep(0.004, 0.017, d);
    vec2 out2 = -(e.rg * 2.0 - 1.0);
    vec3 B = normalize(mat3(uModel) * vec3(out2 * b * 1.3, 1.0));
    float g = texture(uNoise, vec3(vP.xy * 1.7, 0.2)).g, fine = texture(uNoise, vec3(vP.xy * 6.0, 0.6)).g;
    float grain = 0.86 + 0.16 * g + 0.10 * fine;
    vec3 side = normalize(uSun.xyz - V * dot(V, uSun.xyz) + 1e-5);
    float facing = sat(dot(normalize(mat3(uModel) * vec3(out2, 0.0) + 1e-5), side));
    c = uFaceCol * grain * (0.62 + 0.55 * smoothstep(-0.05, 0.75, vP.y)) * (1.0 - 0.35 * b);
    c += uSunCol.rgb * (glow * 0.05 + toSun * 0.22) * uSunward;
    c += (uSunCol.rgb * facing * (0.10 + 0.9 * glow + 1.6 * toSun) + env(reflect(V, B), 0.5) * 0.30) * b * uSunward;
  } else {
    float nl = sat(dot(N, uSun.xyz));
    c = uSideCol * (sky(N) * 0.8 + uSunCol.rgb * (nl * 0.6 + glow * 0.25)) + env(reflect(V, N), 0.7) * 0.12;
  }
  o = vec4(c, 1.0);
}`;

const WORD_VS = HEAD + FRAME + COMMON + `
layout(location = 0) in vec4 aBox;   // x, y (em), u, v
layout(location = 1) in vec4 aLet;   // letter centre x, index 0..1, hash, line
uniform mat4 uModel;
uniform float uShow, uGone, uLine;
out vec2 vUv;
out vec3 vW;
flat out float vA;
void main() {
  // letters turn up out of the dark one after another, and leave the same way
  float a = clamp(uShow * 1.6 - aLet.y * 0.6, 0.0, 1.0), b = clamp(uGone * 1.6 - aLet.y * 0.6, 0.0, 1.0);
  a = 1.0 - pow(1.0 - a, 4.0); b = b * b * b;
  vec3 p = vec3(aBox.xy, 0.0);
  float turn = (1.0 - a) * 1.5 - b * 1.3;
  p.x -= aLet.x;
  p = vec3(p.x * cos(turn), p.y, -p.x * sin(turn));
  p.x += aLet.x;
  p.y += -(1.0 - a) * 0.42 + b * 0.3;
  p.z += (1.0 - a) * (1.2 + aLet.z) - b * 1.4;
  vec4 w = uModel * vec4(p, 1.0);
  vW = w.xyz; vUv = aBox.zw; vA = a * (1.0 - b);
  gl_Position = abs(aLet.w - uLine) < 0.5 ? uVP * w : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const WORD_FS = HEAD + FRAME + COMMON + `
in vec2 vUv;
in vec3 vW;
flat in float vA;
uniform sampler2D uAtlas;
uniform highp sampler2D uDepth;
uniform vec4 uCol;            // as it should look on screen
uniform vec2 uOut;
out vec4 o;
float ahead(vec2 uv, float z) { return step(z - 1e-6, textureLod(uDepth, uv, 0.0).r); }
void main() {
  float a = texture(uAtlas, vUv).r;
  a = clamp((a - 0.5) / max(fwidth(a), 1e-3) * 0.9 + 0.5, 0.0, 1.0) * vA * uCol.a;
  if (a < 0.004) discard;
  // whatever stands nearer hides the letter, along a soft edge like the lens gives everything that near
  vec2 uv = gl_FragCoord.xy / uOut, r = 1.5 * uRes.zw;
  float z = gl_FragCoord.z;
  float seen = (ahead(uv, z) * 2.0 + ahead(uv + vec2(r.x, r.y * 0.4), z) + ahead(uv + vec2(-r.x, -r.y * 0.4), z)
    + ahead(uv + vec2(-r.x * 0.4, r.y), z) + ahead(uv + vec2(r.x * 0.4, -r.y), z)) / 6.0;
  o = vec4(uCol.rgb, 1.0) * a * seen;
}`;

export function startType(gl) {
  return { solid: startProgram(gl, SOLID_VS, SOLID_FS, 'letters'), word: startProgram(gl, WORD_VS, WORD_FS, 'words') };
}

// ---------------------------------------------------------------- solid letters
/** for every point of the faces: the way in from the nearest edge, and the distance to it. The chamfer comes from this. */
function edgeMap(gl, text, xs, density) {
  const k = 1 / G.upm, pad = 0.02;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const lines = [];
  [...text].forEach((ch, n) => G.glyphs[ch].loops.forEach((loop) => {
    for (let i = 0; i < loop.length; i += 2) {
      const j = (i + 2) % loop.length, a = [(loop[i] + xs[n]) * k, loop[i + 1] * k], b = [(loop[j] + xs[n]) * k, loop[j + 1] * k];
      lines.push([...a, ...b]);
      x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); y0 = Math.min(y0, a[1]); y1 = Math.max(y1, a[1]);
    }
  }));
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const w = Math.ceil((x1 - x0) * density), h = Math.ceil((y1 - y0) * density), reach = Math.ceil(BAND * density);
  const near = new Float32Array(w * h).fill(BAND * BAND), px = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { px[i * 4] = px[i * 4 + 1] = 128; px[i * 4 + 2] = 255; }
  for (const [ax, ay, bx, by] of lines) {
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy || 1e-9;
    const u0 = Math.max(0, Math.floor((Math.min(ax, bx) - x0) * density) - reach), u1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx) - x0) * density) + reach);
    const v0 = Math.max(0, Math.floor((Math.min(ay, by) - y0) * density) - reach), v1 = Math.min(h - 1, Math.ceil((Math.max(ay, by) - y0) * density) + reach);
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
      const x = x0 + (u + 0.5) / density, y = y0 + (v + 0.5) / density;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len)), ex = x - ax - dx * t, ey = y - ay - dy * t, d2 = ex * ex + ey * ey, i = v * w + u;
      if (d2 >= near[i]) continue;
      near[i] = d2;
      const d = Math.sqrt(d2) || 1e-6;
      px[i * 4] = 127.5 + (ex / d) * 127; px[i * 4 + 1] = 127.5 + (ey / d) * 127; px[i * 4 + 2] = (d / BAND) * 255;
    }
  }
  return { tex: createTexture(gl, { width: w, height: h, data: px, mipmaps: true }), box: [x0, y0, density / w, density / h] };
}

function solidMesh(gl, text, xs) {
  const out = [], k = 1 / G.upm;
  [...text].forEach((ch, n) => {
    const g = G.glyphs[ch], at = xs[n], letter = text.length > 1 ? n / (text.length - 1) : 0;
    const pts = g.loops.flat();
    for (const i of g.tris) out.push((pts[i * 2] + at) * k, pts[i * 2 + 1] * k, 0, 0, 0, 1, 1, letter);
    for (const loop of g.loops) {
      const m = loop.length / 2, P = (i) => [loop[((i + m) % m) * 2], loop[((i + m) % m) * 2 + 1]];
      const nrm = (i) => { const a = P(i), b = P(i + 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
      const soft = (i, j) => { const a = nrm(i), b = nrm(j); return a[0] * b[0] + a[1] * b[1] > 0.86 ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a; };
      for (let i = 0; i < m; i++) {
        const a = P(i), b = P(i + 1), na = soft(i, i - 1), nb = soft(i, i + 1);
        const v = (p, nn, z) => out.push((p[0] + at) * k, p[1] * k, z, nn[0], nn[1], 0, 0, letter);
        v(a, na, 0); v(a, na, -1); v(b, nb, 0); v(b, nb, 0); v(a, na, -1); v(b, nb, -1);
      }
    }
  });
  const buf = createBuffer(gl, new Float32Array(out));
  return {
    count: out.length / 8, edge: edgeMap(gl, text, xs, text.length > 1 ? 340 : 420),
    vao: createVAO(gl, [
      { buffer: buf, loc: 0, size: 3, stride: 32, offset: 0 }, { buffer: buf, loc: 1, size: 4, stride: 32, offset: 12 },
      { buffer: buf, loc: 2, size: 1, stride: 32, offset: 28 },
    ]),
  };
}

export const MARK = { width: G.width / G.upm, cap: G.cap / G.upm, dot: 0.075 };

export function createLetters(gl) {
  const set = { mark: solidMesh(gl, G.word, G.x) };
  for (const d of '1234') set[d] = solidMesh(gl, d, [-G.glyphs[d].w / 2]);
  return set;
}

// ---------------------------------------------------------------- words from the webfont
/** lines: [{ text, weight }]. Returns one draw call's worth of letter quads and the atlas they point into. */
export function createWords(gl, lines, family = 'Geist') {
  const px = 220, padX = 24, rowH = Math.ceil(px * 1.36);
  const cv = document.createElement('canvas');
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const font = (w) => `${w} ${px}px ${family}, "Helvetica Neue", Arial, sans-serif`;
  const track = -0.045 * px;
  const rows = [];
  let W = 0;
  lines.forEach((l) => {
    cx.font = font(l.weight);
    let x = 0;
    const letters = [...l.text].map((ch, i) => {
      const w = cx.measureText(ch).width, pair = i + 1 < l.text.length ? cx.measureText(ch + l.text[i + 1]).width - cx.measureText(l.text[i + 1]).width : w;
      const r = { ch, x, w };
      x += pair + track;
      return r;
    });
    const width = x - track;
    rows.push({ ...l, letters, width });
    W = Math.max(W, letters.length ? letters.reduce((s, r) => s + r.w + padX, padX) : 0);
  });
  cv.width = Math.min(4096, Math.ceil(W));
  cv.height = rowH * rows.length;
  cx.fillStyle = '#000';
  cx.fillRect(0, 0, cv.width, cv.height);
  cx.fillStyle = '#fff';
  cx.textBaseline = 'alphabetic';
  const verts = [], info = [];
  rows.forEach((r, row) => {
    cx.font = font(r.weight);
    let ax = padX;
    const base = row * rowH + px * 1.0;
    const n = r.letters.filter((l) => l.ch !== ' ').length;
    let k = 0;
    r.letters.forEach((l) => {
      if (l.ch === ' ') return;
      cx.fillText(l.ch, ax, base);
      const g = 9; // room for the edge
      const x0 = (l.x - g) / px, x1 = (l.x + l.w + g) / px, y0 = -0.3, y1 = 0.95;
      const u0 = (ax - g) / cv.width, u1 = (ax + l.w + g) / cv.width, v0 = (base + 0.3 * px) / cv.height, v1 = (base - 0.95 * px) / cv.height;
      const lt = [(x0 + x1) / 2, n > 1 ? k / (n - 1) : 0, (k * 0.618) % 1, row];
      for (const [x, y, u, v] of [[x0, y0, u0, v0], [x1, y0, u1, v0], [x1, y1, u1, v1], [x0, y0, u0, v0], [x1, y1, u1, v1], [x0, y1, u0, v1]]) verts.push(x, y, u, v, ...lt);
      ax += l.w + padX;
      k++;
    });
    info.push({ text: r.text, width: r.width / px });
  });
  const buf = createBuffer(gl, new Float32Array(verts));
  const atlas = createTexture(gl, { internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, data: cv, mipmaps: true, aniso: 4 });
  return {
    atlas, info, count: verts.length / 8,
    vao: createVAO(gl, [{ buffer: buf, loc: 0, size: 4, stride: 32, offset: 0 }, { buffer: buf, loc: 1, size: 4, stride: 32, offset: 16 }]),
  };
}
