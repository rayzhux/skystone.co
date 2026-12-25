// What the stone is made of. Colour comes from the hour's ramp; structure comes from a table of bands that is
// cut fresh for every visit. Any scene can include STONE and ask for a band, a mineral or a line of metal.
import { createTexture } from './gl.js';
import { rampTexels, lin } from './sky.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RANGE = 1.3; // the light field runs a little past 1 near the sun
const TEXELS = 1024;

/**
 * Cut the bands: broad calm ones broken by runs of fine ones, as agate grows.
 * Row 0: lower edge, upper edge, colour, kind + random. Row 1: metal below, metal above, tone, unused.
 */
export function cutBands(seed) {
  const r = rng(seed);
  const bands = [];
  let x = -0.04;
  const add = (w, t, kind, tone = 1) => { bands.push({ lo: x, hi: x + w, t: Math.min(1, Math.max(0, t)), kind, rnd: r() * 0.98, gLo: 0, gHi: 0, tone }); x += w; };
  while (x < RANGE) {
    const here = x / 1.05;
    if (r() < 0.36 && x > 0.12) {
      const n = 3 + Math.floor(r() * 6), up = r() < 0.5 ? -1 : 1;
      for (let i = 0; i < n; i++) add(0.005 + r() * r() * 0.016, here + (i % 2 ? 0.11 : -0.09) * up * (0.6 + r() * 0.6), 0, 0.94 + r() * 0.12);
    } else {
      const k = r();
      add(0.03 + r() * 0.062, here + (r() - 0.5) * 0.1, k < 0.34 ? 1 : k < 0.56 ? 2 : k < 0.8 ? 3 : 0, 0.92 + r() * 0.16);
    }
  }
  // one or two seams of a contrasting mineral, never in the calm top of the sky
  const slots = bands.map((b, i) => i).filter((i) => bands[i].lo > 0.3 && bands[i].hi - bands[i].lo > 0.012 && bands[i].lo < 0.95);
  for (let i = 0; i < 2 && slots.length; i++) bands[slots.splice(Math.floor(r() * slots.length), 1)[0]].kind = 4;
  bands.forEach((b, i) => {
    if (i && r() < 0.42) { const g = 0.7 + r() * r() * 2.2; b.gLo = g; bands[i - 1].gHi = g; }
  });
  const data = new Float32Array(TEXELS * 2 * 4);
  let k = 0;
  for (let i = 0; i < TEXELS; i++) {
    const v = ((i + 0.5) / TEXELS) * RANGE;
    while (k < bands.length - 1 && v >= bands[k].hi) k++;
    const b = bands[k];
    data.set([b.lo, b.hi, b.t, b.kind + b.rnd], i * 4);
    data.set([b.gLo, b.gHi, b.tone, 0], (TEXELS + i) * 4);
  }
  return data;
}

export function createStone(gl) {
  const bands = createTexture(gl, { width: TEXELS, height: 2, internalFormat: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST });
  const ramp = createTexture(gl, { width: 128, height: 1, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, filter: gl.LINEAR });
  const u = { uBands: bands, uRamp: ramp };
  return {
    uniforms: u,
    cut(seed) {
      gl.bindTexture(gl.TEXTURE_2D, bands);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEXELS, 2, gl.RGBA, gl.FLOAT, cutBands(seed));
      u.uSeed = (rng(seed ^ 0x5f3759df)() * 97) % 31;
    },
    tint(pal) {
      gl.bindTexture(gl.TEXTURE_2D, ramp);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, 1, gl.RGBA, gl.FLOAT, rampTexels(pal));
      Object.assign(u, { uRock: lin(pal.rock), uMetal: lin(pal.metal), uCore: lin(pal.core), uMid: lin(pal.mid), uRim: lin(pal.rim), uPaper: lin(pal.paper) });
    },
  };
}

export const STONE = `
uniform sampler2D uNoise, uRamp;
uniform highp sampler2D uBands;
uniform vec3 uRock, uMetal, uCore, uMid, uRim;
uniform float uSeed, uTime, uPx;   // uPx: device pixels per CSS pixel
uniform vec3 uLight;               // a light the visitor carries: x, y, strength

vec3 ramp(float t){ return textureLod(uRamp, vec2(clamp(t, 0., 1.) * .9922 + .0039, .5), 0.).rgb; }
// noise at a scale k, with its level of detail worked out rather than guessed, so it is safe inside a branch
vec4 nz(vec2 m, vec2 k, vec2 off){ return textureLod(uNoise, m * k + off, max(0., log2(256. * max(abs(k.x), abs(k.y)) / uRes.y))); }
vec4 nz(vec2 m, float k, float off){ return nz(m, vec2(k), vec2(off)); }
float sq(float x){ return x * x; }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// the noise texture through a cubic filter, for the broad movements where its texels would otherwise show
vec4 broad(vec2 uv){
  vec2 p = uv * 256. - .5, i = floor(p), f = p - i;
  vec2 g = 1. - f, a = g * g * g / 6., d = f * f * f / 6.;
  vec2 b = (4. - 6. * f * f + 3. * f * f * f) / 6., c = 1. - a - b - d;
  vec2 s0 = a + b, s1 = c + d;
  vec2 t0 = (i - .5 + b / s0) / 256., t1 = (i + 1.5 + d / s1) / 256.;
  return mix(mix(textureLod(uNoise, t1, 0.), textureLod(uNoise, vec2(t0.x, t1.y), 0.), s0.x),
             mix(textureLod(uNoise, vec2(t1.x, t0.y), 0.), textureLod(uNoise, t0, 0.), s0.x), s0.y);
}

struct Band { float lo, hi, t, kind, rnd, gLo, gHi, tone; };
Band bandAt(float L){
  int i = clamp(int(L / ${RANGE.toFixed(1)} * ${TEXELS}.), 0, ${TEXELS - 1});
  vec4 a = texelFetch(uBands, ivec2(i, 0), 0), b = texelFetch(uBands, ivec2(i, 1), 0);
  return Band(a.x, a.y, a.z, floor(a.w), fract(a.w), b.x, b.y, b.z);
}

// metal, polished: dark until it catches the light, then very bright
vec3 metal(vec2 p, float glint){
  vec4 n = nz(p, 1.7, .31);
  vec3 N = normalize(vec3((n.rg - .5) * 1.5, 1.));
  vec3 V = normalize(vec3(uLight.xy - p, .34));
  float s = pow(max(dot(N, V), 0.), 10.) * uLight.z;
  return uMetal * (.42 + .5 * smoothstep(.35, .75, n.g) + 1.7 * s + glint);
}

// the inside of a band: f runs 0..1 across it, m is where we are in the stone
vec3 mineral(Band b, vec2 m, float f){
  vec3 c = ramp(b.t) * b.tone;
  float n = nz(m, 1.1 + b.rnd, b.rnd * 7.).r;
  if (b.kind < .5) {                       // chalcedony: clear, a little deeper to one side
    c *= .93 + .16 * f;
  } else if (b.kind < 1.5) {               // marble: soft cloud and fine veins
    vec2 q = rot(b.rnd * 6.) * m;
    float w = nz(q, vec2(1.4, 2.6), vec2(n * .22 + b.rnd)).g;
    float vein = 1. - smoothstep(.0, .035, abs(w - .5));
    float vein2 = 1. - smoothstep(.0, .02, abs(nz(q, vec2(3.1, 5.2), vec2(n * .3)).r - .47));
    c = mix(c, ramp(b.t + .16), .32 * smoothstep(.35, .8, n));
    c = mix(c, ramp(b.t + (b.t > .55 ? -.3 : .34)), vein * .5 + vein2 * .22);
  } else if (b.kind < 2.5) {               // lapis: grain, with flecks of metal
    vec4 g = nz(m, 3.7, b.rnd * 3.);
    c *= .8 + .42 * g.r;
    c = mix(c, ramp(b.t - .14), smoothstep(.55, .75, g.g) * .45);
    float fl = nz(m, 5.3, b.rnd).b;
    float keep = step(.62, nz(m, .9, 3.3).g);
    c = mix(c, metal(m, .5), (1. - smoothstep(.09, .16, fl)) * keep * .9);
  } else if (b.kind < 3.5) {               // silk: fibres with a sheen that slides as the light moves
    float fib = nz(m, vec2(7., .45), vec2(n * .5, b.rnd)).g;
    float fib2 = nz(m, vec2(19., .8), vec2(0., b.rnd * 5.)).r;
    float sheen = exp(-sq((f - .5 + (n - .5) * .9 + (uLight.x - m.x) * .35) / .24));
    c *= .74 + .34 * fib + .2 * fib2;
    c += ramp(b.t + .3) * sheen * .34 * (.5 + fib);
  } else {                                 // the contrasting mineral
    float g = nz(m, 2.6, 1.7).r;
    c = uRock * (.72 + .56 * g);
    c = mix(c, uRock * .45, (1. - smoothstep(0., .03, abs(nz(m, vec2(2.2, 3.), vec2(g * .3)).g - .5))) * .6);
  }
  return c;
}

// The full material for a scalar field L with position m: bands, the soft shadow each layer drops on the one
// behind it, a lit rim, and metal in some of the joints.
// Pale turns the same cuts into white stone: only the shadows, the metal and a breath of colour remain.
uniform float uPale;
uniform vec3 uPaper;
// g is how much L changes from one device pixel to the next.
vec3 strata(float L, float g, vec2 m, vec2 p, float depth){
  g = max(g, 1e-6);
  Band b = bandAt(L);
  if (L < b.lo) b = bandAt(b.lo - .0009); else if (L >= b.hi) b = bandAt(b.hi + .0009);
  float dLo = (L - b.lo) / g, dHi = (b.hi - L) / g;  // distance to the joints, in device pixels
  float wide = (b.hi - b.lo) / g;
  float f = clamp((L - b.lo) / max(b.hi - b.lo, 1e-5), 0., 1.);
  bool low = dLo < dHi;
  float d = low ? dLo : dHi;
  Band nb = bandAt(low ? b.lo - .0009 : b.hi + .0009);
  vec3 c = mineral(b, m, f), cn = nb.kind > 3.5 ? uRock * .9 : ramp(nb.t) * nb.tone, ca = ramp(L * .95);
  if (uPale > 0.) {
    c = mix(c, uPaper * (.955 + .07 * f) + (c - .5) * .035, uPale);
    cn = mix(cn, uPaper, uPale);
    ca = mix(ca, uPaper, uPale);
  }
  // growth lines, as fine as the screen can hold
  c *= 1. + .055 * (1. - uPale * .85) * sin(L * 1013.4) * smoothstep(3., 7., .0062 / g);
  // layers: the darker sheet lies in front and shades the lighter one behind it
  float ext = min(20. * uPx, wide * .55);
  c *= 1. - depth * .5 * exp(-dLo / max(ext, .5));
  float rim = exp(-dHi / (1.3 * uPx)) * step(2.5 * uPx, wide);
  vec2 l = p - uLight.xy;
  float near = exp(-dot(l, l) / .07) * uLight.z;
  c += mix(ramp(b.t + .22), vec3(1.), uPale) * rim * (.22 + .55 * near) * depth;
  // antialias against the neighbour across the nearest joint
  c = mix(c, cn * (low ? 1. : 1. - depth * .5), .5 * (1. - smoothstep(0., 1.1, d)));
  // very thin bands melt into the ramp instead of shimmering
  c = mix(c, ca, 1. - smoothstep(.8, 2.4, wide));
  // metal in the joint
  float gw = (low ? b.gLo : b.gHi) * uPx * mix(.5, .34, uPale);
  if (gw > 0.) {
    float line = 1. - smoothstep(gw - .5, gw + .6, d);
    c = mix(c, metal(p, .35 * near), line * smoothstep(1.6, 6., wide) * (1. - .35 * uPale));
  }
  return c;
}
vec3 strata(float L, vec2 m, vec2 p, float depth){ return strata(L, length(vec2(dFdx(L), dFdy(L))), m, p, depth); }
`;
