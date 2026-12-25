// GLSL shared by every pass: the per-frame uniform block, the sky (also the light every surface reflects),
// and the poses: where each piece of the stone is, in every form it takes.

/** std140 layout, all vec4s after the matrices. Keep in step with FRAME_SLOTS. */
export const FRAME_SLOTS = [
  'cam', 'res', 'lens', 'sun', 'sunCol', 'zenith', 'mid', 'horizon', 'glow', 'below', 'fill',
  'haze', 'deckA', 'deckB', 'cloud', 'cloudAmb', 'core', 'coreCol', 'ptr', 'stone', 'extra', 'disc',
];
export const FRAME = `
layout(std140) uniform Frame {
  mat4 uVP, uInvVP, uShadowM;
  vec4 uCam;       // eye, time
  vec4 uRes;       // width, height, 1/width, 1/height
  vec4 uLens;      // focus distance, aperture, near, far
  vec4 uSun;       // direction, disc radius (radians)
  vec4 uSunCol;    // key light, how clearly ice in the air draws a ring round the sun
  vec4 uZenith;    // colour, stars
  vec4 uMid;       // colour, band falloff
  vec4 uHorizon;   // colour, halo exponent
  vec4 uGlow;      // colour, band amount
  vec4 uBelow;     // colour, halo amount
  vec4 uFill;      // the cool window; 1 by night, less as the set turns white
  vec4 uHaze;      // density, base height, falloff, phase g
  vec4 uDeckA;     // cloud deck: bottom, top, density, offset
  vec4 uDeckB;     // a second one, above
  vec4 uCloud;     // sunlight on cloud, edge softness
  vec4 uCloudAmb;  // skylight on cloud, distance at which it dissolves into the sky
  vec4 uCore;      // the light inside the stone: position, strength
  vec4 uCoreCol;   // colour, reach
  vec4 uPtr;       // pointer ray, push
  vec4 uStone;     // where the stone is, shadow box half-size
  vec4 uExtra;     // wind x, wind z, seam glow, scan height
  vec4 uDiscCol;   // the sun's face, radius of that ring (radians)
};`;

export const COMMON = `
const float PI = 3.14159265;
const float TAU = 6.28318531;
float sat(float x) { return clamp(x, 0.0, 1.0); }
float sq(float x) { return x * x; }
`;

export const SKY = `
// the sky without the sun's disc: gradient, the band of first light along the horizon, the halo round the sun
vec3 sky(vec3 d) {
  float up = max(d.y, 0.0);
  vec3 c = mix(uHorizon.rgb, uMid.rgb, smoothstep(0.0, 0.2, up));
  c = mix(c, uZenith.rgb, smoothstep(0.08, 0.8, up));
  float az = dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5)) * 0.5 + 0.5;
  float cs = max(dot(d, uSun.xyz), 0.0);
  float band = exp(-abs(d.y) * uMid.w) * az * az * az * az * az;
  c += uGlow.rgb * (band * uGlow.w + pow(cs, uHorizon.w) * uBelow.w);
  // below: the cloud sea far off, lit on the side the sun is on
  return mix(c, uBelow.rgb + uGlow.rgb * uGlow.w * 0.32 * az * az * az * exp(min(d.y, 0.0) * 5.0), smoothstep(0.01, -0.16, d.y));
}
// what a surface sees when it looks that way: the sky, a soft sun, and one long window of cool light high on the
// left, the way a jeweller lights a stone; k widens the lights for rougher surfaces
vec3 window(vec3 d, float k) {
  const vec3 B = vec3(-0.5500, 0.7000, 0.4555), U = vec3(0.6378, 0.0, 0.7702), V = vec3(0.5391, 0.7141, -0.4465);
  float c = max(dot(d, B), 1e-3), u = abs(dot(d, U) / c), v = abs(dot(d, V) / c), e = 0.03 + 0.5 * k;
  return uFill.rgb * (step(0.0, dot(d, B)) * smoothstep(0.62 + e, 0.62 - e, u) * smoothstep(0.15 + e, 0.15 - e, v) * mix(9.0, 2.5, k));
}
// two narrower ones, warm: one standing at the front right, one lying below; between the three a facet is either
// bright or dark, and that contrast is what reads as cut crystal
vec3 lamps(vec3 d, float k) {
  const vec3 B = vec3(0.7071, 0.1961, 0.6794), U = vec3(0.6928, 0.0, -0.7211), V = vec3(0.1414, -0.9806, 0.1359);
  float c = max(dot(d, B), 1e-3), u = abs(dot(d, U) / c), v = abs(dot(d, V) / c), e = 0.02 + 0.3 * k;
  float a = step(0.0, dot(d, B)) * smoothstep(0.1 + e, 0.1 - e, u) * smoothstep(0.85 + e, 0.85 - e, v);
  float y = max(-d.y, 1e-3), p = abs(d.x / y + 0.35), q = abs(d.z / y - 0.75);
  float b = step(d.y, 0.0) * smoothstep(1.3 + e, 1.3 - e, p) * smoothstep(0.12 + e, 0.12 - e, q);
  return (vec3(1.0, 0.72, 0.46) * a * 0.9 + vec3(1.0, 0.55, 0.22) * b * 0.55) * mix(1.0, 0.4, k) * uFill.w;
}
// by day the set turns white, and on a white set glass and dark stone lose their edges; so, as in any product
// photograph, black cards hang just out of frame: one along the left, one underneath
float white() { return sat((1.0 - uFill.w) * 1.5); }
float cards(vec3 d) {
  float left = smoothstep(0.2, 0.62, dot(d, vec3(-0.86, 0.08, 0.5))), under = smoothstep(0.05, 0.6, -d.y);
  return 1.0 - white() * 0.92 * max(left, under);
}
vec3 env(vec3 d, float k) {
  float cs = max(dot(d, uSun.xyz), 0.0);
  return sky(d) * cards(d) + uSunCol.rgb * pow(cs, mix(1400.0, 24.0, k)) * mix(14.0, 0.5, k) + window(d, k) + lamps(d, k);
}
`;

export const SHADOW = `
uniform highp sampler2DShadow uShadow;
float shadow1(vec3 p) {
  vec3 s = (uShadowM * vec4(p, 1.0)).xyz;
  if (abs(s.x - 0.5) > 0.499 || abs(s.y - 0.5) > 0.499 || s.z < 0.0) return 1.0;
  return textureLod(uShadow, vec3(s.xy, min(s.z, 0.9995)), 0.0);
}
float shadow5(vec3 p) {
  vec3 s = (uShadowM * vec4(p, 1.0)).xyz;
  if (abs(s.x - 0.5) > 0.495 || abs(s.y - 0.5) > 0.495 || s.z < 0.0) return 1.0;
  s.z = min(s.z, 0.9995) - 0.0008;
  vec2 e = 1.3 / vec2(textureSize(uShadow, 0));
  return (textureLod(uShadow, s, 0.0) * 2.0
    + textureLod(uShadow, s + vec3(e.x, e.y * 0.4, 0.0), 0.0) + textureLod(uShadow, s + vec3(-e.x, -e.y * 0.4, 0.0), 0.0)
    + textureLod(uShadow, s + vec3(-e.x * 0.4, e.y, 0.0), 0.0) + textureLod(uShadow, s + vec3(e.x * 0.4, -e.y, 0.0), 0.0)) / 6.0;
}
`;

export const FORM = { gone: 0, home: 1, spiral: 2, flow: 3, rings: 4, lattice: 5, field: 6, trail: 7, halo: 8 };
export const STAGGER = { random: 0, outward: 1, inward: 2, height: 3, along: 4 };

export const POSE = `
struct Pose { vec3 p; vec4 q; vec3 s; float dark; float lit; };

uniform int uFormA, uFormB;
uniform vec4 uParA[3];
uniform vec4 uParB[3];
uniform vec4 uMorph;      // progress, stagger, order, range
uniform vec4 uMotion;     // drift, swirl, lift, tumble
uniform vec3 uOrigin;
uniform vec4 uRing[7];
uniform float uCount, uSizeK;

uint pcg(uint v) { uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float rnd(uint id, uint salt) { return float(pcg(id ^ (salt * 0x9E3779B9u)) >> 8) / 16777216.0; }
vec4 rnd4(uint id, uint salt) { return vec4(rnd(id, salt), rnd(id, salt + 1u), rnd(id, salt + 2u), rnd(id, salt + 3u)); }
vec2 gauss2(float a, float b) { return sqrt(-2.0 * log(max(a, 1e-5))) * vec2(cos(TAU * b), sin(TAU * b)); }

vec4 qmul(vec4 a, vec4 b) { return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 qaxis(vec3 n, float a) { return vec4(n * sin(a * 0.5), cos(a * 0.5)); }
// the rotation that stands a crystal (long axis y) along d
vec4 qalong(vec3 d) { return normalize(vec4(d.z, 0.0, -d.x, 1.0 + max(d.y, -0.9995))); }
vec3 rdir(vec4 h) { float z = h.x * 2.0 - 1.0, r = sqrt(max(1.0 - z * z, 0.0)); return vec3(r * cos(TAU * h.y), z, r * sin(TAU * h.y)); }

// a stone with nothing in it but dust: chips hang in the gaps while it is open
Pose fHome(vec4 h, vec4 g, float t, vec4 P[3]) {
  Pose o;
  float open = P[0].x;
  vec3 d = rdir(h);
  float r = P[0].y * pow(h.z, 0.5) * (0.35 + 1.15 * open);
  o.p = d * vec3(1.0, 1.3, 1.0) * r + vec3(sin(t * 0.3 + h.w * 20.0), cos(t * 0.23 + g.x * 20.0), sin(t * 0.27 + g.y * 20.0)) * 0.08 * open;
  o.q = qaxis(rdir(g), t * (0.2 + 0.5 * g.w) + g.z * TAU);
  o.s = vec3(0.4, 1.0, 0.4) * (0.02 + 0.075 * g.w * g.w * g.w) * smoothstep(0.02, 0.35, open - h.w * 0.25);
  o.dark = h.w; o.lit = 0.12;
  return o;
}

// investment: a spiral in which every turn stands taller than the last
Pose fSpiral(vec4 h, vec4 g, float t, vec4 P[3]) {
  Pose o;
  float R = P[0].x, cone = P[0].y, tight = P[0].w, tall = P[1].x;
  bool halo = h.y > P[1].y;
  float rn = 0.045 + 0.955 * pow(h.z, 0.7);
  vec2 n = gauss2(h.w, g.x);
  float a = floor(h.x * 2.0) * PI + log(rn) * tight + (halo ? (g.y - 0.5) * PI : n.x * (0.035 + 0.1 * rn)) + P[0].z;
  float r = R * rn * (1.0 + n.y * 0.02);
  vec3 u = vec3(cos(a), 0.0, sin(a));
  o.p = u * r + vec3(0.0, cone * (pow(rn, 1.9) - 0.4) + (g.z - 0.5) * (halo ? 1.6 : 0.16), 0.0);
  vec3 axis = normalize(vec3(0.0, 1.0, 0.0) + u * (0.05 + 0.45 * rn) + (g.xyz - 0.5) * 0.4);
  o.q = qmul(qalong(axis), qaxis(vec3(0.0, 1.0, 0.0), h.w * TAU + t * 0.08));
  float L = mix(0.05, tall, pow(rn, 1.7)) * (0.4 + 0.95 * g.w * g.w);
  o.s = halo ? vec3(0.4, 1.0, 0.4) * 0.05 * (0.4 + g.w) : vec3(0.2, 1.0, 0.2) * L;
  o.dark = halo ? 0.8 : fract(g.w * 7.0);
  o.lit = 0.9 * exp(-rn * 7.0);
  return o;
}

// consulting: currents, tangled until the front passes, then parallel
vec3 flowAt(float x, float lane, vec2 j, float t, vec4 P[3]) {
  float L = P[0].x, W = P[0].y, f = P[1].y, s = lane * 41.0;
  float ang = P[1].z * x / L + (lane - 0.5) * 2.6;
  vec3 ord = vec3(x, (lane - 0.5) * W * 0.95 + sin(ang) * W * 0.3, cos(ang) * W * 0.62);
  vec3 c = vec3(sin(x * f * 1.3 + s + t * 0.35) * 0.6,
    sin(x * f * 1.9 + s * 1.7 + t * 0.5) + 0.4 * sin(x * f * 3.7 + s * 2.3 - t * 0.4),
    cos(x * f * 1.6 + s * 2.1 - t * 0.45) + 0.4 * sin(x * f * 3.3 + s * 3.1 + t * 0.3));
  float o = 1.0 - smoothstep(P[0].z - P[0].w, P[0].z + P[0].w, x);
  return ord + vec3(0.0, j * mix(0.22, 0.05, o)) + c * P[1].x * (1.0 - o);
}
Pose fFlow(vec4 h, vec4 g, float t, vec4 P[3]) {
  Pose o;
  float L = P[0].x, lanes = P[1].w;
  float lane = (floor(h.x * lanes) + 0.5) / lanes;
  float x = (fract(h.y + P[2].x) * 2.0 - 1.0) * L;
  vec2 j = gauss2(h.z, h.w);
  o.p = flowAt(x, lane, j, t, P);
  vec3 d = normalize(flowAt(x + 0.12, lane, j, t, P) - flowAt(x - 0.12, lane, j, t, P));
  o.q = qmul(qalong(d), qaxis(vec3(0.0, 1.0, 0.0), g.x * TAU));
  float len = (0.12 + 0.5 * g.y * g.y) * smoothstep(1.0, 0.8, abs(x) / L);
  o.s = vec3(0.028 + 0.035 * g.z, 1.0, 0.028 + 0.035 * g.z) * vec3(smoothstep(0.0, 0.1, len), len, smoothstep(0.0, 0.1, len));
  float gold = step(0.8, fract(lane * lanes * 0.371 + 0.13));
  float front = exp(-sq((x - P[0].z) / (P[0].w * 0.45)));
  o.dark = mix(0.62 + 0.38 * g.w, 0.05, gold); o.lit = 0.16 * gold + front * mix(0.10, 0.5, gold);
  return o;
}

// programme management: seven orbits that fall into one plane round the stone
Pose fRings(vec4 h, vec4 g, float t, vec4 P[3]) {
  Pose o;
  float align = P[0].z;
  float j = floor(h.x * 7.0), jn = j / 6.0;
  float R = mix(P[0].x, P[0].y, jn);
  float dir = mix(mod(j, 2.0) < 0.5 ? 1.0 : -1.0, 1.0, align);
  float a = h.y * TAU + P[0].w * (1.25 - 0.6 * jn) * mix(mod(j, 2.0) < 0.5 ? 1.0 : -1.0, 1.0, step(0.5, align));
  a = h.y * TAU + P[0].w * (1.25 - 0.6 * jn);
  vec2 n = gauss2(h.z, h.w);
  float wide = mix(0.05, (P[0].y - P[0].x) / 6.0 * 0.36, align);
  vec3 l = vec3(cos(a) * (R + n.x * wide), n.y * mix(0.05, 0.022, align), sin(a) * (R + n.x * wide));
  vec4 q = uRing[int(j)];
  o.p = qrot(q, l);
  o.q = qmul(q, qaxis(rdir(g), g.z * TAU + t * (0.2 + g.w)));
  float big = step(0.988, g.x);
  float s = (0.02 + 0.055 * g.y * g.y * g.y) * (1.0 + 2.4 * big);
  o.s = vec3(0.75, 1.0, 0.6 + 0.4 * g.w) * s;
  float head = pow(max(cos(a - P[1].x - mix(j * 0.9, 0.0, align)), 0.0), 90.0);
  o.dark = mix(fract(g.w * 5.3), 0.3, big); o.lit = (0.05 + 0.9 * head) * (1.0 - 0.85 * big);
  return o;
}

// implementation: a lattice locks together; what the scan has passed sits exactly where it should
Pose fLattice(float id, vec4 h, vec4 g, float t, vec4 P[3]) {
  Pose o;
  float n = P[0].x, S = P[0].y, sp = 2.0 * S / (n - 1.0), nodes = n * n * n, edges = 3.0 * n * n * (n - 1.0);
  vec3 c; vec3 axis = vec3(0.0, 1.0, 0.0);
  float rod = 0.0;
  if (id < nodes) {
    c = vec3(mod(id, n), floor(mod(id, n * n) / n), floor(id / (n * n)));
  } else {
    float e = id < nodes + edges ? id - nodes : floor(h.x * edges);
    float ax = floor(e / (n * n * (n - 1.0)));
    e -= ax * n * n * (n - 1.0);
    vec3 k = vec3(mod(e, n - 1.0) + 0.5, mod(floor(e / (n - 1.0)), n), floor(e / ((n - 1.0) * n)));
    if (id >= nodes + edges) k.x += fract(h.y + t * 0.07) - 0.5;
    c = ax < 0.5 ? k.xyz : ax < 1.5 ? k.zxy : k.yzx;
    axis = ax < 0.5 ? vec3(1.0, 0.0, 0.0) : ax < 1.5 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
    rod = 1.0;
  }
  vec3 p = (c - (n - 1.0) * 0.5) * sp;
  float r = length(p) / S;
  float keep = smoothstep(P[1].w, P[1].w - 0.04, r) * smoothstep(P[2].x, P[2].x + 0.05, r);
  float done = smoothstep(-0.5, 0.5, P[1].x - p.y);
  float line = exp(-sq((p.y - P[1].x) / 0.28));
  o.p = p + (h.xyz - 0.5) * (id >= nodes + edges ? 2.6 : 1.5) * (1.0 - done) * P[1].z;
  vec4 rest = qmul(qalong(axis), qaxis(vec3(0.0, 1.0, 0.0), 0.5236));
  o.q = normalize(mix(qaxis(rdir(g), 1.2 + t * 0.15), rest * (dot(rest, vec4(0.0, 0.0, 0.0, 1.0)) < 0.0 ? -1.0 : 1.0), clamp(done + 1.0 - P[1].z, 0.0, 1.0)));
  o.s = (rod > 0.5 ? (id >= nodes + edges ? vec3(0.028, 0.05, 0.028) * (0.4 + 1.2 * g.y) : vec3(0.032, sp * 0.43, 0.032)) : vec3(0.15, 0.17, 0.15)) * keep;
  o.dark = rod > 0.5 ? (id >= nodes + edges ? 0.1 : 0.62 + 0.3 * g.w) : 0.12;
  o.lit = line * 1.3 + (id >= nodes + edges ? 0.55 * done : 0.0) + (rod > 0.5 ? 0.12 : 0.3) * done;
  return o;
}

// insights: a sea of crystal that settles until one line runs through it
Pose fField(float id, vec4 h, vec4 g, float t, vec4 P[3]) {
  Pose o;
  float cols = P[0].x, a = P[0].y, rows = floor(uCount / cols);
  float cx = mod(id, cols), cz = floor(id / cols);
  vec2 q = vec2((cx - cols * 0.5 + 0.5 * mod(cz, 2.0)) * a * 1.732, (cz - rows * 0.5) * a * 1.5) * vec2(1.0, 1.0);
  float x = q.x, z = q.y;
  float nz = sin(x * 0.31 + t * 0.5) * cos(z * 0.37 - t * 0.35) + 0.55 * sin(x * 0.83 - z * 0.59 + t * 0.7) + 0.35 * sin(x * 1.7 + z * 1.3 - t * 0.9) + 0.5 * (h.x - 0.5);
  float zc = sin(x * 0.21 + P[1].x) * 2.0 + sin(x * 0.47 + 1.7) * 0.7;
  float ridge = exp(-sq((z - zc) / P[1].y));
  float run = smoothstep(0.0, 1.5, P[1].z - x);
  float front = exp(-sq((x - P[1].z) / 1.1)) * ridge;
  float edge = smoothstep(1.0, 0.8, max(abs(cz / rows * 2.0 - 1.0), abs(cx / cols * 2.0 - 1.0)));
  float y = nz * P[0].z + ridge * run * P[1].w + (h.y - 0.5) * 0.1;
  float H = P[0].w;
  o.p = vec3(x, y - H + (edge - 1.0) * 3.0, z);
  o.q = vec4(0.0, 0.0, 0.0, 1.0);
  o.s = vec3(a * 0.93, H, a * 0.93) * smoothstep(0.0, 0.2, edge);
  o.dark = mix(0.62 + 0.38 * h.z, 0.0, ridge * run); o.lit = ridge * run * 0.75 + front * 2.0;
  return o;
}

// the wake the stone leaves as it climbs
Pose fTrail(vec4 h, vec4 g, float t, vec4 P[3]) {
  Pose o;
  float u = fract(h.x + t * P[0].z * (0.5 + 0.5 * h.y));
  float r = P[0].y * (0.35 + 0.65 * h.z) * (1.0 + u * 1.1);
  float a = h.w * TAU + u * 3.5 + t * 0.12;
  o.p = vec3(cos(a) * r, 1.5 - u * P[0].x, sin(a) * r);
  o.q = qaxis(rdir(g), g.z * TAU + t * (0.3 + g.w));
  o.s = vec3(0.26, 1.0, 0.26) * (0.03 + 0.2 * pow(g.y, 5.0)) * smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.6, u) * step(fract(h.w * 13.7), P[0].w);
  o.dark = g.w * (1.0 - P[1].x); o.lit = 0.06;
  return o;
}

// loose chips resting in the air round the stone
Pose fHalo(vec4 h, vec4 g, float t, vec4 P[3]) {
  Pose o;
  float r = mix(P[0].x, P[0].y, pow(h.z, 1.6));
  vec3 d = rdir(h) * vec3(1.0, P[0].z, 1.0);
  float a = t * 0.05 * (1.0 - 0.5 * h.z);
  d.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * d.xz;
  o.p = d * r + vec3(0.0, sin(t * 0.4 + h.w * 30.0) * 0.08, 0.0);
  o.q = qaxis(rdir(g), g.z * TAU + t * (0.1 + 0.3 * g.w));
  o.s = vec3(0.5, 1.0, 0.5) * (0.03 + 0.11 * pow(g.y, 4.0)) * step(h.w, P[0].w);
  o.dark = fract(g.w * 3.7) * 0.2; o.lit = 0.05;
  return o;
}

Pose formAt(int f, float id, vec4 h, vec4 g, float t, vec4 P[3]) {
  if (f == 1) return fHome(h, g, t, P);
  if (f == 2) return fSpiral(h, g, t, P);
  if (f == 3) return fFlow(h, g, t, P);
  if (f == 4) return fRings(h, g, t, P);
  if (f == 5) return fLattice(id, h, g, t, P);
  if (f == 6) return fField(id, h, g, t, P);
  if (f == 7) return fTrail(h, g, t, P);
  if (f == 8) return fHalo(h, g, t, P);
  Pose o;
  o.p = vec3(0.0); o.q = vec4(0.0, 0.0, 0.0, 1.0); o.s = vec3(0.0); o.dark = 0.0; o.lit = 0.0;
  return o;
}
`;

// blends pose A into pose B; expects A and B to be computed by the caller (pieces and crystals differ only there)
export const MORPH = `
// slim: they shrink before they fly and grow after they land, so what is in the air stays fine
Pose blend(Pose A, Pose B, vec4 h, vec4 g, float t, float slim) {
  float order = uMorph.z, s;
  if (order < 0.5) s = h.w;
  else if (order < 1.5) s = length(A.p - uOrigin) / uMorph.w;
  else if (order < 2.5) s = 1.0 - length(B.p - uOrigin) / uMorph.w;
  else if (order < 3.5) s = (B.p.y - uOrigin.y) / uMorph.w;
  else s = (B.p.x - uOrigin.x) / uMorph.w;
  s = sat(sat(s) * 0.8 + g.w * 0.2);
  float pr = sat((uMorph.x - s * uMorph.y) / max(1.0 - uMorph.y, 1e-3));
  float e = pr * pr * pr * (pr * (pr * 6.0 - 15.0) + 10.0);
  float arc = sin(PI * pr);
  Pose o;
  o.p = mix(A.p, B.p, e);
  o.p += vec3(sin(h.x * 40.0 + o.p.y * 0.5 + t * 0.6), cos(h.y * 40.0 + o.p.z * 0.5 + t * 0.5), sin(h.z * 40.0 + o.p.x * 0.5 - t * 0.55)) * uMotion.x * arc;
  o.p.y += uMotion.z * arc * (0.4 + h.z);
  float w = uMotion.y * arc * (0.5 + g.x);
  o.p.xz = mat2(cos(w), sin(w), -sin(w), cos(w)) * o.p.xz;
  o.q = normalize(mix(A.q, B.q * (dot(A.q, B.q) < 0.0 ? -1.0 : 1.0), e));
  o.q = qmul(qaxis(rdir(h), uMotion.w * arc * (g.y * 2.0 - 1.0)), o.q);
  o.s = mix(A.s, B.s, mix(e, B.s.y < A.s.y ? smoothstep(0.0, 0.55, pr) : smoothstep(0.45, 1.0, pr), slim));
  o.dark = mix(A.dark, B.dark, e);
  o.lit = mix(A.lit, B.lit, smoothstep(0.0, 0.4, pr)) + arc * 0.04;
  return o;
}
// the pointer parts whatever it passes through, and lights it
void touch(inout Pose o, vec3 pivot) {
  if (uPtr.w <= 0.0) return;
  vec3 v = pivot + o.p - uCam.xyz;
  float along = dot(v, uPtr.xyz);
  vec3 off = v - uPtr.xyz * along;
  float reach = 0.05 * along + 0.35;
  float k = uPtr.w * exp(-dot(off, off) / (reach * reach)) * step(0.5, along);
  o.p += normalize(off + 1e-4) * k * reach * 0.75;
  o.lit += k * 0.5;
}
`;
