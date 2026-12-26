// The stone was liquid once, and still gives a little. A small fluid solver, as thick as honey, moves a map of how far
// the layers have been pushed from where they lie. A hand passing over the stone bends them; scrolling sways them; and
// they always ease back. The stone is drawn from its undisturbed design at the displaced place, so it never blurs.
import { createProgram, createPair, FULLSCREEN_VS } from './gl.js';

// Lengths are in heights of the canvas, y up. uShift: how far the slabs have moved on the screen since the last step.
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
uniform float uAspect, uDt;
uniform vec2 uTexel, uShift;
`;
const FLOW = HEAD + `
uniform sampler2D uVel;
uniform vec4 uPath, uPush;            // the hand went from x, y to x, y; at this speed; and it is this wide
uniform vec2 uSway;
void main(){
  vec2 k = vec2(uAspect, 1.), q = vUv - uShift / k, v = texture(uVel, q).xy;
  v = texture(uVel, q - v * uDt / k).xy * exp(-3.2 * uDt);
  vec2 p = vUv * k, a = p - uPath.xy, b = uPath.zw - uPath.xy;
  a -= b * clamp(dot(a, b) / max(dot(b, b), 1e-9), 0., 1.);
  v += (uPush.xy - v) * exp(-dot(a, a) / (uPush.z * uPush.z)) * uPush.w;
  v += uSway * uDt * (.5 + .5 * sin(p.x * 5. + 1.) * sin(p.y * 3.));
  vec2 e = smoothstep(vec2(0.), vec2(.04), vUv) * smoothstep(vec2(0.), vec2(.04), 1. - vUv);
  o = vec4(clamp(v, -2., 2.) * e.x * e.y, 0., 1.);
}`;
const DIV = HEAD + `
uniform sampler2D uVel;
void main(){
  vec2 x = vec2(uTexel.x, 0.), y = vec2(0., uTexel.y);
  o = vec4(.5 * (texture(uVel, vUv + x).x - texture(uVel, vUv - x).x + texture(uVel, vUv + y).y - texture(uVel, vUv - y).y), 0., 0., 1.);
}`;
const PRESS = HEAD + `
uniform sampler2D uP, uDiv;
void main(){
  vec2 x = vec2(uTexel.x, 0.), y = vec2(0., uTexel.y);
  o = vec4((texture(uP, vUv + x).x + texture(uP, vUv - x).x + texture(uP, vUv + y).x + texture(uP, vUv - y).x - texture(uDiv, vUv).x) * .25, 0., 0., 1.);
}`;
const EVEN = HEAD + `
uniform sampler2D uP, uVel;
void main(){
  vec2 x = vec2(uTexel.x, 0.), y = vec2(0., uTexel.y);
  o = vec4(texture(uVel, vUv).xy - .5 * vec2(texture(uP, vUv + x).x - texture(uP, vUv - x).x, texture(uP, vUv + y).x - texture(uP, vUv - y).x), 0., 1.);
}`;
const CARRY = HEAD + `
uniform sampler2D uMap, uVel;
void main(){
  vec2 k = vec2(uAspect, 1.), q = vUv - uShift / k, v = texture(uVel, vUv).xy;
  vec2 m = texture(uMap, q - v * uDt / k).xy - v * uDt;
  o = vec4(m * exp(-uDt * (.30 + 2.2 * dot(m, m) / .02)), 0., 1.);          // the further it has gone, the harder it pulls back
}`;

/** GLSL: how far the stone has been carried at a place on the canvas, in canvas heights, y up. */
export const MOVED = `
uniform sampler2D uMap;
uniform vec2 uMapSize;
vec2 moved(vec2 uv){
  vec2 p = uv * uMapSize - .5, i = floor(p), f = p - i;
  vec2 g = 1. - f, a = g * g * g / 6., d = f * f * f / 6.;
  vec2 b = (4. - 6. * f * f + 3. * f * f * f) / 6., c = 1. - a - b - d, s0 = a + b, s1 = c + d;
  vec2 t0 = (i - .5 + b / s0) / uMapSize, t1 = (i + 1.5 + d / s1) / uMapSize;
  return mix(mix(textureLod(uMap, t1, 0.).xy, textureLod(uMap, vec2(t0.x, t1.y), 0.).xy, s0.x),
             mix(textureLod(uMap, vec2(t1.x, t0.y), 0.).xy, textureLod(uMap, t0, 0.).xy, s0.x), s0.y);
}`;

export function createFluid(gl, { grid = 96, map = 192, iterations = 12 } = {}) {
  const P = {};
  for (const [k, src] of Object.entries({ FLOW, DIV, PRESS, EVEN, CARRY })) P[k] = createProgram(gl, FULLSCREEN_VS, src, `fluid ${k}`);
  const vao = gl.createVertexArray();
  const path = [0, 0, 0, 0], push = [0, 0, 0.1, 0];
  let vel, prs, div, disp, aspect = 0, stir = 0;

  function run(prog, pair, u) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, pair.write.fb);
    gl.viewport(0, 0, pair.width, pair.height);
    prog.use().setAll(u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    pair.swap();
  }
  return {
    resize(a) {
      if (aspect && Math.abs(a - aspect) / aspect < 0.02) return;
      [vel, prs, div, disp].forEach((t) => t?.free());
      aspect = a;
      const at = (n) => (a >= 1 ? [Math.round(n * a), n] : [n, Math.round(n / a)]);
      vel = createPair(gl, ...at(grid)); prs = createPair(gl, ...at(grid)); div = createPair(gl, ...at(grid)); disp = createPair(gl, ...at(map));
      stir = 0;
    },
    /** A hand passes from (x0, y0) to (x1, y1) in dt seconds. */
    push(x0, y0, x1, y1, dt, radius = 0.09, grip = 0.25) {
      const k = 1 / Math.max(dt, 1 / 120), v = [(x1 - x0) * k, (y1 - y0) * k], s = Math.min(1, 1.1 / Math.max(1e-6, Math.hypot(...v)));
      path.splice(0, 4, x0, y0, x1, y1);
      push.splice(0, 4, v[0] * s, v[1] * s, radius, grip);
      stir = 1;
    },
    /** Returns false once everything has come to rest and there is nothing to work out. */
    step(dt, { shift = [0, 0], sway = [0, 0] } = {}) {
      if (Math.abs(sway[1]) > 0.02) stir = 1;
      if (stir < 0.0005) return false;
      stir *= Math.exp(-dt * 0.42);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(vao);
      const u = { uAspect: aspect, uDt: dt, uShift: shift, uTexel: [1 / vel.width, 1 / vel.height] };
      run(P.FLOW, vel, { ...u, uVel: vel.read.tex, uPath: path, uPush: push, uSway: sway });
      push[3] = 0;
      run(P.DIV, div, { ...u, uVel: vel.read.tex });
      for (let i = 0; i < iterations; i++) run(P.PRESS, prs, { ...u, uP: prs.read.tex, uDiv: div.read.tex });
      run(P.EVEN, vel, { ...u, uP: prs.read.tex, uVel: vel.read.tex });
      run(P.CARRY, disp, { ...u, uMap: disp.read.tex, uVel: vel.read.tex });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return true;
    },
    uniforms: () => ({ uMap: disp.read.tex, uMapSize: [disp.width, disp.height], uGive: stir < 0.0005 ? 0 : 1 }),
    still() { [vel, prs, disp].forEach((t) => t.clear()); stir = 0; },
  };
}
