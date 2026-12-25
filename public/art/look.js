// Look (Strategic Insights). The night sky as a mosaic of grains a few pixels wide. The grains inside the word move
// one way and the rest move the other, always by whole grains, so the word is plain while anything moves and is not
// there at all in any single frame. A screenshot of it is a picture of the sky.
import { createScene } from './scene.js';
import { createWord, seat } from './word.js';

const BODY = `
uniform vec2 uGround, uInside;      // how far each has moved, in grains
uniform float uGrain, uFloor, uTell, uSweep;

float h12(vec2 q){ vec3 a = fract(vec3(q.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }

vec3 scene(vec2 uv, vec2 p){
  vec2 px = vec2((uv.x - .5) * uRes.x, uv.y * uRes.y - uFloor) / uGrain, id = floor(px), f = px - id;
  vec2 l = (id + .5) * uGrain / uRes.y;
  // which side of the letters a grain is on decides only which way it has come from, and nothing else about it
  float in1 = step(0., letters(l));
  vec2 k = id + mix(uGround, uInside, in1) + 4096.;
  float a = h12(k), b = h12(k + 311.7), d = h12(k * 1.7 + 77.1);

  vec2 b1 = broad(l * vec2(.20, .30) + uSeed * 3.1 + uTime * .0010).rg - .5, b2 = broad(l * vec2(.6, .95) + b1 + uSeed * .9).rg - .5;
  float L = .56 - l.y * .40 + b1.x * .60 + b2.y * .17;
  Band s = bandAt(clamp(L, .02, .9));
  float t = s.t * .72 + .10 + (a - .5) * .50;
  vec3 c = s.kind > 3.5 && b < .62 ? uRock * (.5 + .9 * a) : ramp(t);
  c *= .62 + .72 * b;
  c = mix(c, uMetal * (.5 + .7 * a), step(.965, d));
  c += ramp(.97) * step(.988, a) * .55;
  // each grain is a small cut stone
  vec2 e = min(f, 1. - f) * uGrain;
  c *= .58 + .42 * smoothstep(0., 1.3 * uPx, min(e.x, e.y) + .35);
  c *= 1. + .16 * (f.y - f.x) * step(4., uGrain);
  vec2 v = p - uLight.xy;
  float near = exp(-dot(v, v) / .045) * uLight.z;
  c *= 1. + 1.1 * near;
  c += uMetal * near * step(.90, b) * .7;
  float tell = max(uTell, exp(-sq((l.x + l.y * .3 - uSweep) / .16)));
  return mix(c, pearl(l, p) * (.62 + .5 * a), in1 * tell);
}`;

export function createLook(ctx, zone) {
  const { gl, view } = ctx;
  const S = createScene(gl, 'look', BODY);
  const word = createWord(gl, [zone.el.dataset.word || 'Look'], { font: ctx.display, tracking: 0, size: 300 });
  const u = { uSweep: -9, uTell: 0, uGround: [0, 0], uInside: [0, 0] };
  const far = [0, 0];                       // the distance moved, kept in full and shown in whole grains
  let dir = [1, 0], pace = 0, quiet = 0, seen = 0, done = false, sweep = -1, act = 0, lastTop = null;

  return {
    ready: S.ready,
    liquid: 0,
    layout(zone) { Object.assign(u, seat(word, zone, view, 0.96)); u.uWordFat = 1.2; },
    show() { act = 3.2; quiet = 0; },
    step(dt, zone) {
      const px = view.px, grain = Math.max(2, Math.round((view.w < 760 ? 3.2 : 3.6) * px));
      u.uGrain = grain;
      u.uFloor = Math.round(zone.base * view.h * px);
      quiet += dt; act -= dt;
      let mx = 0, my = 0;
      for (const h of ctx.hands.all.values()) if (h.cy > zone.top && h.cy < zone.bottom) { mx += h.x - h.px; my += h.y - h.py; }
      const slid = lastTop === null ? 0 : (zone.top - lastTop) / view.h;
      lastTop = zone.top;
      let want = 0;
      if (Math.hypot(mx, my) > 2e-4) { want = 1; quiet = 0; const n = Math.hypot(mx, my), k = Math.min(1, dt * 14); dir = [dir[0] + (mx / n - dir[0]) * k, dir[1] + (my / n - dir[1]) * k]; }
      else if (Math.abs(slid) > 2e-4 && Math.abs(slid) < 0.5) { want = 1; dir = [dir[0] * 0.8, dir[1] * 0.8 + Math.sign(-slid) * 0.2]; }
      else if (act > 0) { want = 1; dir = [Math.cos(ctx.time * 0.9), Math.sin(ctx.time * 0.9) * 0.4]; }
      // left alone it stirs for a moment, now and then, and stops again
      else if (!ctx.still && quiet > 1.6 && Math.abs(zone.top) < view.h * 0.5) { const c = (quiet - 1.6) % 3.4; if (c < 1.5) { want = 0.8; dir = [Math.cos(quiet * 0.5), 0.25]; } }
      pace = want ? pace + (want - pace) * Math.min(1, dt * 18) : 0; // it stops dead, or it would still be there
      const n = Math.hypot(...dir) || 1, go = pace * 48 * dt;
      far[0] += (dir[0] / n) * go; far[1] += (dir[1] / n) * go;
      const a = far.map(Math.round);
      ctx.grain = quiet < 0.1 || act > 0 ? pace : 0;
      u.uGround = [-a[0], -a[1]]; u.uInside = [a[0], a[1]];
      if (want && Math.abs(zone.top) < view.h * 0.5 && (quiet < 0.1 || act > 0)) seen += dt;
      ctx.progress('look', seen / 2.4);
      if (seen > 2.4 && !done) { done = true; sweep = 0; ctx.found('look'); }
      if (sweep >= 0) { sweep += dt; if (sweep > 2.6) sweep = -1; }
      u.uSweep = sweep < 0 ? -9 : -view.aspect / 2 - 0.2 + (view.aspect + 0.9) * (sweep / 2.2);
      u.uTell = ctx.still ? 0.55 : 0;       // with motion turned off, the word is simply there
    },
    draw(common) { S.draw(common, u); },
  };
}
