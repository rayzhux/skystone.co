// All the GLSL. docs/MAP.md explains the ideas; the short version:
//
// A landscape is two pictures. "Lines" holds two numbers at every point, both counted in lines: how high the
// ground is, and how far the point is from the shore (negative at sea). "Relief" holds slope, height and how
// enclosed the ground is. Wherever a number in "lines" passes a whole number, there is a line; so two landscapes
// can be mixed, and the lines flow from one to the other without ever breaking.
//
// Counts are kept as whole part and fraction, because a half float cannot hold 100.03 closely enough.

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;

/** The kinds of landscape, and what carries on past the edge of the picture. Ruled lines go on for ever; land with a
    sea around it (`uSea`: centre, squash, radius) ends in open water; any other land ends in blank paper. */
export const KIND = { land: 0, calm: 1, ridges: 2, print: 3, sea: 4 };
const BEYOND = `
/** A place in the picture as the land's own file has it, when the land has been moved, turned or scaled to fit. */
vec2 local(vec2 p, vec4 at) { p -= at.xy; return vec2(p.x * at.z + p.y * at.w, p.y * at.z - p.x * at.w); }
vec2 beyond(vec2 p, int kind, vec4 rule, vec4 sea, vec4 at, float spacing) {
  if (kind == ${KIND.land}) p = local(p, at);
  float ruled = (dot(p, rule.xy) - rule.z) * rule.w;
  if (kind == ${KIND.calm}) return vec2(ruled);
  if (kind == ${KIND.ridges}) return vec2(ruled, 40.5);
  // seen from its starting line, open water is ruled evenly up to the horizon, and wider apart towards the reader
  if (kind == ${KIND.sea}) return vec2(.5, -rule.w * log(1. + 4. / max(dot(p, rule.xy) - rule.z, .04)));
  if (kind == ${KIND.land} && sea.w > 0.) return vec2(.5, -pow(max(length((p - sea.xy) * vec2(1., sea.z)) - sea.w, 0.) * 512. / length(at.zw), .62) * spacing);
  return vec2(.5, 40.5);        // between two lines, so that level ground stays bare
}
`;
const FRONT = `
/** How far the change from one landscape to the next has got at a place, as it crosses the land. */
float front(vec2 p, float t, vec4 way) {
  if (t <= 0.) return 0.;
  if (t >= 1.) return 1.;
  float w = clamp(dot(p, way.xy) * .5 + .5 + (noise(p * 2.1 + 7.) - .5) * way.w, 0., 1.);
  float k = clamp(t * (1. + way.z) - w * way.z, 0., 1.);
  return k * k * (3. - 2. * k);
}
`;

export const FULL_VS = `${HEAD}
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;

// ---------------------------------------------------------------- making a landscape
export const FIELD_FS = `${HEAD}
uniform sampler2D uLand, uSoft;
uniform int uKind;
uniform float uSize;             // picture size
uniform float uUp;               // height in the picture for one metre of ground
uniform float uEvery, uShore;    // metres between lines; how closely the water lines are spaced
uniform float uMargin;           // the share of the picture, along each edge, in which the land gives way to what lies beyond
uniform vec4 uRule, uSea, uAt;   // straight lines: direction (xy), where they start, how many; the open sea; where the land is put
layout(location = 0) out vec4 oLines;
layout(location = 1) out vec4 oRelief;
${NOISE}
${BEYOND}
vec2 count(float v) { float w = floor(v); return vec2(w, v - w); }
float inland(vec2 p) { return uMargin > 0. ? 1. - smoothstep(0., 1., length(max(abs(p) - 1. + uMargin, 0.) / uMargin)) : 1.; }
/** Height and distance from the shore, read between the points of the file by hand: not every phone can blend floats. */
vec2 ground(vec2 p) {
  vec2 at = (vec2(p.x, -p.y) * .5 + .5) * uSize - .5, f = fract(at);
  ivec2 i = ivec2(floor(at)), top = ivec2(int(uSize) - 1), o = ivec2(1, 0);
  #define GET(k) texelFetch(uLand, clamp(i + k, ivec2(0), top), 0).rg
  return mix(mix(GET(o.yy), GET(o.xy), f.x), mix(GET(o.yx), GET(o.xx), f.x), f.y);
}
float height(vec2 p) { vec2 q = local(p, uAt); return ground(q).r * uUp * min(inland(p), inland(q)); }
/** The ball of a thumb: a low dome. */
float dome(vec2 p) { return (1. - smoothstep(0., 1.05, length(p * vec2(1.28, .95)))) * uUp; }
void main() {
  vec2 uv = gl_FragCoord.xy / uSize, p = vec2(uv.x * 2. - 1., 1. - uv.y * 2.), lines = beyond(p, uKind, uRule, uSea, uAt, uShore), slope = vec2(0);
  float z = 0., ao = 0.;
  if (uKind == ${KIND.land} || uKind == ${KIND.ridges}) {
    vec2 q = local(p, uAt), land = ground(q), e = vec2(2. / uSize, 0);
    float in_ = min(inland(p), inland(q)), size = 1. / length(uAt.zw);
    z = land.r * uUp * in_;
    slope = vec2(height(p + e) - height(p - e), height(p + e.yx) - height(p - e.yx)) / (2. * e.x);
    // how far below its surroundings the ground lies, near and far
    vec2 at = vec2(q.x, -q.y) * .5 + .5; float near = 0., far = 0.;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      near += textureLod(uSoft, at + vec2(i, j) * 9. / 1024., 3.).r; far += textureLod(uSoft, at + vec2(i, j) * 30. / 1024., 5.).r;
    }
    ao = ((near / 25. - land.r) + (far / 25. - land.r) * .5) * uUp * in_;
    if (uKind == ${KIND.land}) {
      float s = land.g * size, shore = uShore > 0. ? (s > 0. ? s * .3 : -pow(-s, .62) * uShore) : 40.5;
      lines = mix(lines, vec2(land.r / uEvery, shore), in_);
    }
  }
  if (uKind == ${KIND.print}) {
    // ovals that open into arches above and lie almost level below
    vec2 q = p - vec2(.02, -.06);
    q += vec2(noise(p * 2.3 + 3.) - .5, noise(p * 2.3 + 9.) - .5) * .13 + vec2(noise(p * 6. + 5.) - .5, noise(p * 6. + 1.) - .5) * .022;
    float below = 1. - smoothstep(-.9, 0., q.y);
    lines = vec2(length(vec2(q.x * mix(1.32, .62, below), q.y * mix(.92, 1.12, below))) * uRule.w, 40.5);
    z = dome(p);
    slope = vec2(dome(p + vec2(.004, 0)) - z, dome(p + vec2(0, .004)) - z) / .004;
  }
  oLines = vec4(count(lines.x), count(lines.y));
  oRelief = vec4(slope, z, ao);
}`;

// ---------------------------------------------------------------- mixing two landscapes, and moving water
export const MIX_FS = `${HEAD}
uniform sampler2D uA0, uA1, uB0, uB1;
uniform float uT, uSize, uTime, uWave;
uniform vec4 uFront;             // the change crosses the land: direction (xy), how gradual, how ragged
layout(location = 0) out vec4 oLines;
layout(location = 1) out vec4 oRelief;
${NOISE}
${FRONT}
vec2 count(float v) { float w = floor(v); return vec2(w, v - w); }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / uSize, p = vec2(uv.x * 2. - 1., 1. - uv.y * 2.);
  float m = front(p, uT, uFront);
  vec4 a = texelFetch(uA0, c, 0), b = texelFetch(uB0, c, 0);
  vec2 lines = mix(a.xz + a.yw, b.xz + b.yw, m);
  vec4 relief = mix(texelFetch(uA1, c, 0), texelFetch(uB1, c, 0), m);
  if (uWave > 0.) {
    for (int i = 0; i < 5; i++) {
      float f = float(i), k = 5. + f * 5.3, s = sin(f * 2.4 + .6), h = uWave / (1. + f * .9);
      vec2 d = normalize(vec2(s * .55, 1.));
      float ph = dot(p, d) * k + uTime * (.55 + f * .17) + f * 1.7;
      relief.z += h * sin(ph); relief.xy += h * k * cos(ph) * d;
    }
  }
  oLines = vec4(count(lines.x), count(lines.y));
  oRelief = relief;
}`;

// ---------------------------------------------------------------- the land
export const QUIET = 8;
const SCREEN = `
uniform float uDpr;
uniform vec2 uView;              // screen size in CSS pixels
uniform vec4 uQuiet[${QUIET}];   // boxes of words, in CSS pixels from the top left; lines taper away before them
uniform float uSoftness[${QUIET}];
uniform float uIsland[${QUIET}];   // whether the water lines ring this one
uniform vec2 uPart;              // the water lines ring the words: how far apart, and how much flatter they lie than the screen
/** Distance in CSS pixels to the nearest island of words, corners rounded; and how quiet the drawing has to be here:
    1 behind any words, falling to 0 at the end of each box's own margin. */
float words(out float hush, out float isle) {
  vec2 s = vec2(gl_FragCoord.x, uView.y * uDpr - gl_FragCoord.y) / uDpr;
  float near = 1e4; hush = isle = 0.;
  for (int i = 0; i < ${QUIET}; i++) {
    if (uSoftness[i] <= 0.) continue;
    vec2 c = (uQuiet[i].xy + uQuiet[i].zw) * .5, h = (uQuiet[i].zw - uQuiet[i].xy) * .5;
    float r = min(min(h.x, h.y), uSoftness[i] * .4);
    vec2 d = (abs(s - c) - h + r) * vec2(1., uPart.y);
    float away = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r, k = 26., q = max(k - abs(near - away), 0.) / k;
    float here = 1. - smoothstep(0., 1., away / uSoftness[i]);
    hush = max(hush, here);
    if (uIsland[i] > 0.) { near = min(near, away) - q * q * k * .25; isle = max(isle, here); }
  }
  return near;
}
float quiet() { float hush, isle; words(hush, isle); return hush; }
/** How much of a pixel a line covers, given its distance and its width, both in device pixels. */
float cover(float d, float w) { return clamp(min(d + .62, w * .5) - max(d - .62, -w * .5), 0., 1.24) / 1.24; }
`;
export const LAND_VS = `${HEAD}
layout(location = 0) in vec2 aAt;
uniform sampler2D uRelief;
uniform mat4 uCamera;
uniform float uRepeat, uRise;    // how far the relief is repeated past its edges (seen above a half); how far it has risen
out vec2 vP;
out vec3 vW;
void main() {
  vec2 uv = vec2(aAt.x, -aAt.y) * .5 + .5, past = max(abs(aAt) - 1., 0.);
  float z = textureLod(uRelief, uv, 0.).b * uRise * (past.x + past.y > 0. ? max(uRepeat * 2. - 1., 0.) : 1.);
  vP = aAt; vW = vec3(aAt, z);
  gl_Position = uCamera * vec4(aAt, z, 1.);
}`;
export const LAND_FS = `${HEAD}
in vec2 vP;
in vec3 vW;
out vec4 oColor;
uniform sampler2D uLines, uRelief;
uniform float uTime, uRepeat, uRise, uT;
uniform vec3 uEye, uLight;
uniform int uKindA, uKindB;      // the two landscapes being mixed, for what lies past the edge of the picture
uniform vec4 uRuleA, uRuleB, uSeaA, uSeaB, uAtA, uAtB, uFront, uFade;  // and a place, and the distances from it over which the lines die away
uniform vec2 uSpacing, uTile;    // their water lines' spacing; whether each repeats like a pattern
uniform vec2 uWeight;            // the thinnest and thickest line, in CSS pixels
uniform vec4 uTone;              // darkness of level ground, of shade, of hollows; strength of the tint
uniform float uLines1, uFlow, uSwell, uFine;  // strength of all lines; the water lines' drift; how much they sway
uniform vec4 uGleam;             // the sun's bearing (xy), how wide its path on the water is, and how strong
uniform vec3 uPaper, uGround, uInkA, uInkB, uInkC, uShade, uGlow, uWater, uWaterInk, uFar;
uniform vec3 uInkAt;             // heights at which the first ink gives way to the second and third; spread by place
uniform vec2 uHaze;              // distances between which the land fades
uniform vec2 uTouch;             // the line under the pointer: its count, negative at sea, and how strongly it is lit
uniform float uCrowd;            // how dark crowded lines are allowed to become
uniform vec2 uReveal;            // the opening: how many lines have been drawn, out to sea and up the land
uniform vec4 uGold;              // its height in lines, its strength, its width, and the glint's bearing
uniform vec3 uGoldInk, uGoldLit;
uniform float uHold;             // 1 where the gold line runs clear of the words and keeps its strength beside them
uniform float uStep, uSheet;     // cut the land into level sheets; the height of one
uniform vec3 uSheetA, uSheetB;
uniform float uPrint;            // finger marks: breaks and forks in the lines, and an uneven edge
uniform vec4 uForks[8];
${SCREEN}
${NOISE}
${BEYOND}
${FRONT}
/** A cubic B-spline through four bilinear reads, so the lines curve smoothly however far the picture is enlarged. */
vec4 cubic(sampler2D t, vec2 uv) {
  vec2 size = vec2(textureSize(t, 0)), p = uv * size - .5, f = fract(p), i = floor(p), f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (i + w1 / g0 - .5) / size, h1 = (i + w3 / g1 + 1.5) / size;
  return g0.y * (g0.x * textureLod(t, h0, 0.) + g1.x * textureLod(t, vec2(h1.x, h0.y), 0.))
       + g1.y * (g0.x * textureLod(t, vec2(h0.x, h1.y), 0.) + g1.x * textureLod(t, h1, 0.));
}
/** One set of lines. v is the count, dv its change per device pixel, w the width in CSS pixels. */
float rule(float v, float dv, float w) {
  float apart = 1. / (dv * uDpr + 1e-6), id = floor(v + .5), five = step(abs(mod(id, 5.)), .5);
  w *= 1. + five * .38;
  w = min(w, apart * .74);
  // where lines would crowd together they thin out, every fifth one last, and settle into an even tone
  float room = mix(smoothstep(1.3, 3.1, apart), smoothstep(.4, 1., apart), five);
  float line = cover(abs(v - id) / (dv + 1e-6), w * room * uDpr);
  return mix(clamp(w / apart, 0., 1.) * uCrowd, line, smoothstep(.45, 1.5, apart));
}
void main() {
  vec2 uv = vec2(vP.x, -vP.y) * .5 + .5;
  vec4 l = cubic(uLines, uv), g = textureLod(uRelief, uv, 0.);
  float up = l.r + l.g, shore = l.b + l.a, alone = 1.;
  float out_ = max(abs(vP.x), abs(vP.y));
  if (out_ > 1.) {
    float more = max(uRepeat * 2. - 1., 0.);
    g *= vec4((1. - 2. * mod(floor(uv), 2.)) * more, more, more);
    if (uTile.x + uTile.y > .5) alone = abs(uRepeat * 2. - 1.);
  }
  if (out_ > .97 && (uRepeat > .5 ? max(uTile.x, uTile.y) : 0.) < .5) {
    vec2 b = mix(beyond(vP, uKindA, uRuleA, uSeaA, uAtA, uSpacing.x), beyond(vP, uKindB, uRuleB, uSeaB, uAtB, uSpacing.y), front(vP, uT, uFront));
    vec2 m = mix(vec2(up, shore), b, smoothstep(.97, .995, out_));
    up = m.x; shore = m.y;
  }
  if (uPrint > 0.) {
    // forks: a line ends wherever two spirals of opposite hand are pulled apart. The angle between the two ends is
    // used, not the difference of two angles, so the count only jumps on the short line that joins them.
    for (int i = 0; i < 8; i++) {
      vec2 c = (uForks[i].xy + uForks[i].zw) * .5, a = vP - mix(c, uForks[i].xy, uPrint), b = vP - mix(c, uForks[i].zw, uPrint);
      up += atan(b.x * a.y - b.y * a.x, dot(a, b)) / 6.2831853;
    }
  }
  // the water lines part around the words, as they do around an island
  float hush, isle, off = words(hush, isle);
  float coast = shore;
  if (uPart.x > 0. && shore < 0.) {
    float ring = -pow(max(off, 0.) / uPart.x + 1e-3, .8), k = 5., h = max(k - abs(shore - ring), 0.) / k;
    shore = mix(max(shore, ring) + h * h * k * .25, shore, 1. - isle);
  }
  vec2 du = vec2(dFdx(up), dFdy(up)), ds = vec2(dFdx(shore), dFdy(shore));
  if (uPrint > 0.) du = du - floor(du + .5);    // the seam between two spirals is a whole line, so it can be ignored
  float dup = length(du) + 1e-6, dsh = length(ds) + 1e-6;

  float kept = alone * (uFade.w > 0. ? 1. - smoothstep(uFade.z, uFade.w, length(vP - uFade.xy)) : 1.);
  float sea = clamp(.5 - coast / (length(vec2(dFdx(coast), dFdy(coast))) + 1e-6), 0., 1.);
  float dist = length(uEye - vW), haze = smoothstep(uHaze.x, uHaze.y, dist);

  // light and shade
  vec3 n = normalize(vec3(-g.xy * uRise, 1.));
  float lit = clamp(dot(n, uLight) / uLight.z, 0., 2.);
  float hollow = clamp(g.a * uTone.z, -.5, 1.);
  float tone = clamp(uTone.x + (1. - lit) * uTone.y + hollow, 0., 1.);
  float place = clamp((vW.z * uInkAt.x) + dot(vP, vec2(.5, .35)) * uInkAt.z, 0., 1.);
  vec3 ink = mix(uInkA, uInkB, smoothstep(0., uInkAt.y, place));
  ink = mix(ink, uInkC, smoothstep(uInkAt.y, 1., place));

  // the ground: paper, warmed where the light falls and cooled where it does not
  float strong = uTone.w * (1. - haze * .85);
  vec3 ground = mix(uGround, uShade, clamp((1. - lit) * .85 + hollow * .8, 0., 1.) * strong);
  ground = mix(ground, uGlow, clamp((lit - 1.) * 1.3, 0., 1.) * strong);
  vec3 water = mix(uPaper, uWater, (.35 + .65 * exp(min(coast, 0.) * .13)) * (1. - haze));

  // cut into sheets: each lies level, keeps a clean edge, and drops a shadow on the one below
  float edge = 0.;
  if (uStep > 0.) {
    float s = floor(up / 5.), f = up / 5. - s, steep = length(g.xy) + 1e-4;
    float away = (1. - f) * uSheet / steep, facing = dot(g.xy / steep, normalize(uLight.xy));
    float reach = uSheet * (1.1 + 1.5 * max(facing, 0.));
    float thrown = exp(-away / reach * 2.2) * (.34 + .66 * smoothstep(-.35, .7, facing));
    vec3 sheet = mix(uSheetA, uSheetB, clamp(s * 5. * uInkAt.x * uSheet / 5., 0., 1.));
    sheet = mix(sheet, uInkA, thrown * .62);
    float rim = cover(f / (dup / 5.), 1.5 * uDpr) * smoothstep(.2, -.6, facing);
    sheet = mix(sheet, vec3(1), rim * .75);
    ground = mix(ground, mix(sheet, uPaper, haze), uStep);
    tone = mix(tone, .16 + thrown * .3, uStep);
  }

  // the lines
  float w = mix(uWeight.x, uWeight.y, tone * (.45 + .55 * tone));
  w *= (1. - haze * .62) * uLines1;
  float swell = uSwell * (sin(vP.x * 7. + uTime * .23) * sin(vP.y * 6. - uTime * .19) + .6 * sin(vP.x * 3.1 - vP.y * 4.3 + uTime * .13));
  float drift = shore - uFlow + swell * smoothstep(0., -6., shore);
  float open = (1. - hush) * kept;
  float wl = w, ws = mix(1.05, .6, smoothstep(-1., -26., shore)) * (1. - haze * .5) * uLines1;
  if (uPrint > 0.) {
    float r = length(vP * vec2(1.18, .92) - vec2(.0, -.02)) + (noise(vP * 9.) - .5) * .09 + (noise(vP * 34.) - .5) * .05;
    float worn = noise(vP * 13. + 20.), pore = noise(vP * 70.);
    float apart = 1. / (dup * uDpr);
    float press = (1. - smoothstep(.76, .9, r)) * smoothstep(.02, .3, worn + .12) * (.78 + .44 * pore);
    wl = mix(wl, apart * .5 * press, uPrint);
  }
  float cl = rule(up, dup, wl * open), cs = rule(drift, dsh, ws * open);
  if (uPrint > 0.) cl = min(cl, 1.);
  // the opening draws outwards from the shore and up the land
  cs *= smoothstep(0., 5., uReveal.x + shore); cl *= smoothstep(0., 7., uReveal.y - up);
  ground = mix(uPaper, ground, smoothstep(0., 16., uReveal.y - up + 8.) * (1. - hush * .92) * kept);
  water = mix(uPaper, water, smoothstep(0., 12., uReveal.x + shore + 6.) * (1. - hush * .45) * kept);

  vec3 seaInk = uWaterInk;
  if (uGleam.w > 0.) {
    vec2 way = normalize(vP - uEye.xy);
    float wide = uGleam.z * (.6 + .9 * exp(-dist * 1.1)), near = (atan(way.x, way.y) - atan(uGleam.x, uGleam.y)) / wide;
    float broken = smoothstep(1., .1, abs(near) + (noise(vec2(near * 2.6 + 40., coast * .8 - uTime * .4)) - .5) * 1.3);
    broken *= uGleam.w;
    seaInk = mix(seaInk, uGoldLit, broken); ink = mix(ink, uGoldLit, broken);
    cs = min(1., cs * (1. + .8 * broken)); cl = min(1., cl * (1. + .8 * broken));
    water = mix(water, uGoldInk, broken * .1 * (1. - hush)); ground = mix(ground, uGoldInk, broken * .1 * (1. - hush));
  }
  vec3 a = mix(ground, ink, cl * (1. - haze * .3)), b = mix(water, seaInk, cs * (1. - haze * .35));
  vec3 col = mix(a, b, sea);

  // the one gold line
  if (uGold.y > 0.) {
    float land = smoothstep(0., .6, uGold.x), shy = hush * (1. - smoothstep(.8, 1., uHold));
    float d = land > .5 ? abs(up - uGold.x) / dup : abs(coast - min(uGold.x, 0.)) / dsh;
    vec2 across = land > .5 ? du / dup : ds / dsh;
    float gold = cover(d, mix(uGold.z * (1. - haze * .45), wl, uPrint) * uDpr) * uGold.y * (1. - shy * .9) * kept;
    if (land > .5) gold *= 1. - sea;
    float glint = pow(abs(dot(across, vec2(cos(uGold.w), sin(uGold.w)))), 7.);
    float halo = (1. - smoothstep(0., 5. * uDpr, d)) * uGold.y * (1. - shy) * .1 * (1. - uPrint) * kept;
    col = mix(col, uGoldInk, halo);
    col = mix(col, mix(uGoldInk, uGoldLit, glint), clamp(gold, 0., 1.));
  }
  // the whole of one line lights up: everywhere at this height, or at this distance from the shore
  if (uTouch.y > 0.) {
    bool wet = uTouch.x < 0.;
    float d = wet ? abs(coast - uTouch.x) / (length(vec2(dFdx(coast), dFdy(coast))) + 1e-6) : abs(up - uTouch.x) / dup;
    float lit_ = cover(d, 1.7 * uDpr * (1. - haze * .5)) * (wet ? sea : 1. - sea) * uTouch.y * (1. - hush) * kept;
    col = mix(col, uGoldInk, clamp(lit_ + (1. - smoothstep(0., 6. * uDpr, d)) * .14 * uTouch.y * (wet ? sea : 1. - sea) * (1. - hush), 0., 1.));
  }
  float gone = smoothstep(uHaze.y * .8, uHaze.y * 1.7, dist);
  if (gone >= 1.) discard;       // the sky takes over, so that whatever it holds is seen behind the last ridge
  col = mix(col, uFar, gone);
  col += (hash(gl_FragCoord.xy * .37) - .5) / 255.;
  oColor = vec4(col, 1.);
}`;

// ---------------------------------------------------------------- the sky
export const SKY_VS = `${HEAD}
out vec2 vN;
void main() { vN = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(vN, .999999, 1.); }`;
export const SKY_FS = `${HEAD}
in vec2 vN;
out vec4 oColor;
uniform vec3 uTo, uRight, uUp3, uSun, uFar, uMid, uTop, uRing, uSunInk, uSunLit;
uniform vec4 uLens;
uniform vec4 uBelow;             // the colour under the horizon, and how far it hides the sun and its rings
uniform vec4 uRings;             // rings to a radian, strength, how far they reach, the sun's radius
uniform vec2 uSkyLook;           // how high the colours reach; how much of the sun is lit
${SCREEN}
${NOISE}
void main() {
  vec3 d = normalize(uTo + uRight * ((vN.x - uLens.z) * uLens.x) + uUp3 * ((vN.y - uLens.w) * uLens.y));
  float hush = quiet(), up = clamp(d.z / uSkyLook.x, 0., 1.);
  vec3 col = mix(mix(uFar, uMid, smoothstep(0., .45, up)), uTop, smoothstep(.2, 1., up));
  float a = acos(clamp(dot(d, uSun), -1., 1.)), v = (a - uRings.w) * uRings.x, dv = length(vec2(dFdx(v), dFdy(v))) + 1e-6;
  if (uSkyLook.y > 0.) col = mix(col, uSunLit, exp(-max(a - uRings.w, 0.) * 5.) * .3 * uSkyLook.y);
  if (uRings.y > 0.) {
    float id = floor(v + .5), w = mix(1.15, .3, smoothstep(0., uRings.z * .7, a)) * (1. - smoothstep(uRings.z * .55, uRings.z, a));
    float line = id > .5 ? cover(abs(v - id) / dv, w * uDpr * (1. - hush)) : 0.;
    col = mix(col, uRing, line * uRings.y);
  }
  if (uSkyLook.y > 0.) {
    float da = length(vec2(dFdx(a), dFdy(a))) + 1e-7, disc = clamp((uRings.w - a) / da + .5, 0., 1.);
    // the disc is ruled like the rest: level lines, closer together towards its foot
    float h = (d.z - uSun.z) / uRings.w, r = (h * .5 + .5) * 26., dr = length(vec2(dFdx(r), dFdy(r))) + 1e-6;
    float line = cover(abs(r - floor(r + .5)) / dr, mix(.5, 1.5, clamp(.5 - h * .5, 0., 1.)) * uDpr * smoothstep(1.5, 3.2, 1. / (dr * uDpr)));
    vec3 face = mix(uSunLit, uSunInk, clamp(.55 - h * .6, 0., 1.));
    col = mix(col, mix(face, uSunInk * .82, line * .55), disc * uSkyLook.y);
  }
  float dz = length(vec2(dFdx(d.z), dFdy(d.z))) + 1e-7;
  col = mix(col, uBelow.rgb, clamp(.5 - d.z / dz, 0., 1.) * uBelow.a);
  col += (hash(gl_FragCoord.xy * .37) - .5) / 255.;
  oColor = vec4(col, 1.);
}`;

// ---------------------------------------------------------------- where one sheet ends and the next begins
export const EDGE_FS = `${HEAD}
out vec4 oColor;
uniform sampler2D uShot;         // what has been drawn so far
uniform vec4 uEdge;              // how far down the screen the join is; how far it reaches up, down, and beside words
uniform vec3 uInk, uGoldInk, uGoldLit;
uniform float uTime;
${SCREEN}
/** The next sheet's colour comes in as an engraver would lay a tone: level rules that thicken until they meet. The
    landscapes show in them, because a rule is heavier wherever what it crosses is already close to its own colour. */
void main() {
  float s = 6., y = uView.y - gl_FragCoord.y / uDpr, side = y - uEdge.x, hush = quiet(), id = floor(side / s + .5);
  float reach = mix(side < 0. ? uEdge.y : uEdge.z, uEdge.w, hush), near = clamp(1. - abs(id) * s / reach, 0., 1.);
  vec2 size = vec2(textureSize(uShot, 0));
  vec3 under = texture(uShot, vec2(gl_FragCoord.x, gl_FragCoord.y + (side - id * s) * uDpr) / size).rgb;
  float alike = 1. - clamp(length(under - uInk) * 1.15, 0., 1.);
  float much = near * near * (3. - 2. * near) * mix(.86, 1.5, alike) + near * near * near * .5;
  float line = cover(abs(side - id * s) * uDpr, s * much * 1.12 * uDpr);
  float gilt = cover(abs(side) * uDpr, 2.2 * uDpr) * (1. - hush);
  vec3 gold = mix(uGoldInk, uGoldLit, pow(.5 + .5 * sin(gl_FragCoord.x / uDpr * .006 - uTime * .5), 6.));
  oColor = vec4(mix(uInk, gold, gilt), max(line, gilt));
}`;

// ---------------------------------------------------------------- stars: where each one is, and the path it has turned through
const HEAVENS = `
uniform mat4 uCamera;
uniform float uSidereal, uLatitude, uTrail;
uniform vec2 uView;
uniform float uDpr;
/** Where a star (right ascension, declination) stands over Dubai, "back" radians of turning ago. */
vec3 look(vec2 s, float back) {
  float h = uSidereal - s.x - back, cd = cos(s.y), sd = sin(s.y), cl = cos(uLatitude), sl = sin(uLatitude);
  return vec3(-cd * sin(h), cl * sd - sl * cd * cos(h), sl * sd + cl * cd * cos(h));
}
vec3 tint(float bv) { return mix(mix(vec3(.72, .82, 1.), vec3(1., .98, .93), smoothstep(.1, .38, bv)), vec3(1., .74, .46), smoothstep(.38, .82, bv)); }
`;
export const TRAIL_VS = `${HEAD}
layout(location = 0) in vec4 aStar;   // right ascension, declination, magnitude, colour
${HEAVENS}
uniform float uSegments;
out vec4 vInk;
out float vSide;
void main() {
  float k = float(gl_VertexID / 2) / uSegments, side = float(gl_VertexID % 2) * 2. - 1.;
  vec3 a = look(aStar.xy, k * uTrail), b = look(aStar.xy, k * uTrail - .004);
  vec4 ca = uCamera * vec4(a, 0.), cb = uCamera * vec4(b, 0.);
  float w = mix(1.5, .5, smoothstep(0., 5.6, aStar.z));
  vec2 across = normalize((cb.xy / cb.w - ca.xy / ca.w) * uView + 1e-6); across = vec2(-across.y, across.x);
  gl_Position = ca + vec4(across * side * (w * .5 + 1.) / uView * 2. * ca.w, 0., 0.);
  gl_Position.z = gl_Position.w * .99999;
  if (ca.w <= .02 || cb.w <= .02) gl_Position = vec4(2., 2., 2., 1.);
  float shine = mix(1., .34, smoothstep(0., 5.8, aStar.z));
  vInk = vec4(tint(aStar.w), shine * pow(1. - k, .8) * smoothstep(-.02, .05, a.z));
  vSide = side * (w * .5 + 1.) * uDpr; vInk.a *= min(1., w * uDpr);
}`;
export const TRAIL_FS = `${HEAD}
in vec4 vInk;
in float vSide;
out vec4 oColor;
uniform float uStrength;
${SCREEN}
void main() { oColor = vec4(vInk.rgb, vInk.a * uStrength * (1. - smoothstep(.2 * uDpr, .95 * uDpr, abs(vSide))) * (1. - quiet())); }`;
export const STAR_VS = `${HEAD}
layout(location = 0) in vec4 aStar;
${HEAVENS}
uniform float uTime;
out vec4 vInk;
out float vSize;
void main() {
  vec3 a = look(aStar.xy, 0.);
  gl_Position = uCamera * vec4(a, 0.); gl_Position.z = gl_Position.w * .99999;
  if (gl_Position.w <= .02) gl_Position = vec4(2., 2., 2., 1.);
  float r = mix(4.6, .85, pow(clamp((aStar.z + 1.) / 6.4, 0., 1.), .62));
  vSize = (r * 2. + 2.) * uDpr; gl_PointSize = vSize;
  float twinkle = 1. + .16 * sin(uTime * (1.3 + fract(aStar.x * 91.) * 2.) + aStar.x * 60.);
  vInk = vec4(tint(aStar.w), mix(1., .5, smoothstep(2., 6., aStar.z)) * twinkle * smoothstep(-.02, .05, a.z));
}`;
export const STAR_FS = `${HEAD}
in vec4 vInk;
in float vSize;
out vec4 oColor;
uniform float uStrength;
${SCREEN}
void main() {
  float d = length(gl_PointCoord - .5) * vSize, r = vSize * .5 - uDpr;
  oColor = vec4(mix(vInk.rgb, vec3(1), .35), vInk.a * uStrength * clamp(r - d + .5, 0., 1.) * (1. - quiet()));
}`;
export const FIGURE_VS = `${HEAD}
layout(location = 0) in vec4 aEnds;   // the two stars a line joins
layout(location = 1) in float aOrder;
${HEAVENS}
uniform float uDrawn;
out vec2 vAlong;
out float vSide, vShow;
void main() {
  vec4 a = uCamera * vec4(look(aEnds.xy, 0.), 0.), b = uCamera * vec4(look(aEnds.zw, 0.), 0.);
  float side = float(gl_VertexID % 2) * 2. - 1., end = float(gl_VertexID / 2);
  vec2 A = a.xy / a.w * uView * .5, B = b.xy / b.w * uView * .5, d = B - A; float len = length(d) + 1e-4; d /= len;
  vec2 s = mix(A, B, end) + vec2(-d.y, d.x) * side * 1.6;
  gl_Position = vec4(s / uView * 2., .99998, 1.);
  if (a.w <= .05 || b.w <= .05) gl_Position = vec4(2., 2., 2., 1.);
  vAlong = vec2(end * len, len); vSide = side * 1.6 * uDpr;
  vShow = clamp(uDrawn * 1.6 - aOrder * .6, 0., 1.);
}`;
export const FIGURE_FS = `${HEAD}
in vec2 vAlong;
in float vSide, vShow;
out vec4 oColor;
uniform float uStrength;
uniform vec3 uGoldInk, uGoldLit;
${SCREEN}
void main() {
  float gap = 7., on = smoothstep(gap, gap + 1.5, vAlong.x) * smoothstep(gap, gap + 1.5, vAlong.y - vAlong.x) * step(vAlong.x, vAlong.y * vShow);
  float line = 1. - smoothstep(.25 * uDpr, .9 * uDpr, abs(vSide));
  oColor = vec4(mix(uGoldInk, uGoldLit, .3 + .3 * sin(vAlong.x * .05)), line * on * uStrength * (1. - quiet()));
}`;

// ---------------------------------------------------------------- the wadis
export const WADI_VS = `${HEAD}
layout(location = 0) in vec4 aAt;     // place, and the way the water runs
layout(location = 1) in vec3 aHow;    // side, distance from the mouth, share of the water
uniform sampler2D uRelief;
uniform mat4 uCamera;
uniform vec2 uView;
uniform float uDpr, uRise, uWide;
uniform vec2 uMove;                   // slides the whole line across the land
out vec3 vHow;
out float vEdge;
vec4 place(vec2 p) { p += uMove; return uCamera * vec4(p, textureLod(uRelief, vec2(p.x, -p.y) * .5 + .5, 0.).b * uRise, 1.); }
void main() {
  vec4 a = place(aAt.xy), b = place(aAt.xy + aAt.zw * .004);
  vec2 d = normalize((b.xy / b.w - a.xy / a.w) * uView + 1e-6);
  float w = (.55 + 4.2 * aHow.z) * uWide, r = w * .5 + 1.;
  gl_Position = a + vec4(vec2(-d.y, d.x) * aHow.x * r / uView * 2. * a.w, -.0022 * a.w, 0.);
  vHow = vec3(aHow.x * r * uDpr, aHow.y, w * uDpr); vEdge = atan(d.y, d.x);
}`;
export const WADI_FS = `${HEAD}
in vec3 vHow;
in float vEdge;
out vec4 oColor;
uniform float uStrength, uRun, uTime, uGlint;
uniform vec3 uGoldInk, uGoldLit;
${SCREEN}
void main() {
  float line = cover(abs(vHow.x), vHow.z);
  float run = smoothstep(0., .06, uRun * 1.06 - (1. - vHow.y));      // from the springs down to the sea
  float light = pow(abs(sin(vEdge - uGlint)), 6.) * .8;
  float pulse = pow(.5 + .5 * sin(vHow.y * 46. + uTime * 1.1), 10.) * .55;   // a slow run of light towards the mouth
  oColor = vec4(mix(uGoldInk, uGoldLit, clamp(light + pulse, 0., 1.)), line * run * uStrength * (1. - quiet()));
}`;
