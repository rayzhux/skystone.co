// Hold (Investment Advisory). Press and an agate grows under the hand, slowly and then quickly, because every ring is
// a fixed share thicker than the last. Each one pushes aside whatever was laid before it, exactly as a drop of ink
// does on marbling water, and the word can be read wherever the agate has reached.
import { createScene } from './scene.js';
import { createWord, seat } from './word.js';
import { MOVED } from './fluid.js';

const MAX = 12;
const GROW = 0.80, SEEDLING = 0.026; // radius = SEEDLING * (e^(GROW * seconds) - 1)

const BODY = `
uniform float uBase, uSweep;
uniform vec4 uDrops[${MAX}];     // newest first: x, y, radius, seed
uniform int uCount;
${MOVED}
const float R0 = .009, G = 1.24, LG = .21511;

vec3 agate(vec2 v, float d, float g, vec4 s, vec2 p){
  vec2 q = v * .9 + s.w * vec2(5.1, 3.3);
  vec4 n = broad(q), n2 = nz(v, 1.9, s.w);
  float w = d * (1. + (n.r - .5) * .55 * smoothstep(0., .06, d) + (n2.g - .5) * .05);
  float k = log(1. + w / R0) / LG, i = floor(k), f = k - i;
  float a0 = R0 * pow(G, i), lo = (w - (a0 - R0)) / g, hi = (a0 * G - R0 - w) / g, wide = lo + hi;
  float h = fract(sin(i * 12.99 + s.w * 78.2) * 43758.5), h2 = fract(h * 91.7);
  // clear and coloured layers by turns, brighter to the outside
  float t = mod(i, 2.) < .5 ? .16 + .36 * h : .52 + .46 * h;
  vec3 c = h2 > .87 ? uRock * (.8 + .4 * n2.r) : ramp(t);
  float lines = sin(f * 6.2831 * (3. + floor(h2 * 5.)) + n2.r * 2.);
  c *= 1. + .10 * lines * smoothstep(14., 40., wide);
  c = mix(c, ramp(t + .2), .35 * smoothstep(.45, .8, n2.g) * step(.4, h2));
  c *= 1. - .42 * exp(-lo / max(wide * .22, 1.)) * step(1., i);
  c += ramp(t + .25) * .16 * exp(-hi / (1.4 * uPx)) * smoothstep(4., 12., wide);
  float line = 1. - smoothstep(.55 * uPx, .55 * uPx + 1., min(lo, hi));
  c = mix(c, metal(p, .1), line * step(.55, h) * smoothstep(5., 14., wide));
  return c;
}

vec3 scene(vec2 uv, vec2 p){
  vec4 D = moved(uv);
  vec2 l = p - vec2(0., uBase), px = vec2(1. / uRes.y, 0.);
  // run the marbling backwards: from the last drop to the first, ask where this point was before each one fell
  vec2 a = l + D.xy * .6, ax = a + px, ay = a + px.yx;
  vec4 hit = vec4(0.);
  float shade = 1.;
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= uCount) break;
    vec4 s = uDrops[i];
    vec2 v = a - s.xy;
    float q = dot(v, v), r2 = s.z * s.z;
    if (q < r2) { hit = s; break; }
    shade *= 1. - .55 * exp(-(sqrt(q) - s.z) / (.05 * min(1., s.z * 9.) + 1e-3));
    vec2 vx = ax - s.xy, vy = ay - s.xy;
    a = s.xy + v * sqrt(1. - r2 / q);
    ax = s.xy + vx * sqrt(max(1. - r2 / dot(vx, vx), 0.));
    ay = s.xy + vy * sqrt(max(1. - r2 / dot(vy, vy), 0.));
  }
  // the ground: deep stone, so that what grows in it is the bright thing
  vec2 b1 = broad(a * vec2(.20, .30) + uSeed + uTime * .0012).rg - .5, b2 = broad(a * vec2(.6, .9) + b1 + uSeed * 1.3).rg - .5;
  float L = .22 + b1.x * .52 + b2.y * .16 + (a.y - .5) * .10;
  float gL = length(vec2(dFdx(L), dFdy(L)));
  vec3 c;
  vec2 v = a - hit.xy;
  float d = length(v), e = hit.z > 0. ? d / hit.z : 2.;
  float gd = max(length(vec2(length(ax - hit.xy) - d, length(ay - hit.xy) - d)), 1e-5);
  bool inside = hit.z > 0.;
  if (inside) c = agate(v, d, gd, hit, p); else c = strata(max(L, .02), gL, a, p, 1.) * shade * .82;

  // the word waits as a hairline in the ground, and is solid pearl inside the agate
  float sd = letters(l);
  vec3 lined = mix(c, metal(p, .1), (1. - smoothstep(.55 * uPx, .55 * uPx + 1., abs(sd))) * .62);
  vec3 set = c;
  inlay(set, l, p, 1.);
  c = inside ? set : lined;
  if (inside) {
    // cut and polished to a dome, in a metal setting
    vec2 z = v / hit.z;
    vec3 N = normalize(vec3(z * .95, sqrt(max(1. - .9 * e * e, 0.)))), T = normalize(vec3(uLight.xy - p, .42));
    float s = max(dot(N, normalize(T + vec3(0., 0., 1.))), 0.);
    c *= mix(1., .50, smoothstep(.55, 1., e) * (.5 - .5 * dot(z, T.xy)));
    c += c * .55 * pow(e, 3.) * max(-dot(z, normalize(T.xy + 1e-4)), 0.) + (.50 * pow(s, 90.) + .10 * pow(s, 12.)) * uLight.z * (1. - .8 * smoothstep(.3, .9, dot(c, vec3(.2126, .7152, .0722))));
    float edge = (hit.z - d) / gd;
    c = mix(metal(p, .35), c, smoothstep(1.7 * uPx, 1.7 * uPx + 1.2, edge));
  }
  c += (inside ? .55 : .12) * uCore * exp(-sq((l.x + l.y * .35 - uSweep) / .09)) * smoothstep(-2., 2., sd);
  return c;
}`;

export function createHold(ctx) {
  const { gl, view, visit } = ctx;
  const S = createScene(gl, 'hold', BODY);
  const word = createWord(gl, ['Hold'], { font: ctx.display, tracking: -0.01, size: 300 });
  const u = { uCount: 0, uDrops: new Float32Array(MAX * 4), uSweep: -9 };
  const most = ctx.tier.light ? 8 : MAX;
  let drops = [], n = 0, ghost = null, quiet = 0, sweep = -1, done = false;

  const plant = (x, y, hand) => { const s = { x, y, tx: x, ty: y, t: 0.12, r: 0, v: 0, age: 0, seed: ((visit.seed % 89) / 89 + n++ * 0.6180339) % 1, hand }; drops.unshift(s); return s; };
  const radius = (t) => SEEDLING * (Math.exp(GROW * t) - 1);
  const spot = (k) => { const q = word.points[Math.floor(k * word.points.length) % word.points.length], b = u.uWordBox; return [b[0] + q[0] * b[2], b[1] + q[1] * b[3]]; };
  const release = (s) => {
    if (!s?.hand) return;
    if (!s.hand.ghost) ctx.sound?.chime(9 - Math.round(s.r * 9), s.x / view.aspect, 0.8);
    s.hand = null;
    s.v = 0.1 * s.r;
  };

  return {
    ready: S.ready,
    liquid: 0.5,
    layout(zone) { Object.assign(u, seat(word, zone, view, 0.94)); },
    hand(kind, h, zone) {
      quiet = 0;
      if (kind === 'down') { release(ghost); ghost = null; h.drop = plant(h.x, h.y - zone.base, h); } else release(h.drop);
    },
    show() { quiet = 0; release(ghost); const b = u.uWordBox; ghost = plant(b[0] + b[2] * 0.5, b[1] + b[3] * 0.5, { ghost: true, until: 5.4 }); },
    step(dt, zone) {
      u.uBase = zone.base;
      quiet += dt;
      // left alone, the stone goes on growing agates of its own
      if (!ctx.still && !ghost && quiet > 1.6 && Math.abs(zone.top) < view.h * 0.55) { const [x, y] = spot((n * 0.381966 + 0.31) % 1); ghost = plant(x, y, { ghost: true, until: 2.5 + (n % 3) * 0.35 }); }
      if (ghost && (!ghost.hand || ghost.t > ghost.hand.until)) { release(ghost); ghost = null; quiet = done ? -2.5 : 0.7; }
      drops.forEach((s, i) => {
        s.age = s.hand ? 0 : s.age + dt;
        if (s.hand) {
          s.t += dt;
          if (!s.hand.ghost) { s.tx = s.hand.x; s.ty = s.hand.y - zone.base; }
          const k = 1 - Math.exp(-dt * 7);
          s.x += (s.tx - s.x) * k; s.y += (s.ty - s.y) * k;
        }
        const full = Math.min(1.9, radius(s.t));
        // it settles with a little give when the hand lets go, keeps for a while, then closes up
        s.v += ((full - s.r) * 160 - s.v * 15) * dt;
        s.r = s.hand ? full : Math.max(0, s.r + s.v * dt);
        const old = i >= most - 2 ? 3 : s.age > 13 ? 0.42 : 0;
        if (old && !ctx.still) s.t = Math.max(0, s.t - dt * old * (0.6 + s.t));
      });
      const held = drops.find((s) => s.hand && !s.hand.ghost);
      if (held) ctx.growing = held.r;
      drops = drops.filter((s) => s.hand || s.r > 0.002 || s.t > 0.05).slice(0, MAX);
      u.uCount = drops.length;
      drops.forEach((s, i) => u.uDrops.set([s.x, s.y, s.r, s.seed], i * 4));

      const b = u.uWordBox;
      const seen = word.points.reduce((k, q) => { const x = b[0] + q[0] * b[2], y = b[1] + q[1] * b[3]; return k + (drops.some((s) => (x - s.x) ** 2 + (y - s.y) ** 2 < s.r * s.r) ? 1 : 0); }, 0) / word.points.length;
      ctx.progress('hold', seen / 0.93);
      if (seen > 0.93 && !done) { done = true; sweep = 0; ctx.found('hold'); }
      if (seen < 0.4) done = false;
      if (sweep >= 0) { sweep += dt; if (sweep > 1.8) sweep = -1; }
      u.uSweep = sweep < 0 ? -9 : b[0] - 0.1 + (b[2] + 0.5) * (sweep / 1.5);
    },
    draw(common) { S.draw(common, u, ctx.fluid.uniforms()); },
  };
}
