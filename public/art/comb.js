// Comb (Management Consulting). Liquid marble, until it is combed. Every band of colour in the swirl is one of the
// same few threads that lie straight once a hand has been drawn across them, and only then, in the way the
// threads lift, is there a word to read.
import { createScene } from './scene.js';
import { createWord, seat } from './word.js';
import { createPair, createProgram, FULLSCREEN_VS } from './gl.js';
import { MOVED } from './fluid.js';

const HANDS = 4;

// how orderly each place is, 0 to 1: raised under the comb, and lost again slowly from the edges inwards
const ORDER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uPrev;
uniform vec2 uSize;
uniform vec4 uPath[${HANDS}];
uniform float uReach[${HANDS}], uDt, uLose, uFill;
void main(){
  vec2 l = vec2((vUv.x - .5) * uSize.x, vUv.y * uSize.y);
  float k = texture(uPrev, vUv).r;
  for (int i = 0; i < ${HANDS}; i++) {
    if (uReach[i] <= 0.) continue;
    vec2 d = uPath[i].zw - uPath[i].xy, v = l - uPath[i].xy;
    v -= d * clamp(dot(v, d) / max(dot(d, d), 1e-8), 0., 1.);
    k += (1. - k) * (1. - smoothstep(uReach[i] * .45, uReach[i] * 1.3, length(v))) * min(1., uDt * 24.);
  }
  k -= uDt * uLose * (1.12 - k);
  k += (1. - k) * uFill * (1. - smoothstep(-.12, .12, (l.x / uSize.x + .5) - uFill * 1.3));
  o = vec4(clamp(k, 0., 1.), 0., 0., 1.);
}`;

const BODY = `
uniform sampler2D uOrder;
uniform vec2 uSize;
uniform float uBase, uSweep, uThreads;    // uThreads: how many lie across the height of the screen
${MOVED}

float h1(float n){ return fract(sin(n * 12.9898 + uSeed) * 43758.5453); }
vec3 dye(float i, vec2 l){
  float h = h1(i), v = h1(i + 71.);
  vec3 c = h < .30 ? ramp(.03 + .12 * v) : h < .50 ? ramp(.24 + .1 * v) : h < .66 ? ramp(.42 + .1 * v) : h < .80 ? ramp(.62 + .1 * v)
         : h < .89 ? ramp(.86 + .1 * v) : h < .955 ? uRock : uMetal * .85;
  return c * (.90 + .22 * nz(l, vec2(1.1, 2.3), vec2(v, h)).r);
}

vec3 scene(vec2 uv, vec2 p){
  vec4 D = moved(uv);
  vec2 l = p - vec2(0., uBase), m = l + D.xy * .7;
  float k = textureLod(uOrder, vec2(l.x / uSize.x + .5, l.y / uSize.y), 0.).r;
  // the comb has teeth: the threads give way in streaks
  float teeth = nz(m, vec2(.10, 3.1), vec2(.31, .17)).r;
  k = smoothstep(.05, .95, k * 1.55 - .55 * smoothstep(.3, .7, teeth));

  vec2 a = broad(m * vec2(.22, .30) + uSeed * 1.3 + uTime * vec2(.0016, -.0011)).rg - .5;
  vec2 b = broad(m * vec2(.62, .80) + a * 1.5 + uSeed * 2.1 - uTime * .0019).rg - .5;
  float swirl = a.x * .74 + b.y * .40;
  float raw = letters(l), up = smoothstep(-2.2 * uPx, 2.2 * uPx, raw);
  float f = mix(m.y + swirl, l.y + D.y * .035 + (smoothstep(-6. * uPx, 6. * uPx, raw) - .5) * 1.7 / uThreads, k);

  float x = f * uThreads, g = max(length(vec2(dFdx(x), dFdy(x))), 1e-5);
  vec2 slope = vec2(dFdx(x), dFdy(x)) / g;
  float i = floor(x), fr = x - i, e = abs(fr * 2. - 1.);
  vec3 c = dye(i, m), base = c;
  // combed: round threads, thin over the ground and full over the word
  float duty = mix(1., mix(.66, .97, up), k), body = sqrt(max(1. - sq(e / duty) * .94, 0.));
  c *= mix(1., mix(.62, 1., up), k);
  vec3 lit = mix(pearl(l, p) * (.86 + .2 * h1(i + 9.)), base, .10);
  c = mix(c, lit, up * k);
  c *= mix(.90 + .16 * fr, .40 + .74 * body, k);
  // silk shines across its length, so the light runs along the threads as it moves
  vec3 T = normalize(vec3(-slope.y, slope.x, 0.)), H = normalize(normalize(vec3(uLight.xy - p, .5)) + vec3(0., 0., 1.));
  float s = pow(max(1. - sq(dot(T, H)), 0.), 46.);
  c += (base * .6 + ramp(.9) * .22) * s * body * uLight.z * mix(.30, .55, k) * (1. - .93 * up * k);
  // between the threads
  float gap = smoothstep(duty - g * 1.6, duty + g * 1.6, e);
  c = mix(c, ramp(.02) * .55, gap * k);
  // edges of the bands while they are still marble, with metal let into a few of them
  float edge = min(fr, 1. - fr) / g;
  c = mix(c, .5 * (base + dye(fr < .5 ? i - 1. : i + 1., m)), .5 * (1. - smoothstep(0., 1., edge)) * (1. - k));
  c *= 1. - .34 * exp(-fr / g / (7. * uPx)) * (1. - k) * smoothstep(.0, .5, 1. - g * 6.);
  float vein = step(.80, h1((fr < .5 ? i : i + 1.) + 33.)) * (1. - smoothstep(.45 * uPx, .45 * uPx + 1., edge)) * smoothstep(.22, .08, g) * (1. - k);
  c = mix(c, metal(p, .1), vein);
  // where the threads crowd closer than the screen can hold, only their colour is left
  c = mix(c, mix(ramp(.22 + f * .3), lit * .8, up * k), smoothstep(.36, .85, g));
  c += uCore * .5 * exp(-sq((l.x + l.y * .3 - uSweep) / .10)) * up * k;
  return c;
}`;

export function createComb(ctx) {
  const { gl, view } = ctx;
  const S = createScene(gl, 'comb', BODY);
  const word = createWord(gl, ['Comb'], { font: ctx.display, tracking: 0.005, size: 300 });
  const order = createProgram(gl, FULLSCREEN_VS, ORDER, 'comb order'), vao = gl.createVertexArray();
  const u = { uSweep: -9 }, path = new Float32Array(HANDS * 4), reach = new Float32Array(HANDS);
  let map = null, size = '', at = [], ghost = null, quiet = 0, fill = 0, sweep = -1, done = false, rest = 0, touched = 0;

  const stroke = (n, x0, y0, x1, y1, r) => { if (n < HANDS) { path.set([x0, y0, x1, y1], n * 4); reach[n] = r; } };
  function gone(q, i) {               // the same sum as the shader's, for the points we keep count of
    const b = u.uWordBox, x = b[0] + q[0] * b[2], y = b[1] + q[1] * b[3], dx = path[i * 4 + 2] - path[i * 4], dy = path[i * 4 + 3] - path[i * 4 + 1];
    let vx = x - path[i * 4], vy = y - path[i * 4 + 1];
    const t = Math.min(1, Math.max(0, (vx * dx + vy * dy) / Math.max(dx * dx + dy * dy, 1e-8)));
    vx -= dx * t; vy -= dy * t;
    return Math.hypot(vx, vy);
  }

  return {
    ready: S.ready,
    liquid: 0.55,
    layout(zone) {
      Object.assign(u, seat(word, zone, view, 0.96));
      u.uSize = [view.aspect, zone.H];
      u.uThreads = view.h / (view.w < 760 ? 8 : 11);
      const w = Math.min(420, Math.round(200 * view.aspect)), h = 200, key = `${w}x${h}`;
      if (key !== size) { map?.free(); map = createPair(gl, w, h); size = key; at = word.points.map(() => 0); }
    },
    show() { ghost = { t: 0, row: 0, rows: 3, speed: 1.5, all: true }; quiet = 0; },
    step(dt, zone) {
      u.uBase = zone.base;
      reach.fill(0);
      let n = 0;
      quiet += dt; touched += dt;
      for (const h of ctx.hands.all.values()) {
        if (h.cy < zone.top || h.cy > zone.bottom) continue;
        const d = Math.hypot(h.x - h.px, h.y - h.py);
        if (d < 1e-5 || d > 0.7) continue;
        stroke(n++, h.px, h.py - zone.base, h.x, h.y - zone.base, h.touch ? 0.082 : 0.088);
        quiet = 0; touched = 0;
        if (ghost && !ghost.all) ghost = null;
      }
      // left alone, it is combed once across the middle, to show that it can be
      if (!ctx.still && !ghost && quiet > 2.2 && fill === 0 && Math.abs(zone.top) < view.h * 0.5) ghost = { t: 0, row: rest++ % 3, rows: 1, speed: 0.62 };
      if (ghost) {
        const b = u.uWordBox, H = u.inkH, x0 = b[0] + word.box.x * b[2] - 0.06, w = word.box.w * b[2] + 0.12, y0 = b[1] + word.box.y * b[3];
        const at0 = ghost.t, at1 = (ghost.t += dt * ghost.speed);
        const xy = (t) => { const s = Math.min(1, Math.max(0, t)), e = s * s * (3 - 2 * s), back = ghost.row % 2; return [x0 + w * (back ? 1 - e : e), y0 + H * (0.18 + 0.32 * ghost.row) + Math.sin(e * 7 + ghost.row) * 0.012]; };
        const A = xy(at0), B = xy(at1);
        stroke(n++, A[0], A[1], B[0], B[1], Math.max(0.085, H * 0.2));
        ctx.fluid.stir(A[0], A[1] + zone.base, B[0], B[1] + zone.base, dt, 0.03);
        if (ghost.t >= 1) { ghost.t = 0; ghost.row++; if (--ghost.rows <= 0) { ghost = null; quiet = -3; } }
      }
      const lose = ctx.still ? 0 : done ? (touched > 7 ? 0.10 : 0) : 0.055;
      at = at.map((k, j) => {
        for (let i = 0; i < n; i++) { const d = gone(word.points[j], i), r = reach[i]; if (d < r * 1.1) k += (1 - k) * Math.min(1, dt * 24) * Math.min(1, (r * 1.3 - d) / (r * 0.85)); }
        return Math.max(0, k - dt * lose * (1.12 - k));
      });
      const seen = at.reduce((s, k) => s + (k > 0.55 ? 1 : 0), 0) / at.length;
      ctx.progress('comb', seen / 0.9);
      if (seen > 0.9 && !done) { done = true; fill = 0.001; sweep = 0; touched = 0; ctx.found('comb'); }
      if (done && seen < 0.35) done = false;
      if (fill > 0) { fill += dt / 1.3; if (fill >= 1) { fill = 0; at.fill(1); } }
      if (sweep >= 0) { sweep += dt; if (sweep > 2) sweep = -1; }
      u.uSweep = sweep < 0 ? -9 : -view.aspect / 2 + (view.aspect + 0.5) * (sweep / 1.7);

      gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, map.write.fb);
      gl.viewport(0, 0, map.width, map.height);
      order.use().setAll({ uPrev: map.read.tex, uSize: u.uSize, uPath: path, uReach: reach, uDt: dt, uLose: lose, uFill: fill });
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      map.swap();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    draw(common) { S.draw(common, u, ctx.fluid.uniforms(), { uOrder: map.read.tex }); },
  };
}
