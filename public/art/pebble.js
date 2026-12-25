// The process, as one stone. It arrives rough; it is opened to see what is inside; it is closed again and cut; and it
// ends polished. The page's scroll is the hand that works it, and it can be turned while it is worked.
import { createScene } from './scene.js';
import { rng } from './stone.js';

const BODY = `
uniform highp sampler3D uVolume;
uniform mat3 uSpin;
uniform vec4 uWork;            // how far open, cut, polished; and the size it is drawn at
uniform vec2 uPlace;
uniform vec2 uCutAt;           // how deep the facets are, and the cavity at the heart

vec4 vol(vec3 q){ return textureLod(uVolume, q, 0.); }

// the stone itself, whole, in its own coordinates
float whole(vec3 s, out float skin){
  vec4 n = vol(s * .23 + .5), n2 = vol(s * .61 + .2);
  skin = length(s * vec3(.95, 1.07, 1.)) - 1.05 - (n.r - .5) * .58 - (n2.g - .5) * .16 + abs(n2.r - .5) * .26 - (vol(s * 1.7).g - .5) * .045;
  vec3 a = abs(s);
  float f = max(max(max(a.x, max(a.y, a.z)), max(max(a.x + a.y, a.y + a.z), a.z + a.x) * .70711), (a.x + a.y + a.z) * .57735) - uCutAt.x;
  float d = max(skin * .72, f);
  d = mix(d, length(s) - .93, uWork.z);
  float hollow = length(s) - uCutAt.y * (1. + (n2.r - .5) * 1.6);
  return max(d, -hollow);
}
float map(vec3 q, out vec3 s, out float skin){
  if (uWork.x < .002) { s = uSpin * q; return whole(s, skin); }
  // open like a book: the front half swings away on a hinge at the right
  float a = uWork.x * 3.14159, c = cos(a), n = sin(a);
  vec3 u = q + vec3(1.06 * uWork.x, 0., 0.);
  vec3 h = vec3(1.06, 0., 0.), w = u - h;
  vec3 v = vec3(c * w.x - n * w.z, w.y, n * w.x + c * w.z) + h;
  float k1, k2;
  vec3 s1 = uSpin * u, s2 = uSpin * v;
  float d1 = max(whole(s1, k1), u.z), d2 = max(whole(s2, k2), -v.z);
  if (d1 < d2) { s = s1; skin = k1; return d1; }
  s = s2; skin = k2;
  return d2;
}
vec3 env(vec3 r, vec3 sun){
  float y = r.y * .5 + .5;
  vec3 c = mix(ramp(.03) * .7, ramp(.20 + .62 * smoothstep(.45, 1., y)), smoothstep(.40, .56, y));
  float k = max(dot(r, sun), 0.);
  return c + uCore * (3.4 * pow(k, 260.) + .5 * pow(k, 22.));
}

vec3 ground(vec2 p, vec2 at, float size){
  vec2 q = p + vec2(uTime * .002, 0.);
  vec2 b1 = broad(q * vec2(.18, .26) + uSeed * 1.1).rg - .5, b2 = broad(q * vec2(.5, .8) + b1 + uSeed * .4).rg - .5;
  float L = .17 + b1.x * .44 + b2.y * .12 + .10 * exp(-dot(p - at, p - at) * 2.);
  vec3 c = strata(hush(clamp(L, .02, .55), p), p, p, .8) * .62;
  vec2 v = (p - at + vec2(-.05, .10)) / (size * vec2(1. + uWork.x * .55, 1.));
  return c * (1. - .72 * exp(-dot(v, v) * .85));
}

vec3 scene(vec2 uv, vec2 p){
  float size = uWork.w;
  vec3 c = ground(p, uPlace, size);
  vec2 q2 = (p - uPlace) / size;
  float reach = mix(1.45, 2.6, uWork.x), px = 1. / (size * uRes.y), skin = 0., cover = 0.;
  vec3 ro = vec3(0., 0., 7.), rd = normalize(vec3(q2, 0.) - ro), pos = ro, s = vec3(0.), s0;
  float b = dot(ro, rd), disc = b * b - dot(ro, ro) + reach * reach;
  if (disc > 0.) {
    float t = -b - sqrt(disc), far = -b + sqrt(disc), near = 9., at = t;
    bool hit = false;
    for (int i = 0; i < STEPS; i++) {
      float d = map(ro + rd * t, s, skin);
      if (d < near) { near = d; at = t; }
      if (d < px * .6) { hit = true; break; }
      t += d * .92;
      if (t > far) break;
    }
    cover = hit ? 1. : 1. - smoothstep(0., 1.6 * px, near);
    pos = ro + rd * (hit ? t : at);
    map(pos, s, skin);
  }
  // what it is made of at this point: shells of agate. Before it is cut they close in on a hollow of crystal; the
  // cutter then turns the stone to put the eye of the bands on its face
  vec4 w1 = vol(s * .17 + .1), w2 = vol(s * .46 + .7);
  float r = length(s), eye = length(s - vec3(.42, .30, .72));
  float L = .95 - mix(r * .80, eye * .60, uWork.y) + (w1.r - .5) * .46 + (w1.g - .5) * .18 + (w2.r - .5) * .09;
  float gL = max(length(vec2(dFdx(L), dFdy(L))), .2 * px);
  if (cover <= 0.) return c;

  float k0;
  vec2 e = vec2(1., -1.) * mix(.010, .004, uWork.z);
  vec3 N = normalize(e.xyy * map(pos + e.xyy, s0, k0) + e.yyx * map(pos + e.yyx, s0, k0) + e.yxy * map(pos + e.yxy, s0, k0) + e.xxx * map(pos + e.xxx, s0, k0));
  vec3 inner = min(strata(clamp(L, .03, .99), gL, s.xy + s.z * vec2(.6, -.4), p, .9), vec3(1.1));
  float heart = (1. - smoothstep(.0, .07, r - uCutAt.y * 1.15)) * step(.01, uCutAt.y);
  float rough = (1. - smoothstep(.012, .045, -skin)) * (1. - uWork.z);
  vec4 g1 = vol(s * 1.1), g2 = vol(s * 2.9 + .4);
  vec3 crust = mix(ramp(.10), uRock, .30) * (.16 + .55 * w2.g + .5 * g1.g) * (.75 + .5 * g2.g);
  crust = mix(crust, ramp(.5) * .7, smoothstep(.60, .75, g1.r) * .35);
  vec3 base = mix(inner, crust, rough);

  vec3 key = normalize(vec3((uLight.xy - uPlace) / size * .75, 1.5)), V = -rd;
  float lit = max(dot(N, key), 0.), sky = .5 + .5 * N.y, gloss = (.35 + .30 * uWork.y + .35 * uWork.z) * (1. - rough);
  // crystals: many small faces, each turned its own way
  vec3 G = normalize(N + (vol(s * 2.6).rga - .5) * 2.2 * heart);
  vec3 R = reflect(rd, mix(N, G, heart));
  float edge = 1. - max(dot(N, V), 0.), fres = .05 + .95 * pow(edge, 5.);
  vec3 col = base * (.26 + .34 * sky + .92 * lit);
  col += env(R, key) * mix(fres * 1.3, max(fres, .16), heart) * gloss;
  col += ramp(.95) * heart * (.16 + .7 * pow(max(dot(G, key), 0.), 24.));
  col += uCore * .55 * pow(max(dot(N, normalize(key + V)), 0.), 160.) * gloss * (1. - heart);
  col += uMetal * rough * step(.93, vol(s * .9 + .4).b) * (.25 + 1.2 * lit);
  // light comes through the thin edges once it is polished
  col += base * .8 * edge * edge * (.4 + .6 * sky) * uWork.z;
  return mix(c, col, cover);
}`;

/** A small tiling block of smooth noise, so that the inside of the stone is solid. */
function createVolume(gl, seed, n = 32) {
  const r = rng(seed), out = new Uint8Array(n * n * n * 4);
  const grid = (p) => { const g = Float32Array.from({ length: p * p * p }, () => r()); return (x, y, z) => g[((z % p) * p + (y % p)) * p + (x % p)]; };
  const smooth = (f) => f * f * f * (f * (f * 6 - 15) + 10);
  const read = (g, p, x, y, z) => {
    const X = (x / n) * p, Y = (y / n) * p, Z = (z / n) * p, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z), u = smooth(X - i), v = smooth(Y - j), w = smooth(Z - k);
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(g(i, j, k), g(i + 1, j, k), u), l(g(i, j + 1, k), g(i + 1, j + 1, k), u), v), l(l(g(i, j, k + 1), g(i + 1, j, k + 1), u), l(g(i, j + 1, k + 1), g(i + 1, j + 1, k + 1), u), v), w);
  };
  const A = grid(4), B = grid(8), C = grid(4), D = grid(8);
  for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) {
    out[o] = 255 * (read(A, 4, x, y, z) * 0.7 + read(B, 8, x, y, z) * 0.3);
    out[o + 1] = 255 * (read(C, 4, x, y, z) * 0.45 + read(D, 8, x, y, z) * 0.55);
    out[o + 2] = 255 * r();
    out[o + 3] = 255 * r();
  }
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, n, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.REPEAT);
  return t;
}

export function createPebble(ctx) {
  const { gl, view, visit } = ctx;
  const S = createScene(gl, 'pebble', BODY.replace('STEPS', ctx.tier.light ? '38' : '56'));
  const u = { uVolume: createVolume(gl, visit.seed), uQuiet: [0, 0, 0, 0] };
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let turn = 0.6, speed = 0, tilt = 0.25, at = 0, wide = true;

  return {
    ready: S.ready,
    liquid: 0,
    layout() {
      const a = view.aspect, floor = view.under / view.h;
      wide = view.w > 960 || a > 1.4;                    // beside the words, or between them
      u.uPlace = wide ? [a * (view.h < 560 ? 0.25 : 0.215), 0.46] : [0, 0.53 + floor * 0.5];
      this.size = wide ? Math.min(0.29, a * 0.2) : Math.min(0.2, a * 0.36);
      u.uQuiet = wide ? [-a / 2, 0.05, -a * 0.06, 0.92] : [-a / 2, 0.72 + floor, a / 2, 0.92];
    },
    step(dt, zone) {
      const go = Math.min(1, Math.max(0, -zone.top / Math.max(1, zone.height - view.h))) * 4;   // which stage, 0 to 4
      at += (go - at) * (ctx.still ? 1 : 1 - Math.exp(-dt * 7));
      const open = smooth(0.72, 1.32, at) * (1 - smooth(1.78, 2.22, at)), cut = smooth(1.85, 2.5, at), polish = smooth(2.9, 3.45, at);
      for (const h of ctx.hands.all.values()) {
        if (h.cy < zone.top || h.cy > zone.bottom) continue;
        speed += (h.x - h.px) * (h.down ? 9 : 2.6);
        tilt += (h.y - h.py) * (h.down && !h.touch ? 1.6 : 0.4);
      }
      speed *= Math.exp(-dt * 2.2);
      const idle = ctx.still ? 0 : 0.22 * (1 - open);
      turn += (speed + idle) * dt;
      tilt += ((0.25 - tilt) * 0.8) * dt;
      // while it is open it holds still to be looked into, rocking a little under the hand
      const face = turn, rock = tilt;
      const cy = Math.cos(face), sy = Math.sin(face), cx = Math.cos(rock), sx = Math.sin(rock);
      u.uSpin = new Float32Array([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
      const size = this.size * (1 + 0.04 * polish) * (1 - (wide ? 0.30 : 0.47) * open);
      u.uWork = [open, cut, polish, size];
      u.uCutAt = [1.5 - 0.66 * cut, 0.24 * (1 - smooth(2.0, 2.5, at)) * smooth(0.5, 0.9, at)];
    },
    draw(common) { S.draw(common, u); },
  };
}
