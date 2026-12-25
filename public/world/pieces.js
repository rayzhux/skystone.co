// Everything the stone is made of: its fractured pieces (one mesh, one draw), the loose crystals (instanced), and
// the motes of light between them. All three take their place from the same poses (glsl.js), as pure functions of
// the scene, so nothing is simulated or stored between frames.
import { createBuffer, createVAO, createTexture, startProgram } from './gl.js';
import { CELL_TEXELS, crystalShapes } from './stone.js';
import { FRAME, COMMON, SKY, SHADOW, POSE, MORPH } from './glsl.js';

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
`;

// ---------------------------------------------------------------- light on crystal and crust
const MATERIAL = `
uniform sampler3D uNoise, uCells;
const float IOR = 1.52;
// a unit of this crystal turns white light into the brand's accent
vec3 amber(float len) { return exp(-len * vec3(0.15, 1.0, 2.2)); }
float fresnel(float c, float f0) { return f0 + (1.0 - f0) * pow(1.0 - sat(c), 5.0); }
float ggx(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(L - V + 1e-5);
  float a = rough * rough, a2 = a * a, nh = sat(dot(N, H)), nl = sat(dot(N, L)), nv = sat(dot(N, -V)) + 1e-3;
  float d = a2 / (PI * sq(nh * nh * (a2 - 1.0) + 1.0));
  float k = a * 0.5;
  return d * nl / (4.0 * (nl * (1.0 - k) + k) * (nv * (1.0 - k) + k)) * 1.0;
}
vec3 coreAt(vec3 p, out vec3 l) {
  vec3 v = uCore.xyz - p;
  float d2 = dot(v, v);
  l = v / sqrt(d2 + 1e-4);
  return uCoreCol.rgb * uCore.w / (d2 / sq(uCoreCol.w) + 0.35);
}
`;

// ---------------------------------------------------------------- the pieces of the stone
const PIECE_VS = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aEdge;
layout(location = 2) in vec4 aNrm;
layout(location = 3) in vec4 aAdj;
layout(location = 4) in float aCell;
uniform highp sampler2D uTable;
uniform vec4 uSpin;
uniform vec4 uQuarterC[4];
uniform vec4 uQuarterO[4];
uniform float uTime;
#ifdef DEPTH
uniform mat4 uLightVP;
#else
out vec3 vW, vH, vL, vN, vA;
out float vE;
flat out vec4 vQ, vInfo, vTint;
flat out float vApart;
#endif
float apart = 1.0; // 0 while a piece touches its neighbours: nothing can be seen of the walls between them

// the stone itself: opened by P[0].x, scaled by P[0].w, divided in four by P[1].w
Pose pieceHome(vec4 c, vec4 rv, vec4 m, float t, vec4 P[3]) {
  Pose o;
  float r = length(c.xyz);
  float late = rv.x * 0.35 + 0.35 * (1.0 - sat(r / 3.6));
  float k = smoothstep(0.0, 1.0, sat(P[0].x * 1.35 - late * min(P[0].x * 2.0, 1.0)));
  apart = smoothstep(0.0, 0.05, max(k, P[1].w));
  vec3 d = normalize(c.xyz + (rv.xyz - 0.5) * 0.5);
  vec3 p = c.xyz + d * k * P[0].y * (0.45 + 0.55 * r / 3.0) + (rv.yzx - 0.5) * k * 0.6;
  p += sin(t * vec3(0.5, 0.43, 0.37) + rv.xyz * 30.0) * 0.05 * k;
  o.q = qaxis(normalize(rv.zxy - 0.5 + 1e-3), k * P[0].z * (rv.y * 2.0 - 1.0));
  if (P[1].w > 0.0) {
    int qi = int(m.x);
    vec4 off = uQuarterO[qi];
    vec4 turn = qaxis(vec3(0.0, 1.0, 0.0), off.w * P[1].w);
    vec3 pc = uQuarterC[qi].xyz;
    p = mix(p, qrot(turn, p - pc) + off.xyz, P[1].w);
    o.q = qmul(turn, o.q);
  }
  o.p = qrot(uSpin, p) * P[0].w + P[1].xyz;
  o.q = qmul(uSpin, o.q);
  o.s = vec3(P[0].w);
  o.dark = 0.25 + 0.5 * rv.z;
  o.lit = 0.0;
  return o;
}
Pose pieceAt(int f, float id, vec4 c, vec4 rv, vec4 m, vec4 h, vec4 g, float t, vec4 P[3]) {
  if (f == 1) return pieceHome(c, rv, m, t, P);
  Pose o = formAt(f, id, h, g, t, P);
  o.s = vec3(o.s.y * uSizeK / c.w);
  return o;
}

void main() {
  int cell = int(aCell + 0.5);
  vec4 c = texelFetch(uTable, ivec2(0, cell), 0), rv = texelFetch(uTable, ivec2(1, cell), 0), m = texelFetch(uTable, ivec2(2, cell), 0);
  uint id = uint(cell) + 20011u;
  vec4 h = rnd4(id, 1u), g = rnd4(id, 5u);
  Pose o = pieceAt(uFormA, float(cell), c, rv, m, h, g, uTime, uParA);
  if (uMorph.x > 0.0) {
    apart = 1.0;
    o = blend(o, pieceAt(uFormB, float(cell), c, rv, m, h, g, uTime, uParB), h, g, uTime, 0.0);
    apart = mix(1.0, apart, smoothstep(0.9, 1.0, uMorph.x));
  }
  vec3 w = uStone.xyz + o.p + qrot(o.q, aPos * o.s);
#ifdef DEPTH
  gl_Position = uLightVP * vec4(w, 1.0);
#else
  touch(o, uStone.xyz);
  w = uStone.xyz + o.p + qrot(o.q, aPos * o.s);
  gl_Position = uVP * vec4(w, 1.0);
  vW = w; vH = aPos + c.xyz; vL = aPos; vN = aNrm.xyz; vA = aAdj.xyz; vE = aEdge;
  vQ = o.q;
  vInfo = vec4(float(cell), floor(aNrm.w * 127.0 + 0.5), o.s.x, rv.w);
  vTint = vec4(o.dark, o.lit, rv.x, c.w);
  vApart = vInfo.y > 3.5 ? apart : 1.0;
  if (vApart <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
#endif
}`;

const PIECE_FS = `
in vec3 vW, vH, vL, vN, vA;
in float vE;
flat in vec4 vQ, vInfo, vTint;
flat in float vApart;
uniform highp sampler2D uTable;
out vec4 o;

vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 qinv(vec4 q, vec3 v) { return qrot(vec4(-q.xyz, q.w), v); }
vec3 F2(vec3 n, vec4 q) { return qrot(q, n); }

// follow the ray to the face it leaves by
float leave(vec3 x, vec3 d, int cell, int n, out vec3 nr, out bool crust) {
  float tm = 20.0;
  nr = d; crust = false;
  for (int k = 0; k < ${CELL_TEXELS - 4}; k++) {
    if (k >= n) break;
    vec4 pl = texelFetch(uTable, ivec2(4 + k, cell), 0);
    float dn = dot(pl.xyz, d);
    if (dn < 1e-4) continue;
    float t = (abs(pl.w) - dot(pl.xyz, x)) / dn;
    if (t < tm) { tm = max(t, 0.0); nr = pl.xyz; crust = pl.w < 0.0; }
  }
  return tm;
}

void main() {
  int cell = int(vInfo.x + 0.5), flags = int(vInfo.y + 0.5);
  bool crust = (flags & 1) == 1, surface = (flags & 2) == 2;
  float scale = max(vInfo.z, 1e-3), gem = vInfo.w;
  vec3 V = normalize(vW - uCam.xyz);
  vec3 F = normalize(vN), A = normalize(vA);
  float foot = length(fwidth(vH)), worn = min(0.045, vTint.w * 0.09), wide = max(worn, foot * 1.6), edge = max(vE, 0.0);
  float bevel = (1.0 - smoothstep(0.0, wide, edge)) * worn / wide;
  vec3 n = normalize(mix(F, normalize(F + A), bevel * bevel));
  float sh = shadow5(vW + qrot(vQ, F) * 0.03);
  vec3 lc, core = coreAt(vW, lc);
  vec3 col;

  if (crust) {
    // knapped rock: random facets at two scales, then grain
    vec3 f1 = textureLod(uCells, vH * 0.125, 0.0).rgb * 2.0 - 1.0, f2 = textureLod(uCells, vH * 0.41 + 0.37, 0.0).rgb * 2.0 - 1.0;
    vec4 gr = texture(uNoise, vH * 0.55), fine = texture(uNoise, vH * 2.3);
    float k2 = smoothstep(0.06, 0.014, foot), k3 = smoothstep(0.03, 0.006, foot);
    vec3 nn = normalize(n + f1 * 0.3 + f2 * 0.2 * k2 + (vec3(fine.g, fine.r, fine.a) - 0.5) * 0.2 * k3);
    vec3 N = qrot(vQ, nn);
    float rough = clamp(0.36 + 0.36 * fine.g + 0.2 * gr.b - 0.18 * bevel, 0.2, 0.9);
    vec3 alb = mix(vec3(0.016, 0.017, 0.021), vec3(0.05, 0.047, 0.046), gr.b * fine.a) * (0.75 + 0.5 * vTint.z) + 0.05 * bevel * uFill.w;
    float joinery = mix(0.25, 1.0, smoothstep(0.0, 0.075, edge)); // a crevice sees less of the sky
    vec3 R = reflect(V, N);
    float fr = fresnel(dot(-V, N), 0.05) * (1.0 - rough * 0.55);
    vec3 up = sky(normalize(N + vec3(0.0, 0.25, 0.0))) * cards(N);
    col = alb * joinery * (up * 1.1 + uFill.rgb * sat(N.y * 0.4 + N.z * 0.5 + 0.5)) * mix(1.0, 0.6, white());
    col += alb * uSunCol.rgb * sat(dot(N, uSun.xyz)) * sh;
    col += uSunCol.rgb * min(ggx(N, V, uSun.xyz, rough) * 0.7 * fresnel(dot(-V, N), 0.35), 0.42) * sh;
    col += (sky(R) * cards(R) + uSunCol.rgb * pow(max(dot(R, uSun.xyz), 0.0), 40.0) * 0.2 + window(R, 0.45) * 2.2) * fr * uFill.w * joinery;
    col += core * alb * 1.5 * sat(dot(N, lc));
    // light finding its way out along the joints
    float vary = smoothstep(0.5, 0.74, texture(uNoise, vH * 0.17 + uCam.w * 0.004).b);
    float fine2 = 0.005 + 0.012 * vary, drawn = max(fine2, foot * 0.6);
    float joint = surface ? exp(-edge / drawn) * fine2 / drawn + 0.04 * vary * exp(-edge / 0.13) : 0.0;
    col += uCoreCol.rgb * joint * uExtra.z * (0.10 + 3.0 * vary);
  } else {
    // amber: reflect a little, refract the rest, and follow it through the piece
    vec3 wob = (texture(uNoise, vH * 0.8).rgb - 0.5) * 0.12;
    vec3 nn = normalize(n + wob);
    vec3 N = qrot(vQ, nn), d = qinv(vQ, V);
    float c0 = dot(-V, N);
    if (c0 < 0.0) { N = normalize(N - V * dot(N, V) * 1.02); nn = qinv(vQ, N); c0 = 0.02; }
    float fr = fresnel(c0, 0.043);
    int planes = int(texelFetch(uTable, ivec2(3, cell), 0).x);
    vec3 x = vL - F * 1e-3, r = refract(d, nn, 1.0 / IOR), acc = vec3(0.0);
    float len = 0.0, thr = 1.0;
    float murk = (0.55 + 1.5 * vTint.x) * (1.0 + 1.2 * white());
    for (int b = 0; b < BOUNCES; b++) {
      vec3 nr; bool stop;
      float seg = leave(x, r, cell, planes, nr, stop);
      len += seg; x += r * seg;
      vec3 T = amber(len * murk);
      if (stop) thr *= 0.4;
      else {
        vec3 out1 = refract(r, -nr, IOR);
        if (dot(out1, out1) > 0.0) {
          float fi = fresnel(dot(r, nr), 0.043);
          vec3 wd = qrot(vQ, out1), cl = uCore.xyz - vW;
          float toCore = max(dot(wd, normalize(cl)), 0.0);
          vec3 ember = uCoreCol.rgb * uCore.w * (pow(toCore, 18.0) * 1.6 + 0.12 * toCore) / (dot(cl, cl) / sq(uCoreCol.w) + 0.35);
          acc += thr * (1.0 - fi) * T * (env(wd, 0.35) + ember);
          thr *= fi;
        }
      }
      if (thr < 0.06) break;
      r = reflect(r, -nr);
    }
    // what scatters inside: sunlight through the body of the crystal, and the glow from the core
    float through = pow(sat(dot(V, uSun.xyz) * 0.5 + 0.5), 5.0);
    vec3 body = amber(0.5 + 1.1 * vTint.x) * (uSunCol.rgb * (0.05 + 0.5 * through) * sh + core * (0.22 + 0.3 * sat(dot(N, lc))) + sky(N) * 0.18);
    col = acc * (1.0 - fr) + body * 0.55;
    vec3 R = reflect(V, N);
    // the bevels are about a pixel wide, so their highlights are kept broad and soft: sharp ones would break into beads
    col += env(R, mix(0.12, 1.0, sat(bevel * 1.6))) * fr * mix(0.6, 1.0, sh) + uSunCol.rgb * min(ggx(N, V, uSun.xyz, mix(0.2, 0.5, bevel)) * 0.35, 0.5) * sh;
    col += uCoreCol.rgb * bevel * bevel * (0.03 + 0.2 * uExtra.z) * amber(0.4);
  }
  float line = exp(-sq((vW.y - uExtra.w) / 0.16));
  col += uCoreCol.rgb * (vTint.y * 0.35 * (0.3 + 0.7 * sat(dot(-V, F2(F, vQ)))) + line * 2.2 * step(-900.0, uExtra.w));
  o = vec4(min(col * vApart, vec3(48.0)), 1.0);
}`;

// ---------------------------------------------------------------- the loose crystals
const CRYSTAL_VS = `
layout(location = 0) in vec4 aPos;   // position, distance to the edge
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec3 aAdj;
uniform int uVariant;
uniform float uTime;
#ifdef DEPTH
uniform mat4 uLightVP;
#else
out vec3 vW, vL, vN, vA;
out float vE;
flat out vec4 vQ, vS, vTint;
#endif
void main() {
  int i = uVariant + gl_InstanceID * 3;
  uint id = uint(i);
  vec4 h = rnd4(id, 1u), g = rnd4(id, 5u);
  Pose o = formAt(uFormA, float(i), h, g, uTime, uParA);
  if (uMorph.x > 0.0) o = blend(o, formAt(uFormB, float(i), h, g, uTime, uParB), h, g, uTime, 1.0);
  if (max(o.s.x, o.s.y) < 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
#ifdef DEPTH
  gl_Position = uLightVP * vec4(uStone.xyz + o.p + qrot(o.q, aPos.xyz * o.s), 1.0);
#else
  touch(o, uStone.xyz);
  vec3 w = uStone.xyz + o.p + qrot(o.q, aPos.xyz * o.s);
  gl_Position = uVP * vec4(w, 1.0);
  vW = w; vL = aPos.xyz; vE = aPos.w; vN = aNrm; vA = aAdj;
  vQ = o.q; vS = vec4(o.s, g.x); vTint = vec4(o.dark, o.lit, h.x, h.w);
#endif
}`;

const CRYSTAL_FS = `
in vec3 vW, vL, vN, vA;
in float vE;
flat in vec4 vQ, vS, vTint;
uniform vec4 uSlab[6];
out vec4 o;

vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 qinv(vec4 q, vec3 v) { return qrot(vec4(-q.xyz, q.w), v); }

void main() {
  vec3 V = normalize(vW - uCam.xyz), S = vS.xyz;
  vec3 F = normalize(vN / S), A = normalize(vA / S);
  float bevel = 1.0 - smoothstep(0.0, 0.1, vE);
  vec3 nn = normalize(mix(F, normalize(F + A), bevel));
  vec3 N = qrot(vQ, nn), d = qinv(vQ, V);
  float c0 = dot(-V, N);
  if (c0 < 0.0) { N = normalize(N - V * dot(N, V) * 1.02); nn = qinv(vQ, N); c0 = 0.02; }
  float fr = fresnel(c0, 0.045);
  float sh = shadow5(vW + N * 0.02);
  float size = (S.x + S.z) * 0.9;
  // two kinds of crystal: amber, and a smoky one that is nearly black until light catches it
  vec3 sigma = mix(vec3(0.15, 1.0, 2.2), vec3(0.98, 1.08, 1.2), smoothstep(0.42, 0.58, vTint.x));

  // refract in, then bounce between six pairs of parallel faces until the light gets out
  vec3 x = vL, r = refract(d, nn, 1.0 / IOR), acc = vec3(0.0);
  float len = 0.0, thr = 1.0, murk = (0.35 + 1.9 * vTint.x * vTint.x) * (1.0 + 1.2 * white()) / size;
  vec3 lc, core = coreAt(vW, lc), toCore = lc, ember0 = core * 1.7;
  for (int b = 0; b < BOUNCES + 1; b++) {
    vec3 dl = r / S, nk = vec3(0.0, 1.0, 0.0);
    float tm = 1e3;
    for (int k = 0; k < 6; k++) {
      float dn = dot(uSlab[k].xyz, dl), sg = dn < 0.0 ? -1.0 : 1.0;
      float t = (uSlab[k].w * sg - dot(uSlab[k].xyz, x)) / (abs(dn) < 1e-5 ? 1e-5 * sg : dn);
      if (t < tm) { tm = max(t, 0.0); nk = uSlab[k].xyz * sg; }
    }
    len += tm; x += dl * tm;
    vec3 ne = normalize(nk / S), out1 = refract(r, -ne, IOR);
    if (dot(out1, out1) > 0.0) {
      float fi = fresnel(dot(r, ne), 0.045);
      vec3 wd = qrot(vQ, out1);
      acc += thr * (1.0 - fi) * exp(-len * murk * sigma) * (env(wd, 0.22) + ember0 * pow(max(dot(wd, toCore), 0.0), 14.0));
      thr *= fi;
    }
    if (thr < 0.06) break;
    r = reflect(r, -ne);
  }
  acc += thr * exp(-len * murk * sigma) * sky(qrot(vQ, r)) * 0.6;
  float through = pow(sat(dot(V, uSun.xyz) * 0.5 + 0.5), 5.0);
  vec3 tint = exp(-sigma * (0.35 + 2.0 * vTint.x));
  vec3 col = acc * (1.0 - fr) * mix(0.55, 1.0, sh);
  col += tint * (uSunCol.rgb * (0.012 + 0.34 * through) * sh + core * (0.05 + 0.24 * sat(dot(N, lc))) + sky(N) * 0.22 + uFill.rgb * 0.1) * (1.0 - 0.7 * vTint.x);
  col += env(reflect(V, N), 0.1) * fr * mix(0.5, 1.0, sh) + uSunCol.rgb * ggx(N, V, uSun.xyz, 0.18) * 0.4 * sh;
  // a splinter is too thin to look dark by day: the light comes straight through
  col += tint * white() * 0.9 * smoothstep(0.16, 0.05, size);
  float lamp = clamp(0.11 / max(S.x, S.z), 0.12, 1.0);
  col += uCoreCol.rgb * vTint.y * lamp * (0.15 + 0.85 * sq(sat(dot(-V, qrot(vQ, F)))) + bevel * 1.2);
  o = vec4(min(col, vec3(48.0)), 1.0);
}`;

// ---------------------------------------------------------------- motes: fine dust that follows the same forms, plus
// a volume of drifting air round the camera; each one is a small disc of light, wide when out of focus
const MOTE_VS = `
uniform float uTime, uAir, uGlowAmt, uPx, uAirBox, uSeed;
uniform highp sampler2D uDepth;
out vec3 vC;
out float vR;
void main() {
  uint id = uint(gl_VertexID) + 500009u;
  float n = float(gl_VertexID);
  vec4 h = rnd4(id, 1u), g = rnd4(id, 5u);
  vec3 w; vec3 c; float size;
  if (n < uAir) {
    vec3 cell = (h.xyz + vec3(uTime * 0.004 * (g.x - 0.3), uTime * 0.003 * (g.y - 0.7), uTime * 0.002 * g.z)) * uAirBox;
    w = mod(cell - uCam.xyz + vec3(sin(uTime * 0.2 + h.w * 20.0), cos(uTime * 0.17 + g.w * 20.0), 0.0) * 0.12, uAirBox) - uAirBox * 0.5 + uCam.xyz;
    size = 0.006 + 0.012 * g.w * g.w;
    vec3 V = normalize(w - uCam.xyz);
    float f = pow(sat(dot(V, uSun.xyz)), 6.0);
    c = (uSunCol.rgb * (0.02 + 0.5 * f) * shadow1(w) + sky(V) * 0.05) * (0.3 + g.w);
  } else {
    float t = uTime;
    Pose o = formAt(uFormA, n, h, g, t, uParA);
    if (uMorph.x > 0.0) o = blend(o, formAt(uFormB, n, h, g, t, uParB), h, g, t, 1.0);
    o.p += (rnd4(id, 9u).xyz - 0.5) * (0.1 + o.s.y * 1.2);
    touch(o, uStone.xyz);
    w = uStone.xyz + o.p;
    size = 0.012 * step(0.002, o.s.y);
    vec3 lc;
    c = (amber(0.25 + 0.7 * h.w) * (uSunCol.rgb * 0.05 * (0.4 + 0.6 * shadow1(w)) + coreAt(w, lc) * 0.1) + uCoreCol.rgb * (0.04 + o.lit * 0.6)) * uGlowAmt;
    float tw = rnd(id, 13u);
    c *= 0.4 + 1.6 * tw * tw * (1.0 + step(0.985, tw) * 4.0 * (0.5 + 0.5 * sin(t * (2.0 + 5.0 * h.x) + h.y * 40.0)));
  }
  vec4 p = uVP * vec4(w, 1.0);
  gl_Position = p;
  vC = vec3(0.0); vR = 1.0; gl_PointSize = 1.0;
  if (p.w < 0.25 || size <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float px = size * uPx / p.w, coc = min(uLens.y * abs(1.0 - uLens.x / p.w), 15.0 * uRes.y / 1080.0);
  float r = max(sqrt(px * px + coc * coc), 0.7);
  // hidden behind something solid
  vec2 uv = p.xy / p.w * 0.5 + 0.5;
  if (all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) {
    float z = texelFetch(uDepth, ivec2(uv * uRes.xy), 0).r;
    if (z < p.z / p.w * 0.5 + 0.5 - 1e-5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  }
  vC = c * (px * px + 0.35) / (r * r) * 3.0;
  vC *= smoothstep(0.3, 1.2, p.w);
  gl_PointSize = r * 2.0 + 2.0;
  vR = r;
}`;
const MOTE_FS = `
in vec3 vC;
in float vR;
out vec4 o;
void main() {
  float d = length(gl_PointCoord - 0.5) * (vR * 2.0 + 2.0);
  float a = (1.0 - smoothstep(vR - 0.8 - vR * 0.35, vR + 0.8, d)) * 1.2;
  o = vec4(vC * a, 0.0);
}`;

export function startPieces(gl, { bounces = 2 } = {}) {
  const lit = HEAD + `#define BOUNCES ${bounces}\n` + FRAME + COMMON + SKY + SHADOW + MATERIAL;
  const vs = HEAD + FRAME + COMMON + POSE + MORPH;
  const nul = HEAD + 'void main() {}';
  const D = '#define DEPTH\n';
  return {
    piece: startProgram(gl, vs + PIECE_VS, lit + PIECE_FS, 'piece'),
    pieceDepth: startProgram(gl, vs.replace(HEAD, HEAD + D) + PIECE_VS, nul, 'piece-depth'),
    crystal: startProgram(gl, vs + CRYSTAL_VS, lit + CRYSTAL_FS, 'crystal'),
    crystalDepth: startProgram(gl, vs.replace(HEAD, HEAD + D) + CRYSTAL_VS, nul, 'crystal-depth'),
    mote: startProgram(gl, HEAD + FRAME + COMMON + SKY + SHADOW + POSE + MORPH + `
vec3 amber(float len) { return exp(-len * vec3(0.15, 1.0, 2.2)); }
vec3 coreAt(vec3 p, out vec3 l) { vec3 v = uCore.xyz - p; float d2 = dot(v, v); l = v; return uCoreCol.rgb * uCore.w / (d2 / sq(uCoreCol.w) + 0.35); }
` + MOTE_VS, HEAD + MOTE_FS, 'mote'),
  };
}

/** GPU buffers for one cut stone */
export function uploadStone(gl, stone) {
  const buf = createBuffer(gl, stone.data);
  const B = 32;
  const vao = createVAO(gl, [
    { buffer: buf, loc: 0, size: 3, stride: B, offset: 0 },
    { buffer: buf, loc: 1, size: 1, stride: B, offset: 12 },
    { buffer: buf, loc: 2, size: 4, type: gl.BYTE, normalized: true, stride: B, offset: 16 },
    { buffer: buf, loc: 3, size: 4, type: gl.BYTE, normalized: true, stride: B, offset: 20 },
    { buffer: buf, loc: 4, size: 1, stride: B, offset: 24 },
  ]);
  const table = createTexture(gl, {
    width: CELL_TEXELS, height: stone.cells, internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, data: stone.table, filter: gl.NEAREST,
  });
  return {
    vao, table, count: stone.vertexCount, stone,
    dispose() { gl.deleteBuffer(buf); gl.deleteVertexArray(vao); gl.deleteTexture(table); },
  };
}

export function createCrystals(gl) {
  return crystalShapes().map((s) => {
    const buf = createBuffer(gl, s.data);
    const vao = createVAO(gl, [
      { buffer: buf, loc: 0, size: 4, stride: 40, offset: 0 },
      { buffer: buf, loc: 1, size: 3, stride: 40, offset: 16 },
      { buffer: buf, loc: 2, size: 3, stride: 40, offset: 28 },
    ]);
    return { vao, count: s.vertexCount, slabs: s.slabs };
  });
}
