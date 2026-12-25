// The last step: a small bloom so that metal and the sun carry light, a soft shoulder, and fine grain.
import { createProgram, createTarget, deleteTarget, FULLSCREEN_VS } from './gl.js';

const DOWN = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uFirst;
void main(){
  vec2 t = uTexel;
  vec3 c = texture(uTex, vUv).rgb * 4.;
  c += texture(uTex, vUv + vec2(-t.x, -t.y)).rgb + texture(uTex, vUv + vec2(t.x, -t.y)).rgb;
  c += texture(uTex, vUv + vec2(-t.x, t.y)).rgb + texture(uTex, vUv + t).rgb;
  c /= 8.;
  if (uFirst > .5) { float l = max(max(c.r, c.g), c.b); c *= smoothstep(.92, 1.7, l); c = min(c, vec3(6.)); }
  o = vec4(c, 1.);
}`;
const UP = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform vec2 uTexel;
void main(){
  vec2 t = uTexel;
  vec3 c = texture(uTex, vUv + vec2(-t.x * 2., 0.)).rgb + texture(uTex, vUv + vec2(t.x * 2., 0.)).rgb
         + texture(uTex, vUv + vec2(0., t.y * 2.)).rgb + texture(uTex, vUv + vec2(0., -t.y * 2.)).rgb;
  c += 2. * (texture(uTex, vUv + vec2(-t.x, t.y)).rgb + texture(uTex, vUv + t).rgb
           + texture(uTex, vUv + vec2(t.x, -t.y)).rgb + texture(uTex, vUv - t).rgb);
  o = vec4(c / 12., 1.);
}`;
const GRADE = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uScene, uBloom; uniform vec2 uRes; uniform float uTime, uAmt, uGrain;
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  vec3 c = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * uAmt;
  // colours below the shoulder pass through untouched, so the stone matches the page's own colours
  const float a = .78;
  vec3 over = max(c - a, 0.);
  c = min(c, vec3(a)) + (1. - a) * (1. - exp(-over / (1. - a)));
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
  c += (h12(vUv * uRes + fract(uTime * 7.) * 611.) - .5) * uGrain;
  o = vec4(c, 1.);
}`;

const LEVELS = 5;

export function createPost(gl) {
  const down = createProgram(gl, FULLSCREEN_VS, DOWN, 'bloom-down');
  const up = createProgram(gl, FULLSCREEN_VS, UP, 'bloom-up');
  const grade = createProgram(gl, FULLSCREEN_VS, GRADE, 'grade');
  const vao = gl.createVertexArray();
  let scene = null, chain = [];

  function pass(prog, target, uniforms) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, target ? target.width : gl.drawingBufferWidth, target ? target.height : gl.drawingBufferHeight);
    prog.use().setAll(uniforms);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return {
    resize(w, h) {
      if (scene && scene.width === w && scene.height === h) return;
      [scene, ...chain].forEach((t) => deleteTarget(gl, t));
      scene = createTarget(gl, w, h);
      chain = [];
      for (let i = 0, cw = w, ch = h; i < LEVELS; i++) {
        cw = Math.max(1, cw >> 1); ch = Math.max(1, ch >> 1);
        chain.push(createTarget(gl, cw, ch));
      }
    },
    get scene() { return scene; },
    /** Finish to the screen, or into a target of the same size. */
    finish(time, { bloom = 0.55, grain = 0.022, to = null } = {}) {
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      let s = scene;
      chain.forEach((t, i) => { pass(down, t, { uTex: s.tex, uTexel: [1 / s.width, 1 / s.height], uFirst: i ? 0 : 1 }); s = t; });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = LEVELS - 1; i > 0; i--) pass(up, chain[i - 1], { uTex: chain[i].tex, uTexel: [0.5 / chain[i].width, 0.5 / chain[i].height] });
      gl.disable(gl.BLEND);
      pass(grade, to, { uScene: scene.tex, uBloom: chain[0].tex, uRes: [scene.width, scene.height], uTime: time, uAmt: bloom, uGrain: grain });
    },
  };
}
