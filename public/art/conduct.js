// Conduct (Programme Management). A picture cut into discs, and each disc into rings, all turning at their own pace.
// A hand passing over them brings them into step; once enough are, they bring in their neighbours, and the picture and
// its word come together. After that the whole field takes a turn as one, now and then, because it can.
import { createScene } from './scene.js';
import { createWord, seat } from './word.js';
import { createTexture } from './gl.js';

const TAU = Math.PI * 2;

const BODY = `
uniform highp sampler2D uDiscs;  // three angles, and how far each disc is in step
uniform vec4 uGrid;              // radius, then the first disc's place and the row length
uniform float uBase, uSweep;
uniform vec3 uHeart;             // the middle of the picture, and its reach

vec3 scene(vec2 uv, vec2 p){
  vec2 l = p - vec2(0., uBase);
  float R = uGrid.x;
  vec2 s = vec2(2., 3.4641016) * R, g = l - uGrid.yz;
  vec2 ia = floor(g / s + .5), ib = floor(g / s), da = g - ia * s, db = g - (ib + .5) * s;
  bool even = dot(da, da) < dot(db, db);
  vec2 v = even ? da : db;
  ivec2 id = even ? ivec2(int(ia.x), int(ia.y) * 2) : ivec2(int(ib.x), int(ib.y) * 2 + 1);
  vec4 d = texelFetch(uDiscs, clamp(id, ivec2(0), textureSize(uDiscs, 0) - 1), 0);
  float r = length(v) / R, px = 1. / (R * uRes.y), in3 = d.w;
  bool on = r < .97;
  float a = !on ? 0. : r > .69 ? d.x : r > .38 ? d.y : d.z;
  vec2 q = l - v + rot(a) * v;    // where this point of the picture came from

  vec2 b1 = broad(q * vec2(.26, .34) + uSeed * 1.9).rg - .5, b2 = broad(q * vec2(.8, 1.1) + b1 + uSeed).rg - .5;
  vec2 h = (q - uHeart.xy + b1 * .34 + b2 * .10) / uHeart.z;
  float L = .07 + .58 * exp(-dot(h, h) * 1.15) + b2.x * .10;
  vec3 c = strata(max(L, .02), q, p, 1.);
  inlay(c, q, p, 1.);
  c += uCore * .5 * exp(-sq((l.x + l.y * .3 - uSweep) / .10)) * smoothstep(-2., 2., letters(q));

  // out of step a disc is a thing of its own: dimmer, edged in metal, each ring casting on the next
  float loose = 1. - in3;
  c *= on ? mix(1., .80, loose) : mix(1., .34, loose);
  float e0 = abs(r - .97), e1 = abs(r - .69), e2 = abs(r - .38), e = min(e0, min(e1, e2));
  float under = min(r < .38 ? .38 - r : 9., min(r < .69 ? .69 - r : 9., on ? .97 - r : 9.));
  c *= 1. - .5 * loose * exp(-under / .045);
  vec2 n = v / max(r * R, 1e-4);
  float lit = .5 + .5 * dot(n, normalize(uLight.xy - p + 1e-4));
  c = mix(c, metal(p, .20 * lit * lit) * .9, (1. - smoothstep(px * (.6 * uPx), px * (.6 * uPx + 1.1), e)) * mix(.09, .92, loose));
  c += ramp(.9) * .10 * loose * pow(lit, 6.) * smoothstep(.30, .97, r) * float(on);
  vec2 z = p - uLight.xy;
  c += (c * .45 + .01) * exp(-dot(z, z) / .06) * uLight.z * (1. - smoothstep(.3, .9, dot(c, vec3(.2126, .7152, .0722))));
  return c;
}`;

export function createConduct(ctx) {
  const { gl, view } = ctx;
  const S = createScene(gl, 'conduct', BODY);
  const word = createWord(gl, ['Conduct'], { font: ctx.display, tracking: -0.005, size: 280 });
  const u = { uSweep: -9 };
  let discs = [], data = null, tex = null, cols = 0, rows = 0, R = 0.06, turn = -1, wait = 3, quiet = 9, ghost = 0, sweep = -1, done = false, since = 0, call = 0;

  function build(zone) {
    const a = view.aspect;
    R = view.w < 760 ? a / 9 : Math.max(0.052, Math.min(0.068, a / 26));
    const c = Math.ceil(a / 2 / (2 * R)) + 1;
    cols = c * 2 + 1; rows = Math.ceil(zone.H / (R * Math.sqrt(3))) + 3;
    const x0 = -c * 2 * R, y0 = -R * 0.4;
    u.uGrid = [R, x0, y0, cols];
    data = new Float32Array(cols * rows * 4);
    if (tex) gl.deleteTexture(tex);
    tex = createTexture(gl, { width: cols, height: rows, internalFormat: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, data, filter: gl.NEAREST });
    let k = 0;
    const rnd = () => { k = (k + 0.61803398875) % 1; return (Math.sin(k * 9301.7) * 49297.3 % 1 + 1) % 1; };
    discs = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const way = rnd() < 0.5 ? -1 : 1, pace = 0.25 + rnd() * 0.7;
      discs.push({ x: x0 + (2 * i + (j % 2)) * R, y: y0 + j * R * Math.sqrt(3), i, j, lock: 0, on: false, a: [rnd() * TAU, rnd() * TAU, rnd() * TAU], w: [way * pace, -way * pace * (0.7 + rnd()), way * pace * (1 + rnd())], v: [0, 0, 0] });
    }
    const at = (i, j) => (i < 0 || j < 0 || i >= cols || j >= rows ? null : discs[j * cols + i]);
    for (const d of discs) { const o = d.j % 2; d.near = [at(d.i - 1, d.j), at(d.i + 1, d.j), at(d.i - 1 + o, d.j - 1), at(d.i + o, d.j - 1), at(d.i - 1 + o, d.j + 1), at(d.i + o, d.j + 1)].filter(Boolean); }
  }

  return {
    ready: S.ready,
    liquid: 0,
    layout(zone) {
      Object.assign(u, seat(word, zone, view, 0.96));
      const b = u.uWordBox, w = word.box.w * b[2];
      u.uHeart = [b[0] + b[2] / 2, b[1] + b[3] / 2, Math.max(0.42, w * 0.55)];
      const key = [view.w, view.h, Math.round(zone.H * 100)].join();
      if (key !== this.key) { this.key = key; build(zone); }
    },
    show() { ghost = 5; quiet = 0; },
    step(dt, zone) {
      u.uBase = zone.base;
      quiet += dt; since += dt; call = Math.max(0, call - dt);
      const by = [];
      for (const h of ctx.hands.all.values()) {
        if (h.cy < zone.top || h.cy > zone.bottom) continue;
        const moved = Math.hypot(h.x - h.px, h.y - h.py) > 1e-5;
        if (moved || h.down) { quiet = 0; since = 0; }
        if (moved || h.down || quiet < 0.4) by.push([h.x, h.y - zone.base, h.touch ? 0.13 : 0.15]);
      }
      const b = u.uWordBox;
      if (ghost > 0 || (!ctx.still && quiet > 1.4 && !done && Math.abs(zone.top) < view.h * 0.5)) {
        const t = ctx.time * (ghost > 0 ? 2.3 : 0.75);
        by.push([b[0] + b[2] * (0.5 + 0.44 * Math.sin(t)), b[1] + b[3] * (0.5 + 0.34 * Math.sin(t * 2.7)), ghost > 0 ? 0.19 : 0.10]);
        ghost -= dt;
      }
      let sum = 0, area = 0;
      for (const d of discs) {
        let m = 0; for (const n of d.near) m += n.lock; m /= d.near.length;
        for (const [x, y, r] of by) { const q = (d.x - x) ** 2 + (d.y - y) ** 2; if (q < r * r) d.lock += (1 - d.lock) * Math.min(1, dt * 9 * (1 - q / (r * r)) + dt * 2); }
        d.lock += (1 - d.lock) * Math.max(0, m - 0.42) * 2.6 * dt;
        const slip = done ? (since > 9 ? 0.5 : 0) : 0.09;
        if (!ctx.still) d.lock -= d.lock * (1.05 - m) * slip * dt * (done ? 1 + d.w[0] : 1);
        d.lock = Math.min(1, Math.max(0, d.lock));
        if (d.lock > 0.8 !== d.on) {
          d.on = !d.on;
          if (d.on && call <= 0 && quiet < 3) { call = 0.05; ctx.sound?.chime(Math.round((d.y / zone.H) * 12), d.x / view.aspect, 0.4); }
        }
        const near = d.x > b[0] && d.x < b[0] + b[2] && d.y > b[1] && d.y < b[1] + b[3];
        if (near) { area++; sum += d.lock > 0.8 ? 1 : 0; }
      }
      const seen = area ? sum / area : 0;
      ctx.progress('conduct', seen / 0.96);
      if (seen > 0.96 && !done) { done = true; since = 0; sweep = 0; wait = 2.6; for (const d of discs) d.lock = Math.max(d.lock, 0.9); ctx.found('conduct'); }
      if (done && seen < 0.4) done = false;

      // the turn they take together, spreading out from the middle
      if (turn < 0) { wait -= dt; if (wait < 0 && seen > 0.5 && !ctx.still) turn = 0; } else { turn += dt; if (turn > 4.2) { turn = -1; wait = 3.6; } }
      const X = u.uHeart[0], Y = u.uHeart[1];
      discs.forEach((d, i) => {
        const k = d.lock > 0.55 ? (d.lock - 0.55) / 0.45 : 0;
        for (let j = 0; j < 3; j++) {
          const aim = Math.round(d.a[j] / TAU) * TAU, free = d.w[j] * (ctx.still ? 0 : 1) * (1 - k);
          if (k > 0) d.v[j] += ((aim - d.a[j]) * 60 * k - d.v[j] * 11 * k) * dt;
          d.v[j] += (free - d.v[j]) * Math.min(1, dt * 5 * (1 - k));
          d.a[j] += d.v[j] * dt;
        }
        let o = 0;
        if (turn >= 0) { const t = Math.min(1, Math.max(0, (turn - Math.hypot(d.x - X, d.y - Y) * 1.7) / 1.7)); o = t * t * t * (t * (t * 6 - 15) + 10) * TAU * (k > 0.6 ? 1 : 0); }
        data.set([d.a[0] + o, d.a[1] - o, d.a[2] + o, d.lock], i * 4);
      });
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.FLOAT, data);
      if (sweep >= 0) { sweep += dt; if (sweep > 2) sweep = -1; }
      u.uSweep = sweep < 0 ? -9 : -view.aspect / 2 + (view.aspect + 0.5) * (sweep / 1.7);
    },
    draw(common) { S.draw(common, u, { uDiscs: tex }); },
  };
}
