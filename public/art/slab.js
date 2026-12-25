// The slab: the sky over Dubai as inlaid stone. Its bands follow the light in the sky, brightest at the horizon
// and around the sun; below the horizon the sky comes back darker, as a reflection; and the name is set into it.
import { createScene } from './scene.js';
import { createWord, place } from './word.js';
import { MOVED } from './fluid.js';

const BODY = `
uniform float uHorizon, uGlow, uBar;   // uGlow: how quickly the light falls away, tighter on a narrow screen; uBar: the foot of the bar
uniform vec4 uSun, uMoon;       // x, y, radius, how much of the light is theirs
${MOVED}

// how much light the sky holds at a point: this is the field the bands are cut from
float light(vec2 q){
  float e = max((q.y - uHorizon) / (1. - uHorizon), 0.);
  vec2 a = q - uSun.xy, b = q - uMoon.xy;
  float side = uSun.w * exp(-sqrt(a.x * a.x + .004) * 1.15 * uGlow) + uMoon.w * exp(-sqrt(b.x * b.x + .004) * 1.15 * uGlow);
  float low = exp(-e * 2.7) * (.46 + .54 * side);
  return .05 + .60 * low + .60 * uSun.w * exp(-length(a) * 3.1 * uGlow) + .34 * uMoon.w * exp(-length(b) * 3.1 * uGlow);
}

// the sun, or the moon: rings of its own, set in metal
void body(inout vec3 c, vec4 s, vec2 q, vec2 wob, vec2 m, vec2 p, float warm){
  if (s.w < .01) return;
  float d = length(q - s.xy + wob), r = s.z, e = d / r, aa = 1.2 / uRes.y;
  c += mix(ramp(.86), uMid, warm) * exp(-max(d - r, 0.) * 11.) * (.05 + .13 * warm) * step(r, d) * s.w;
  if (d > r + aa) return;
  vec3 k = uCore * 1.12;
  k = mix(k, uMid, smoothstep(.36, .372, e));
  k = mix(k, uRim, smoothstep(.56, .572, e));
  k = mix(k, mix(uMid, uCore, .55), smoothstep(.70, .712, e));
  k *= .94 + .12 * nz(m, 2.1, 0.).r;
  float ring = max(max(1. - smoothstep(.012, .022, abs(e - .366)), 1. - smoothstep(.008, .018, abs(e - .706))), smoothstep(.925, .937, e));
  c = mix(mix(k, metal(p, .25), ring), c, smoothstep(r - aa, r + aa, d));
}

// light on water: strokes of metal, longer and looser as they come closer
float path(vec4 s, vec2 m, float k, float yy, float aa){
  float row = floor(yy), fr = fract(yy) - .5;
  float h = textureLod(uNoise, vec2(row * .137 + .03, uSeed), 0.).a;
  float shift = (textureLod(uNoise, vec2(row * .11 + uTime * .013, row * .31), 0.).r - .5) * (.10 + .55 * k);
  float dx = abs(m.x - s.x - shift) / ((.035 + .20 * k) * (.35 + .9 * h) * (1. - .55 * k));
  float t = .34 * max(1. - dx * dx, 0.) * (1. - .45 * k);
  return smoothstep(-aa, aa, t - abs(fr)) * step(dx, 1.) * s.w;
}

vec3 scene(vec2 uv, vec2 p){
  vec4 D = moved(uv);
  vec2 m = p + D.xy;
  float under = uHorizon - m.y, k = clamp(under / uHorizon, 0., 1.5);
  bool water = under > 0.;
  vec2 q = m;
  if (water) {
    float rip = textureLod(uNoise, vec2(m.x * .28 + 4., under * (5. - 3. * k) + uTime * .006), 0.).r - .5;
    q = vec2(m.x + rip * (.03 + .16 * k), uHorizon + under * 1.25 + rip * .05 * smoothstep(0., .12, k));
  }
  // the strata are never level
  vec2 a = broad(q * vec2(.23, .34) + uSeed + uTime * .0011).rg - .5;
  vec2 b = broad(q * vec2(.62, 1.05) + a * .8 + uSeed * 1.7 - uTime * .0016).rg - .5;
  vec2 w = a * vec2(.30, .26) + b * vec2(.10, .085);
  float calm = 1. - .75 * (uSun.w * exp(-length(q - uSun.xy) * 6.) + uMoon.w * exp(-length(q - uMoon.xy) * 6.));
  float L = hush(light(q + w * calm), p);
  L = mix(L, .25 * (1. - exp(-L / .25)), smoothstep(uBar - .15, uBar, p.y));       // and behind the bar
  L += (nz(q, vec2(2.4, 4.6), b).g - .5) * .011;
  vec3 c = strata(L, m + w * .5, p, 1.);
  body(c, uMoon, q, w * .10, m, p, 0.);
  body(c, uSun, q, w * .10, m, p, 1.);
  if (water) {
    c *= mix(.80, .26, smoothstep(0., .55, k));
    c = mix(c, ramp(.02) * .8, .55 * smoothstep(.05, .75, k));
    float yy = pow(k, .62) * 26., aa = .62 * 26. * pow(max(k, .004), -.38) / (uHorizon * uRes.y) + 1e-4;
    float t = path(uSun, m, k, yy, aa) + .6 * path(uMoon, m, k, yy, aa);
    c = mix(c, metal(p, .3 * exp(-k * 5.)), clamp(t, 0., 1.) * (1. - smoothstep(.25, .95, k)) * .9);
  }
  float hz = abs(m.y - uHorizon) * uRes.y;
  float by = uSun.w * exp(-abs(m.x - uSun.x) * 1.4) + uMoon.w * exp(-abs(m.x - uMoon.x) * 1.4);
  c = mix(c, metal(p, .5 * by), 1. - smoothstep(.6 * uPx, .6 * uPx + 1., hz));
  inlay(c, p + D.zw + (broad(p * vec2(.5, .8) + uTime * .011).rg - .5) * .008, p, uWordOn);   // it breathes, by a pixel or two
  // polish: a broad soft highlight under the light the visitor carries
  vec2 g = p + (nz(m, .8, 0.).rg - .5) * .1 - uLight.xy;
  c += (c * .5 + .012) * exp(-dot(g, g) / .10) * uLight.z * (1. - .85 * smoothstep(.25, .85, dot(c, vec3(.2126, .7152, .0722))));
  return c;
}`;

export function createSlab(ctx, zone) {
  const { gl, view } = ctx;
  const S = createScene(gl, 'slab', BODY);
  const named = !('plain' in zone.el.dataset);     // the smaller pages have the sky without the name
  let word = null, key = '';
  const u = { uWordOn: 0, uHorizon: 0.4 };
  let ghost = 0;

  return {
    ready: S.ready,
    liquid: 1,
    // the lettering is redrawn only when the shape of the screen asks for one line or two
    layout(zone) {
      const tall = view.aspect < 0.82;
      const k = tall ? 'tall' : 'wide';
      if (k !== key) {
        word?.dispose();
        word = createWord(gl, tall ? ['Sky', 'stone'] : ['Skystone'], { font: ctx.display, tracking: -0.012, leading: 0.8, size: tall ? 260 : 300 });
        key = k;
      }
      const a = view.aspect, floor = view.under / view.h;                       // what a phone's toolbar hides
      const margin = Math.max(20, Math.min(72, view.w * 0.042)) / view.h;
      u.uHorizon = tall ? 0.47 : 0.41;
      const foot = (tall ? 86 : 78) / view.h + floor;                           // room for the line of text beneath
      let width = a - margin * 2;
      Object.assign(u, place(word, -a / 2 + margin, foot, width));
      const room = u.uHorizon + (tall ? 0.02 : 0.085) - foot;
      if (u.inkH > room) { width *= room / u.inkH; Object.assign(u, place(word, -a / 2 + margin, foot, width)); }
      u.uWordFat = 1.1;
      u.uWordOn = named ? 1 : 0;
      const q = zone.quiet, ground = 1 - zone.height / view.h;                  // the foot of the sheet, in slab units
      u.uQuiet = q ? [q.x0, q.y0 + ground, q.x1, q.y1 + ground] : [0, 0, 0, 0];
      u.uGlow = tall ? 1.75 : 1;
      u.uBar = 1 - (view.w < 620 ? 54 : 60) / view.h;
      ctx.sky.stage = { horizon: u.uHorizon, aspect: a, tall, head: q ? [q.x1, q.y0 + ground] : null, name: named ? u.uWordBox[1] + u.uWordBox[3] : 0 };
    },
    step(dt) {
      // with nobody touching it, a slow hand passes through the stone now and then: the sky first, then the name
      if (ctx.idle > 3.5 && ctx.open > 4 && !ctx.still) {
        ghost += dt;
        const t = ghost % 13;
        if (t < 3.4) {
          const n = Math.floor(ghost / 13), a = view.aspect, y0 = n % 2 ? u.uWordBox[1] + u.uWordBox[3] * 0.52 : 0.62;
          const at = (s) => [(-0.42 + 0.84 * (n % 3 === 1 ? 1 - s : s)) * a, y0 + Math.sin(s * 5 + n) * 0.07];
          const e = (x) => { const v = x / 3.4; return v * v * (3 - 2 * v); };
          const A = at(e(t)), B = at(e(Math.min(3.4, t + dt)));
          ctx.fluid.stir(A[0], A[1], B[0], B[1], dt, 0.05);
        }
      } else ghost = 0;
    },
    draw(common) {
      S.draw(common, u, ctx.fluid.uniforms(), { uSun: ctx.sky.sun4, uMoon: ctx.sky.moon4 });
    },
  };
}
