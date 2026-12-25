// Set (Implementation & Oversight). A mosaic with its stones still to be laid. Each hangs over its own place, a little
// off and a little turned; press it and it drops in, the metal around it closes, and a few of its neighbours follow.
import { createScene } from './scene.js';
import { createWord, seat } from './word.js';
import { rng } from './stone.js';

const MAX = 64;

const COMMON = `
uniform vec4 uSites[${MAX}];     // x, y, how far it is set, tone
uniform float uGlow[${MAX}];
uniform int uCount;
uniform float uBase, uSweep;

// distance from l to the nearest wall of cell i, in slab units (positive inside), and which way that wall faces
float wall(vec2 l, int i, out vec2 n){
  vec2 s = uSites[i].xy;
  float e = 9.;
  n = vec2(0., 1.);
  for (int j = 0; j < ${MAX}; j++) {
    if (j >= uCount) break;
    if (j == i) continue;
    vec2 w = uSites[j].xy - s;
    float k = length(w), t = dot(.5 * (s + uSites[j].xy) - l, w / k);
    if (t < e) { e = t; n = w / k; }
  }
  return e;
}
// the light in the picture at q; its rate of change has to be asked for before any branch
float level(vec2 q){
  vec2 b1 = broad(q * vec2(.24, .30) + uSeed * 2.7).rg - .5, b2 = broad(q * vec2(.7, 1.0) + b1 + uSeed * .7).rg - .5;
  return clamp(.60 - q.y * .46 + b1.x * .62 + b2.y * .16, .03, .74);
}
vec3 picture(vec2 q, vec2 p, float L, float g, float tone){
  vec3 c = strata(L, g, q, p, 1.) * tone;
  inlay(c, q, p, 1.);
  return c + uCore * .5 * exp(-sq((q.x + q.y * .3 - uSweep) / .10)) * smoothstep(-2., 2., letters(q));
}
// a ground edge, catching the light on the side that faces it
vec3 ground(vec3 c, float d, vec2 n, vec2 p, float w, float k){
  float f = dot(n, normalize(vec2(-.35, 1.)));
  float b = 1. - smoothstep(w * .5, w, d);
  return c * (1. + b * k * (f > 0. ? .75 * f : .6 * f)) + ramp(.95) * b * max(f, 0.) * .07 * k;
}
`;

const BED = COMMON + `
vec3 scene(vec2 uv, vec2 p){
  vec2 l = p - vec2(0., uBase), n;
  int i = 0;
  float best = 1e9;
  for (int j = 0; j < ${MAX}; j++) { if (j >= uCount) break; vec2 v = l - uSites[j].xy; float q = dot(v, v); if (q < best) { best = q; i = j; } }
  float d = wall(l, i, n) * uRes.y;
  vec4 s = uSites[i];
  float L = level(l), g = length(vec2(dFdx(L), dFdy(L)));
  vec3 c;
  if (s.z > .999) c = ground(picture(l, p, L, g, s.w), d, n, p, 6. * uPx, .8);
  else {
    // where a stone is missing: its bed, sunk between the walls
    c = ramp(.04) * .55 * (.8 + .4 * nz(l, 3., .2).r) + ramp(.2) * .10;
    c *= 1. - .6 * exp(-d / (13. * uPx)) * (.55 - .45 * dot(n, normalize(vec2(-.35, 1.))));
  }
  float glow = uGlow[i], seam = 1. - smoothstep(1.25 * uPx, 1.25 * uPx + 1., d);
  c = mix(c, metal(p, .08 + glow * 1.6), seam);
  c += uMid * glow * .35 * exp(-d / (9. * uPx));
  return c;
}`;

const LOOSE = COMMON + `
in vec2 vHome;
uniform int uMe;
uniform float uShade, uLift;
vec3 scene(vec2 uv, vec2 p){
  vec2 n;
  float d = wall(vHome, uMe, n) * uRes.y;
  if (uShade > .5) {
    float soft = (5. + 20. * uLift) * uPx;
    alpha = (.62 - .2 * uLift) * smoothstep(-soft, soft * .7, d);
    return vec3(0.);
  }
  float L = level(vHome);
  vec3 c = ground(picture(vHome, p, L, length(vec2(dFdx(L), dFdy(L))), uSites[uMe].w), d, n, p, 9. * uPx, 1.25) * (1. + .07 * uLift);
  vec2 v = p - uLight.xy;
  c += (c * .5 + .012) * exp(-dot(v, v) / .05) * uLight.z * uLift * (1. - smoothstep(.35, .9, dot(c, vec3(.2126, .7152, .0722))));
  alpha = smoothstep(0., 1.2, d);
  return c;
}`;

const VS = `#version 300 es
layout(location = 0) in vec3 aAt;       // home position, and 1 on the rim
uniform vec2 uMine, uShift;
uniform float uTurn, uSize, uGrow, uBase, uAspect;
out vec2 vUv, vHome;
void main(){
  vec2 d = aAt.xy - uMine;
  d += normalize(d + 1e-6) * uGrow * aAt.z;
  vHome = uMine + d;
  float c = cos(uTurn), s = sin(uTurn);
  vec2 q = uMine + uShift + vec2(c * d.x - s * d.y, s * d.x + c * d.y) * uSize;
  vUv = vec2(q.x / uAspect + .5, q.y + uBase);
  gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}`;

/** One cell of the diagram: a big square, cut down by the line half way to each other site. */
function cell(sites, i) {
  let poly = [[-9, -9], [9, -9], [9, 9], [-9, 9]];
  const s = sites[i];
  for (let j = 0; j < sites.length; j++) {
    if (j === i) continue;
    const t = sites[j], nx = t.x - s.x, ny = t.y - s.y, k = (t.x * t.x + t.y * t.y - s.x * s.x - s.y * s.y) / 2;
    const out = [];
    for (let a = 0; a < poly.length; a++) {
      const A = poly[a], B = poly[(a + 1) % poly.length], da = A[0] * nx + A[1] * ny - k, db = B[0] * nx + B[1] * ny - k;
      if (da <= 0) out.push(A);
      if (da < 0 !== db < 0) { const u = da / (da - db); out.push([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u]); }
    }
    poly = out;
    if (!poly.length) break;
  }
  return poly;
}
const inside = (poly, x, y) => poly.every((A, i) => { const B = poly[(i + 1) % poly.length]; return (B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0]) >= 0; });

export function createSet(ctx) {
  const { gl, view, visit } = ctx;
  const bed = createScene(gl, 'set bed', BED), loose = createScene(gl, 'set stone', LOOSE, VS);
  const word = createWord(gl, ['Set'], { font: ctx.display, tracking: 0, size: 300 });
  const u = { uSweep: -9, uSites: new Float32Array(MAX * 4), uGlow: new Float32Array(MAX), uCount: 0 };
  const buffer = gl.createBuffer(), vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  let stones = [], queue = [], quiet = 0, since = 0, sweep = -1, done = false, next = 0, key = '';

  function build(zone) {
    const r = rng(visit.seed ^ 0x51a7), a = view.aspect, H = zone.H, s = view.w < 760 ? a / 2.75 : Math.min(0.27, a / 5.2), t = s * 0.86;
    stones = [];
    for (let j = -1; j * t < H + t * 1.4; j++) for (let i = -Math.ceil(a / 2 / s) - 1; i <= Math.ceil(a / 2 / s) + 1; i++) {
      if (stones.length >= MAX) break;
      stones.push({ x: (i + (j & 1 ? 0.5 : 0) + (r() - 0.5) * 0.52) * s, y: (j + 0.45 + (r() - 0.5) * 0.52) * t, tone: 0.86 + r() * 0.26, seed: r() * 99, z: r(), ang: (r() - 0.5) * 1.5, off: r() * 6.283, far: s * (0.22 + r() * 0.30), at: 0, go: 0, glow: 0, hover: 0, kick: 0 });
    }
    const at = [], l = zone.label;
    stones.forEach((q, i) => {
      q.i = i;
      q.poly = cell(stones, i);
      q.first = at.length / 3;
      q.poly.forEach((A, k) => { const B = q.poly[(k + 1) % q.poly.length]; at.push(q.x, q.y, 0, A[0], A[1], 1, B[0], B[1], 1); });
      q.n = at.length / 3 - q.first;
      const under = l && q.x > l.x0 - 0.02 && q.x < l.x1 + 0.02 && q.y < l.y1 + 0.03;
      // the border, and what lies behind the label, is laid already
      q.fixed = under || q.poly.some(([x, y]) => x < -a / 2 - s * 0.35 || x > a / 2 + s * 0.35 || y < -s * 0.1 || y > H + s * 0.1) || Math.abs(q.x) > a / 2 - s * 0.12;
      q.at = q.fixed ? 1 : 0;
      q.go = q.at;
    });
    const mine = stones.filter((q) => !q.fixed);
    for (const q of mine) q.near = mine.filter((o) => o !== q).sort((A, B) => (A.x - q.x) ** 2 + (A.y - q.y) ** 2 - (B.x - q.x) ** 2 - (B.y - q.y) ** 2).slice(0, 5);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(at), gl.STATIC_DRAW);
    queue = []; done = false;
  }
  const pose = (q) => {
    const t = q.at, e = Math.min(1, t / 0.72), far = 1 - e * e * (3 - 2 * e), drop = Math.max(0, (t - 0.72) / 0.28), up = 1 - drop * drop, T = ctx.time;
    const wob = (k) => Math.sin(T * (0.45 + (q.seed % 1) * 0.3) + q.seed * k);
    return { x: far * (Math.cos(q.off) * q.far * (1 + 0.12 * wob(1)) + wob(2) * 0.006), y: far * (Math.sin(q.off) * q.far * (1 + 0.12 * wob(3)) + wob(4) * 0.006) + q.kick, turn: far * (q.ang * (1 - 0.35 * q.hover) + wob(5) * 0.05), size: 1 + up * (0.055 + 0.05 * q.hover), lift: up };
  };
  const over = (x, y) => stones.filter((q) => q.go === 0).sort((A, B) => B.z - A.z).find((q) => {
    const P = pose(q), dx = x - q.x - P.x, dy = y - q.y - P.y, c = Math.cos(-P.turn), s = Math.sin(-P.turn);
    return inside(q.poly, q.x + (dx * c - dy * s) / P.size, q.y + (dx * s + dy * c) / P.size);
  });
  const lay = (q, follow) => {
    if (!q || q.go === 1) return;
    q.go = 1; q.z = 2 + ctx.time * 1e-4;
    if (follow) q.near.filter((o) => o.go === 0).slice(0, 2).forEach((o, i) => queue.push({ q: o, t: 0.16 + i * 0.13 }));
  };
  const press = (h, zone, follow) => {
    const x = h.x, y = h.y - zone.base;
    lay(over(x, y) || stones.filter((q) => q.go === 0 && Math.hypot(q.x - x, q.y - y) < 0.11)[0], follow);
  };

  return {
    ready: () => bed.ready() && loose.ready(),
    liquid: 0,
    layout(zone) {
      Object.assign(u, seat(word, zone, view, 0.92));
      const k = [view.w, view.h, Math.round(zone.H * 50)].join();
      if (k !== key) { key = k; build(zone); }
    },
    hand(kind, h, zone) { if (kind === (h.touch ? 'tap' : 'down')) { quiet = 0; press(h, zone, true); } },
    show() { stones.filter((q) => q.go === 0).sort((A, B) => A.x - B.x).forEach((q, i) => queue.push({ q, t: i * 0.09 })); quiet = 0; },
    step(dt, zone) {
      u.uBase = zone.base;
      quiet += dt; since += dt; next -= dt;
      for (const q of stones) q.want = 0;
      for (const h of ctx.hands.all.values()) {
        if (h.cy < zone.top || h.cy > zone.bottom) continue;
        const q = over(h.x, h.y - zone.base);
        if (q) q.want = 1;
        if (h.down && h.far > 12) { quiet = 0; press(h, zone, false); }
      }
      for (const w of queue) { w.t -= dt; if (w.t <= 0) lay(w.q, false); }
      queue = queue.filter((w) => w.t > 0);

      const mine = stones.filter((q) => !q.fixed), laid = mine.filter((q) => q.at >= 1), share = laid.length / Math.max(1, mine.length);
      // left alone it lays a few by itself, and lifts one again when there are enough to be going on with
      if (!ctx.still && !done && quiet > 1.8 && next < 0 && Math.abs(zone.top) < view.h * 0.5) {
        next = 1.25;
        const free = mine.filter((q) => q.go === 0);
        if (share < 0.42) lay(free[Math.floor((ctx.time * 7.13) % 1 * free.length)], false); else if (quiet > 8) laid[0].go = 0;
      }
      for (const q of stones) {
        q.hover += (q.want - q.hover) * Math.min(1, dt * 9);
        q.kick += (0 - q.kick) * Math.min(1, dt * 9);
        q.glow *= Math.exp(-dt * 2.6);
        const was = q.at;
        if (q.at < q.go) q.at = Math.min(1, q.at + dt / 0.46); else if (q.at > q.go) q.at = Math.max(0, q.at - dt / 1.1);
        if (was < 1 && q.at >= 1) { q.glow = 1; q.near?.forEach((o) => { if (o.at < 0.5) o.kick += 0.012; }); ctx.sound?.clack(q.x / view.aspect, q.poly.length); }
        u.uSites.set([q.x, q.y, q.at, q.tone], q.i * 4);
        u.uGlow[q.i] = q.glow;
      }
      u.uCount = stones.length;
      ctx.progress('set', share);
      if (share >= 1 && !done) { done = true; since = 0; sweep = 0; ctx.found('set'); }
      if (done && since > 12 && quiet > 9 && !ctx.still) { done = false; quiet = 0; mine.forEach((q) => { q.go = 0; }); }
      if (sweep >= 0) { sweep += dt; if (sweep > 2) sweep = -1; }
      u.uSweep = sweep < 0 ? -9 : -view.aspect / 2 + (view.aspect + 0.5) * (sweep / 1.7);
    },
    draw(common) {
      bed.draw(common, u);
      const up = stones.filter((q) => q.at < 1).sort((A, B) => A.z - B.z);
      if (!up.length) return;
      const prog = loose.program().use().setAll(common).setAll(u);
      gl.bindVertexArray(vao);
      for (const q of up) {
        const P = pose(q);
        prog.setAll({ uMe: q.i, uMine: [q.x, q.y], uTurn: P.turn, uSize: P.size, uLift: P.lift });
        prog.setAll({ uShade: 1, uGrow: 0.045, uShift: [P.x + 0.012 * P.lift, P.y - 0.026 * P.lift] });
        gl.drawArrays(gl.TRIANGLES, q.first, q.n);
        prog.setAll({ uShade: 0, uGrow: 0, uShift: [P.x, P.y] });
        gl.drawArrays(gl.TRIANGLES, q.first, q.n);
      }
    },
  };
}
