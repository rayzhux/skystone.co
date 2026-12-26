// What the stone looks like. A slab asks two things of this file: how deep a point lies in the stone (`field`), and
// what the light makes of it there (`stone`). Depth runs from 0, the dark outside, to 1, the light heart.
export const AGATE = `
uniform sampler2D uNoise, uSwell, uRamp;
uniform highp sampler2D uCore;
uniform vec2 uJoints[8];              // depths at which a joint is filled with metal, and how wide it is
uniform vec3 uRock, uMetal, uHeart, uMid, uRim;
uniform float uSeed, uTime, uPx;      // uPx: device pixels per CSS pixel
uniform vec2 uLean;                   // where the visitor stands, -1 to 1 from the middle of the screen
uniform vec4 uHand;                   // a light held behind the stone: x, y in CSS px on the canvas, reach, strength

vec3 ramp(float t){ return textureLod(uRamp, vec2(clamp(t, 0., 1.) * .9922 + .0039, .5), 0.).rgb; }
float sq(float x){ return x * x; }

vec4 swell(vec2 uv){ return textureLod(uSwell, uv, 0.); }
vec4 grain(vec2 uv, float lod){ return textureLod(uNoise, uv, lod); }

// ---------------------------------------------------------------- figures: how deep a point lies
// The wall. Layers that ran level, like dunes, until they met the light and had to rise over it. P is in wall units:
// one unit is the height of the wall. Below the light the layers close up and lie flat, so it is a horizon and not an eye.
float wall(vec2 P, vec2 eye){
  vec4 s = swell(P * vec2(.17, .24) + uSeed + uTime * .0008);
  vec4 r = swell(P * vec2(.46, .80) + s.xy * .8 + uSeed * 1.7 - uTime * .0012);
  vec2 d = P - eye;
  float calm = 1. - .80 * exp(-dot(d, d) * 14.);
  d += (s.zw * vec2(.62, .46) + r.xy * vec2(.20, .15)) * calm;
  d.y = d.y < 0. ? d.y * 2.7 : d.y;
  float e = sqrt(d.y * d.y + .0009);
  float side = exp(-sqrt(d.x * d.x + .02) * .95);
  float low = exp(-e * 2.3) * (.34 + .66 * side);
  return .03 + .58 * low + .42 * exp(-length(d * vec2(.62, 1.)) * 3.0);
}

// The long horizon: the same layers drawn out level, with the light travelling along them.
float band(vec2 P, vec2 eye){
  vec4 s = swell(P * vec2(.050, .20) + uSeed * .6 + uTime * .0006);
  vec4 r = swell(P * vec2(.16, .62) + s.xy * .5 + uSeed - uTime * .0009);
  vec2 d = P - eye + s.zw * vec2(.5, .34) + r.xy * vec2(.10, .10);
  float up = d.y < 0. ? -d.y * 1.5 : d.y;
  float side = exp(-abs(d.x) * .42);
  return .05 + .50 * exp(-up * 1.9) * (.45 + .55 * side) + .42 * exp(-length(vec2(d.x * .42, up)) * 2.6);
}

// The wall that words stand on: dark and quiet behind them, with all the light below. low: how high the light may come.
float lobby(vec2 P, vec2 eye, float low){
  float L = wall(vec2(P.x, P.y * .43 / low + .02), eye);
  return L * mix(1., .42, smoothstep(low - .09, low + .22, P.y));
}

// One figure for each discipline. f is in slab units: x from the middle, y up from the foot, one unit is its height.
// Investment Advisory: growth. Every ring is a little wider than the last.
float growth(vec2 f){
  vec4 s = swell(f * .42 + uSeed + 1.3 + uTime * .0011);
  vec2 d = (f - vec2(-.05, .33) + s.xy * .20) * vec2(1., 1.08);
  return .985 - .425 * log(1. + length(d) * 7.4);
}
// Management Consulting: order. A tangle above is drawn into straight threads below.
float order(vec2 f){
  float a = smoothstep(.24, 1.0, f.y);
  vec4 s = swell(f * vec2(.60, .46) + uSeed * 1.3 + 5.2 + uTime * .0013), r = swell(f * 1.3 + s.xy * 1.2 + 2.7);
  float x = f.x + (s.x * 1.35 + r.x * .62) * a, wide = vRect.z / vRect.w;
  float u = x / clamp(wide, .3, 1.05);                           // -.5 to .5 across the slab
  return .44 + u * .50 + .13 * sin(u * 13. + 1.2) + .035 * sin(u * 31.) + r.z * .10 * a;
}
// Programme Management: several centres, each with rings of its own, held by the same outer layers.
float together(vec2 f){
  vec4 s = swell(f * .5 + uSeed * .7 + 8.1 + uTime * .0010);
  vec2 q = f + s.xy * .13;
  float k = 21., e = exp(-k * length(q - vec2(-.16, .73))) + exp(-k * length(q - vec2(.17, .77))) + exp(-k * length(q - vec2(.05, .47)))
          + exp(-k * length(q - vec2(-.21, .29))) + exp(-k * length(q - vec2(.20, .19)));
  float d = max(-log(e) / k, 0.);
  return .985 - 2.35 * pow(d, .78);
}
// Implementation & Oversight: fit. Layers with corners, each cut to the last one exactly.
float fitted(vec2 f){
  vec4 s = swell(f * .35 + uSeed * 1.9 + 3.3 + uTime * .0008);
  vec2 d = f - vec2(.03, .46) + s.xy * .045;
  float k = 46.;
  float r = exp(k * (dot(d, vec2(.96, .28)) - .02)) + exp(k * dot(d, vec2(.42, .907))) + exp(k * (dot(d, vec2(-.71, .704)) + .03))
          + exp(k * (dot(d, vec2(-.99, -.14)) - .01)) + exp(k * (dot(d, vec2(-.38, -.925)) - .03)) + exp(k * dot(d, vec2(.60, -.80)));
  return .985 - 1.52 * pow(max(log(r) / k, 0.) + .002, .86);
}
// Strategic Insights: clarity. What was tossed about settles into level lines, and the light comes through between them.
float clear(vec2 f){
  float h = f.y - .50, away = smoothstep(.05, .46, abs(h));
  vec4 s = swell(f * vec2(.62, .50) + uSeed * .4 + 6.6 + uTime * .0010), r = swell(f * vec2(1.5, 1.2) + s.xy * 1.4 + 1.9);
  h += (s.y * .52 + r.y * .20) * away * away;
  return .985 - 1.42 * pow(abs(h) + .0015, .80) * (h < 0. ? 1.12 : 1.) - .20 * sq(f.x - .10);
}

float figure(float k, vec2 P, vec2 f){
  if (k < .5) return wall(P, vLight.xy);
  if (k < 1.5) return growth(f);
  if (k < 2.5) return order(f);
  if (k < 3.5) return together(f);
  if (k < 4.5) return fitted(f);
  if (k < 5.5) return clear(f);
  if (k < 6.5) return band(P, vLight.xy);
  return lobby(P, vLight.xy, vLight.w);
}
// how deep this point of the slab lies: in the figure it has now, or on the way from one to another
float depth(vec2 P, vec2 at){
  float wide = vRect.z / vRect.w;
  vec2 f = vec2((at.x - vRect.z * .5) / vRect.w * mix(1., .60, smoothstep(.8, 1.75, wide)), 1. - at.y / vRect.w);   // drawn out in a wide slab
  float t = vForm.z;
  if (t <= 0.) return figure(vForm.x, P, f);
  if (t >= 1.) return figure(vForm.y, P, f);
  float a = figure(vForm.x, P, f), b = figure(vForm.y, P, f);
  return mix(a, b, t) + 1.5 * t * (1. - t) * abs(a - b);          // half way, keep the light of both
}

// ---------------------------------------------------------------- the stone itself
uniform float uLamp;                  // how much of the light comes from behind the stone rather than from the sky

// how much of a pixel a line covers, x px from its middle and w px to each side: thin ones stay even, and do not turn into dots
float line(float x, float w){ return clamp(w + .5 - x, 0., min(1., 2. * w)); }

// metal, polished: dark until it catches the light, then very bright
vec3 gold(vec2 P, float x, vec2 d){
  float n = grain(P * 1.9, 0.).r, n2 = grain(P * 6.1, 0.).g;
  float tilt = x * .9 + (n - .5) * 2.4 + (n2 - .5) * .9 + uLean.x * .8 + d.x * .5;
  float s = exp(-sq(tilt) * 5.) + .5 * exp(-sq(tilt - .9) * 16.);
  return uMetal * (.34 + .30 * n2) + (uMetal * .7 + .3) * s * 1.05;
}

// L: depth. g: how it changes per device pixel. P: place in the wall. d: from the light. close: 0 leaves the metal out.
vec3 stone(float L, vec2 g, vec2 P, vec2 d, float close){
  vec2 m = P * .62;                                               // texture space: one tile is about a wall and a half
  float lod = max(0., log2(256. * .62 * vWall.z / uPx));
  vec4 n = grain(m * 1.6, lod + .7), n2 = grain(m * 5.3 + 3.1, lod + 2.4), sw = swell(P * vec2(.5, .8) + 7. + uSeed);

  // it was cracked once, long ago, and healed: the layers no longer quite meet across the crack
  vec4 k = swell(P * vec2(.31, .16) + uSeed * 3.1 + 4.);
  float crack = P.x * .8 + P.y * .55 + k.x * 1.5 + k.y * .5 + uSeed, cell = floor(crack / .83), fr = (crack / .83 - cell - .5);
  float l = L + (fract(sin(cell * 12.9898) * 43758.5) - .5) * .014;
  l = clamp(l + (n.r - .5) * .012 + (n2.g - .5) * .005, .002, .998);
  float v = sw.x * 1.4 + sw.y * .8 + uSeed;

  // clear stone lets you see down to the next layer, which slides as you move; cloudy stone does not
  vec2 par = (uLean + vec2(.25, -.6)) * uPx;
  vec4 top = textureGrad(uCore, vec2(l, v), vec2(g.x, 0.), vec2(g.y, 0.));
  float deep = clamp(l + dot(g, par * vec2(1., -1.)) * 9. + (n.g - .5) * .03, .002, .998);
  vec3 low = textureGrad(uCore, vec2(deep, v + .11), vec2(g.x, 0.) * 7. + .004, vec2(g.y, 0.) * 7.).rgb;
  vec3 c = mix(top.rgb, low, .46 * (1. - clamp(top.a, 0., 1.)));

  // fibres: the crystals grew across the layers, so they run out from the light
  float s = mix(atan(d.y, d.x * .7) * .55, d.x, smoothstep(.25, .8, abs(d.x)));
  float fib = textureGrad(uNoise, vec2(s * 5.5, l * .9 + sw.z), vec2(.0), vec2(.0)).r * .6 + grain(vec2(s * 13., l * 1.6), 1.).g * .4;
  float cloud = n.g * .6 + n2.r * .4;
  c *= 1. + (fib - .5) * .34 * smoothstep(.0, .2, l) + (cloud - .5) * .26;

  // light through stone: where there is less of it, colours close up and deepen
  float near = exp(-dot(d * vec2(.8, 1.), d * vec2(.8, 1.)) * 2.2);
  vec2 h = vRect.xy + vL - uHand.xy;
  float hand = uHand.w * exp(-dot(h, h) / (uHand.z * uHand.z));
  float I = .78 + .24 * near + vForm.w + hand;
  c = pow(max(c, 0.), vec3(1.42 - .36 * min(I, 1.3))) * I;
  c += uMid * .10 * exp(-length(d) * 6.5) + uHeart * .06 * exp(-length(d) * 11.);

  if (close < .5) return c;

  // metal in the joints between some layers. Behind words it keeps its voice down.
  float gl = max(length(vec2(dFdx(l), dFdy(l))), 1e-6);
  float quiet = vForm.x > 6.5 ? 1. - .76 * smoothstep(vLight.w - .10, vLight.w + .03, P.y) : 1.;
  for (int i = 0; i < 8; i++) {
    float w = uJoints[i].y * uPx * .5 * smoothstep(.36, .52, sw.w + .5 + .25 * sin(float(i) * 2.3)), x = (l - uJoints[i].x) / gl;
    if (abs(x) > w + 1.5 || w <= .05) continue;
    c = mix(c, gold(P, x / max(w, .5) * smoothstep(.4, 1.2, w), d), line(abs(x), w) * quiet);
  }
  // the long horizon has one joint more, and it fills with gold as far as the light has come
  if (vForm.x > 5.5 && vForm.x < 6.5) {
    float to = vLight.w - P.x, w = uPx * (.45 + 1.0 * smoothstep(0., .10, to)), x = (l - .285) / gl;
    float a = (1. - smoothstep(w - .5, w + .6, abs(x)));
    vec3 seam = mix(c * .55, gold(P * vec2(.7, 1.), x / w, d) * 1.25 + uHeart * .8 * exp(-sq(to / .10)), smoothstep(-.012, .012, to));
    c = mix(c, seam, a);
    c += uMid * .30 * exp(-sq(to / .07)) * exp(-abs(x) / (7. * uPx));
  }
  // and in the crack
  float cg = max(length(vec2(dFdx(crack), dFdy(crack))), 1e-6), cx = (.5 - abs(fr)) * .83 / cg;
  float cw = uPx * (.35 + 1.5 * smoothstep(.40, .70, n.r)) * smoothstep(-.12, .04, k.z);
  c *= 1. - .35 * exp(-cx / (3. * uPx)) * smoothstep(-.2, .0, k.z);
  if (cx < cw + .6) c = mix(c, gold(P * 1.3, cx / max(cw, .5) * smoothstep(.4, 1.2, cw), d), line(cx, cw) * quiet);
  return c;
}
`;
