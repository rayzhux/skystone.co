// The liquid part. A small Navier-Stokes solver moves two displacement maps rather than any colour: one says how
// far the stone has been carried from where it was laid, the other does the same for the lettering. The picture is
// then drawn from the undisturbed design at the displaced position, so it can be stirred for ever and never blurs.
// Left alone, both maps ease back to zero: the letters in a few seconds, the stone more slowly. Two things hold firmer
// than the rest, so that they can always be read and found: the lettering, which a slow current passes by, and the sun.
import { createProgram, createPair, FULLSCREEN_VS } from './gl.js';

/** The liquid runs this much past the screen on every side, so its walls are never seen. */
export const OVERSCAN = 1.26;

const HEAD = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
const float OVER = ${OVERSCAN};
`;

// velocity is in slab heights per second
const ADVECT = HEAD + `
uniform sampler2D uVel; uniform float uAspect, uDt, uDrag;
void main(){
  vec2 v = texture(uVel, vUv).xy;
  vec2 q = vUv - v * uDt / (vec2(uAspect, 1.) * OVER);
  o = vec4(texture(uVel, q).xy * exp(-uDrag * uDt), 0., 1.);
}`;

const FORCE = HEAD + `
uniform sampler2D uVel, uNoise; uniform float uAspect, uDt, uTime, uDrift;
uniform vec4 uPath[4];      // each hand: from x, y to x, y (slab units)
uniform vec4 uHand[4];      // velocity x, y, radius, spin
uniform vec2 uSway;         // the page being scrolled
float seg(vec2 p, vec4 s, out vec2 n){ vec2 a = s.xy, b = s.zw, d = b - a; float h = clamp(dot(p - a, d) / max(dot(d, d), 1e-9), 0., 1.); n = p - a - d * h; return dot(n, n); }
void main(){
  vec2 p = vec2((vUv.x - .5) * uAspect * OVER, (vUv.y - .5) * OVER + .5);
  vec2 v = texture(uVel, vUv).xy;
  for (int i = 0; i < 4; i++) {
    float r = uHand[i].z; if (r <= 0.) continue;
    vec2 n; float g = exp(-seg(p, uPath[i], n) / (r * r));
    v += (uHand[i].xy - v) * g * min(1., uDt * 26.) * step(1e-5, dot(uHand[i].xy, uHand[i].xy));
    v += vec2(-n.y, n.x) / r * uHand[i].w * g * uDt;
  }
  // a slow current of its own, from the curl of the noise, so the stone is never quite still
  vec2 e = vec2(.012, 0.), q = p * .16 + uTime * .0035;
  float a = texture(uNoise, q + e.yx).r - texture(uNoise, q - e.yx).r, b = texture(uNoise, q + e.xy).r - texture(uNoise, q - e.xy).r;
  v += vec2(a, -b) * uDrift * uDt;
  v += uSway * uDt * (.4 + texture(uNoise, p * vec2(.6, .2)).g);
  vec2 w = smoothstep(vec2(0.), vec2(.05), vUv) * smoothstep(vec2(0.), vec2(.05), 1. - vUv);
  o = vec4(clamp(v, -3., 3.) * w.x * w.y, 0., 1.);
}`;

const CURL = HEAD + `
uniform sampler2D uVel; uniform vec2 uTexel;
void main(){
  float l = texture(uVel, vUv - vec2(uTexel.x, 0.)).y, r = texture(uVel, vUv + vec2(uTexel.x, 0.)).y;
  float b = texture(uVel, vUv - vec2(0., uTexel.y)).x, t = texture(uVel, vUv + vec2(0., uTexel.y)).x;
  o = vec4(r - l - t + b, 0., 0., 1.);
}`;
const SPIN = HEAD + `
uniform sampler2D uVel, uCurl; uniform vec2 uTexel; uniform float uAmt;
void main(){
  float l = abs(texture(uCurl, vUv - vec2(uTexel.x, 0.)).x), r = abs(texture(uCurl, vUv + vec2(uTexel.x, 0.)).x);
  float b = abs(texture(uCurl, vUv - vec2(0., uTexel.y)).x), t = abs(texture(uCurl, vUv + vec2(0., uTexel.y)).x);
  float c = texture(uCurl, vUv).x;
  vec2 f = vec2(t - b, l - r); f = f / (length(f) + 1e-3) * c * uAmt;
  o = vec4(texture(uVel, vUv).xy + f, 0., 1.);
}`;
const DIV = HEAD + `
uniform sampler2D uVel; uniform vec2 uTexel;
void main(){
  float l = texture(uVel, vUv - vec2(uTexel.x, 0.)).x, r = texture(uVel, vUv + vec2(uTexel.x, 0.)).x;
  float b = texture(uVel, vUv - vec2(0., uTexel.y)).y, t = texture(uVel, vUv + vec2(0., uTexel.y)).y;
  o = vec4(.5 * (r - l + t - b), 0., 0., 1.);
}`;
const JACOBI = HEAD + `
uniform sampler2D uP, uDiv; uniform vec2 uTexel;
void main(){
  float l = texture(uP, vUv - vec2(uTexel.x, 0.)).x, r = texture(uP, vUv + vec2(uTexel.x, 0.)).x;
  float b = texture(uP, vUv - vec2(0., uTexel.y)).x, t = texture(uP, vUv + vec2(0., uTexel.y)).x;
  o = vec4((l + r + b + t - texture(uDiv, vUv).x) * .25, 0., 0., 1.);
}`;
const GRAD = HEAD + `
uniform sampler2D uP, uVel; uniform vec2 uTexel;
void main(){
  float l = texture(uP, vUv - vec2(uTexel.x, 0.)).x, r = texture(uP, vUv + vec2(uTexel.x, 0.)).x;
  float b = texture(uP, vUv - vec2(0., uTexel.y)).x, t = texture(uP, vUv + vec2(0., uTexel.y)).x;
  o = vec4(texture(uVel, vUv).xy - .5 * vec2(r - l, t - b), 0., 1.);
}`;
// carry both maps along, then let them ease home. A cubic read keeps them from smearing.
const CARRY = HEAD + `
uniform sampler2D uMap, uVel; uniform vec2 uSize, uHeal, uKeep; uniform float uAspect, uDt;
vec4 sharp(vec2 uv){
  vec2 p = uv * uSize - .5, i = floor(p), f = p - i, t = 1. / uSize;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec2 w12 = w1 + w2, t0 = (i - .5) * t, t3 = (i + 2.5) * t, t12 = (i + .5 + w2 / w12) * t;
  vec4 c = texture(uMap, vec2(t12.x, t0.y)) * w12.x * w0.y + texture(uMap, vec2(t0.x, t12.y)) * w0.x * w12.y
         + texture(uMap, t12) * w12.x * w12.y + texture(uMap, vec2(t3.x, t12.y)) * w3.x * w12.y + texture(uMap, vec2(t12.x, t3.y)) * w12.x * w3.y;
  return c / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y);
}
void main(){
  vec2 v = texture(uVel, vUv).xy, w = v * smoothstep(.05, .20, length(v)), k = uDt / (vec2(uAspect, 1.) * OVER);
  vec2 p = vec2((vUv.x - .5) * uAspect, vUv.y - .5) * OVER + vec2(0., .5);
  float far = smoothstep(.07, .34, distance(p, uKeep));
  v = mix(w, v, far);
  vec2 stone = (sharp(vUv - v * k).xy - v * uDt) * exp(-uDt / mix(.6, uHeal.x, far));
  vec2 word = (sharp(vUv - w * k).zw - w * uDt) * exp(-uDt / uHeal.y);
  o = clamp(vec4(stone, word), -4., 4.);
}`;

// pull the lettering apart along the grain of the noise, leaving the stone as it is
const SCATTER = HEAD + `
uniform sampler2D uMap, uNoise; uniform float uAspect, uAmt, uSeed;
void main(){
  vec2 p = vec2((vUv.x - .5) * uAspect, vUv.y - .5) * OVER;
  vec2 a = texture(uNoise, p * .22 + uSeed).rg - .5, b = texture(uNoise, p * .7 + a * 1.6 + uSeed * 1.7).rg - .5;
  o = texture(uMap, vUv) + vec4(0., 0., (a * vec2(2.1, 1.5) + b * .9) * uAmt);
}`;

/** GLSL: read the maps at a screen position. They are much smaller than the screen, so the read is cubic. */
export const MOVED = `
uniform sampler2D uMap; uniform vec2 uMapSize;
vec4 moved(vec2 uv){
  uv = (uv - .5) / ${OVERSCAN} + .5;
  vec2 p = uv * uMapSize - .5, i = floor(p), f = p - i;
  vec2 g = 1. - f, a = g * g * g / 6., d = f * f * f / 6.;
  vec2 b = (4. - 6. * f * f + 3. * f * f * f) / 6., c = 1. - a - b - d, s0 = a + b, s1 = c + d;
  vec2 t0 = (i - .5 + b / s0) / uMapSize, t1 = (i + 1.5 + d / s1) / uMapSize;
  return mix(mix(texture(uMap, t1), texture(uMap, vec2(t0.x, t1.y)), s0.x),
             mix(texture(uMap, vec2(t1.x, t0.y)), texture(uMap, t0), s0.x), s0.y);
}
`;

export function createFluid(gl, { grid = 160, map = 512, iterations = 14 } = {}) {
  const P = {};
  for (const [k, src] of Object.entries({ ADVECT, FORCE, CURL, SPIN, DIV, JACOBI, GRAD, CARRY, SCATTER })) P[k] = createProgram(gl, FULLSCREEN_VS, src, `fluid ${k}`);
  const vao = gl.createVertexArray();
  const fine = gl.ext.float && gl.ext.floatLinear ? 'float' : 'half'; // the maps like more precision where it exists
  let vel, prs, div, curl, disp, aspect = 0;
  const dims = (n) => (aspect >= 1 ? [Math.round(n * aspect), n] : [n, Math.round(n / aspect)]);

  function run(prog, pair, u) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, pair.write.fb);
    gl.viewport(0, 0, pair.width, pair.height);
    prog.use().setAll(u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    pair.swap();
  }
  const begin = () => { gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(vao); };
  const hands = { path: new Float32Array(16), hand: new Float32Array(16), n: 0 };

  return {
    resize(a) {
      if (aspect && Math.abs(a - aspect) / aspect < 0.02) return;
      [vel, prs, div, curl, disp].forEach((t) => t?.free());
      aspect = a;
      vel = createPair(gl, ...dims(grid)); prs = createPair(gl, ...dims(grid)); div = createPair(gl, ...dims(grid)); curl = createPair(gl, ...dims(grid));
      disp = createPair(gl, ...dims(map), fine);
    },
    /** Drag a hand through the stone: from (x0, y0) to (x1, y1) in slab units over dt seconds, turning if asked. */
    stir(x0, y0, x1, y1, dt, radius = 0.07, spin = 0) {
      if (hands.n >= 4) return;
      const i = hands.n++ * 4, k = 1 / Math.max(dt, 1 / 120);
      hands.path.set([x0, y0, x1, y1], i);
      hands.hand.set([(x1 - x0) * k, (y1 - y0) * k, radius, spin], i);
    },
    /** Tear the lettering into threads, for `step` to draw back together. */
    scatter(noise, amount, seed) {
      begin();
      run(P.SCATTER, disp, { uMap: disp.read.tex, uNoise: noise, uAspect: aspect, uAmt: amount, uSeed: seed });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    step(dt, time, { noise, sway = [0, 0], drift = 0.1, drag = 0.8, heal = [9, 2.2], keep = [9, 9], swirl = 0.012 } = {}) {
      begin();
      const uTexel = [1 / vel.width, 1 / vel.height];
      run(P.ADVECT, vel, { uVel: vel.read.tex, uAspect: aspect, uDt: dt, uDrag: drag });
      run(P.FORCE, vel, { uVel: vel.read.tex, uNoise: noise, uAspect: aspect, uDt: dt, uTime: time, uDrift: drift, uPath: hands.path, uHand: hands.hand, uSway: sway });
      hands.hand.fill(0); hands.n = 0;
      run(P.CURL, curl, { uVel: vel.read.tex, uTexel });
      run(P.SPIN, vel, { uVel: vel.read.tex, uCurl: curl.read.tex, uTexel, uAmt: swirl * dt * 60 });
      run(P.DIV, div, { uVel: vel.read.tex, uTexel });
      for (let i = 0; i < iterations; i++) run(P.JACOBI, prs, { uP: prs.read.tex, uDiv: div.read.tex, uTexel });
      run(P.GRAD, vel, { uP: prs.read.tex, uVel: vel.read.tex, uTexel });
      run(P.CARRY, disp, { uMap: disp.read.tex, uVel: vel.read.tex, uSize: [disp.width, disp.height], uAspect: aspect, uDt: dt, uHeal: heal, uKeep: keep });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    uniforms: () => ({ uMap: disp.read.tex, uMapSize: [disp.width, disp.height] }),
    still() { [vel, prs, disp].forEach((t) => t.clear()); },
  };
}
