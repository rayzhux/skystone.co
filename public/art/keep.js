// The stone a visitor leaves with. Its bands are cut from their seed, its colours are the hour they left the sun at,
// its swirl is how far they stirred, and the five small stones beneath it are the words they brought out.
import { createScene } from './scene.js';
import { createStone, rng } from './stone.js';
import { MOVED } from './fluid.js';
import { sunAt, paletteAt } from './sky.js';
import { dateOf } from './visit.js';

const GROUND = `
uniform float uScroll;
vec3 scene(vec2 uv, vec2 p){
  vec2 q = p + vec2(uTime * .0016, -uScroll);
  vec2 a = broad(q * vec2(.18, .26) + uSeed * 1.8).rg - .5, b = broad(q * vec2(.5, .8) + a + uSeed * .5).rg - .5;
  float L = .115 + a.x * .30 + b.y * .09;
  vec3 c = mix(strata(clamp(L, .015, .24), q, p, .9) * .8, ramp(.05), .56);   // calm enough to read on
  vec2 g = p - uLight.xy;
  return c + c * exp(-dot(g, g) / .10) * uLight.z * .6;
}`;

const STONE = `
uniform vec4 uAt;               // where it lies: x, y, radius; and how far it was stirred
uniform vec4 uShape;
uniform float uFound[5], uLive;
${MOVED}

// a small cabochon in a metal ring, or the empty ring
vec4 gem(vec2 v, float r, float on, float t, float px){
  float d = length(v) - r;
  vec2 n = v / r;
  vec3 c = mix(ramp(.02) * .5, ramp(t) * (.75 + .5 * n.y) + .5 * pow(max(1. - length(n - vec2(-.3, .38)) * 1.5, 0.), 3.), on);
  c = mix(c, uMetal * (.75 + .4 * n.y), smoothstep(-.012 - px, -.012, d));
  return vec4(c, 1. - smoothstep(0., px, d));
}

vec3 scene(vec2 uv, vec2 p){
  vec2 v = (p - uAt.xy) / uAt.z;
  float px = 1. / (uAt.z * uRes.y), th = atan(v.y, v.x);
  float R = 1. + .050 * sin(th * 2. + uShape.x) + .034 * sin(th * 3. + uShape.y) + .010 * sin(th * 5. + uShape.z);
  vec2 z = v * vec2(.95, 1.05) / R;
  float e = length(z), d = (1. - e) / px;
  vec2 q = v + moved(uv).xy / uAt.z * uLive * .8;

  vec2 a = broad(q * .15 + uSeed * .7).rg - .5, b = broad(q * .34 + a * 1.3 * uAt.w + uSeed * 1.3).rg - .5;
  vec2 f = broad(q * .8 + b * uAt.w + uSeed * 2.9).rg - .5;
  vec2 w = q + a * (.40 + 3.2 * uAt.w) + b * (.10 + 1.9 * uAt.w) + f * (.02 + .30 * uAt.w);
  float L = 1. - length(w - uShape.zw * .16) * (.80 - .18 * uAt.w) + (nz(w, 1.3, .4).g - .5) * .02;
  vec3 c = min(strata(clamp(L, .03, .99), q * uAt.z * 1.6, p, 1.), vec3(1.2));

  vec3 N = normalize(vec3(z * .95, sqrt(max(1. - .9 * e * e, 0.)))), T = normalize(vec3((uLight.xy - uAt.xy) / uAt.z * .55, .9));
  float s = max(dot(N, normalize(T + vec3(0., 0., 1.))), 0.), y = dot(c, vec3(.2126, .7152, .0722));
  c *= .74 + .42 * max(dot(N, T), 0.);
  c *= mix(1., .45, smoothstep(.62, 1., e) * (.5 - .5 * dot(z, normalize(T.xy + 1e-4))));
  c += c * .7 * pow(e, 3.) * max(-dot(z, normalize(T.xy + 1e-4)), 0.);
  c += (.60 * pow(s, 380.) + .11 * pow(s, 16.)) * (1. - .7 * smoothstep(.35, .9, y));
  // the window it is seen by, on the shoulder of the dome
  c += .10 * smoothstep(.70, .74, e) * (1. - smoothstep(.86, .90, e)) * smoothstep(.55, .9, dot(normalize(z + 1e-5), normalize(vec2(-.55, .8))));
  float round = 1. - abs((1. - e) / .017 * 2. - 1.);
  vec3 rim = uMetal * (.22 + .85 * round * smoothstep(-.9, 1., dot(normalize(z + 1e-5), normalize(vec2(-.4, 1.)))) + .25 * round);
  c = mix(rim, c, smoothstep(.017, .017 + px * 1.4, 1. - e));

  float body = smoothstep(-.6, .6, d);
  vec2 sv = v - vec2(.05, -.12);
  float shade = .72 * exp(-max(length(sv * vec2(.95, 1.05)) - .80, 0.) * 5.5);
  alpha = max(body, shade);
  c *= body / max(alpha, 1e-3);
  for (int i = 0; i < 5; i++) {
    vec4 g = gem(v - vec2(float(i - 2) * .19, -1.36), .062, uFound[i], .30 + .15 * float(i), px);
    c = mix(c, g.rgb, g.a);
    alpha = max(alpha, g.a);
  }
  return c;
}`;

const VS = `#version 300 es
uniform vec4 uAt;
uniform float uAspect;
out vec2 vUv;
void main(){
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vec2 p = uAt.xy + q * uAt.z * 1.62;
  vUv = vec2(p.x / uAspect + .5, p.y);
  gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}`;

export function createKeep(ctx) {
  const { gl, view } = ctx;
  const back = createScene(gl, 'keep ground', GROUND), face = createScene(gl, 'keep stone', STONE, VS);
  const mine = createStone(gl), vao = gl.createVertexArray();
  const u = { uAt: [0, 0, 0.2, 0], uShape: [0, 0, 0, 0], uFound: new Float32Array(5), uLive: 1 };
  let key = '', stir = 0;

  /** Cut the stone to order: { seed, day, minute, found, stir }. */
  function make(s) {
    const k = [s.seed, s.day, s.minute].join();
    if (k !== key) {
      const r = rng(s.seed ^ 0x3c6ef);
      if (!key.startsWith(`${s.seed},`)) mine.cut(s.seed);
      mine.tint(paletteAt(sunAt(s.minute / 60, dateOf(s.day))));
      u.uShape = [r() * 6.283, r() * 6.283, r() * 2 - 1, r() * 2 - 1];
      key = k;
    }
    stir = s.stir / 35;
    for (let i = 0; i < 5; i++) u.uFound[i] = (s.found >> i) & 1;
  }
  const drawStone = (common, at, live, light) => {
    const prog = face.program().use().setAll(common).setAll(mine.uniforms).setAll(ctx.fluid.uniforms()).setAll(u);
    prog.setAll({ uAt: at, uLive: live, uSheet: live ? common.uSheet : [0, 0, 0, 0], ...(light && { uLight: light }) });
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  return {
    ready: () => back.ready() && face.ready(),
    liquid: 0.8,
    make,
    step(dt) { u.uAt[3] += (stir - u.uAt[3]) * Math.min(1, dt * 3); },
    draw(common, zone) {
      const scroll = (zone.top / view.h) * 0.75, f = zone.frame;
      back.draw(common, { uScroll: scroll });
      if (!f || f.x1 <= f.x0) return;
      const r = Math.min((f.x1 - f.x0) / 2.16, (f.y1 - f.y0) / 2.62);
      const at = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2 + r * 0.17 + zone.base, r, u.uAt[3]];
      if (at[1] - r * 1.7 < 1 && at[1] + r * 1.4 > 0) drawStone(common, at, 1);
    },
    /** Draw it alone, for a picture of width:height `aspect`. The caller has set the target up. */
    portrait(common) {
      const own = { ...common, ...mine.uniforms, uSheet: [0, 0, 0, 0], uLight: [-0.16, 0.86, 0.8], uTime: 0 };
      back.draw(own, { uScroll: 0.3 });
      drawStone(own, [0, 0.625, 0.275, stir], 0, [-0.16, 0.86, 0.8]);
    },
  };
}
