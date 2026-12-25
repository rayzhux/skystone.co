// What every scene shares: the stone, the lettering, and the way one sheet of stone lies over the last.
// A scene only has to supply `vec3 scene(vec2 uv, vec2 p)`, where p is in slab units: y runs 0 to 1 up the
// screen, and x is centred and measured in screen heights.
import { startProgram, FULLSCREEN_VS } from './gl.js';
import { STONE } from './stone.js';
import { INLAY } from './word.js';

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;
uniform float uAspect;
${STONE}
${INLAY}
uniform vec4 uSheet;    // the top edge of this sheet: height, whether it has one, how far it bends, its lean
uniform vec4 uQuiet;    // a box (x0, y0, x1, y1) with white type over it

// Behind white type the stone keeps to its deepest colours: the light is held down before the bands are cut, so they
// open out and run calmly past the words instead of being dimmed.
float hush(float L, vec2 p){
  vec2 q = smoothstep(uQuiet.xy - .17, uQuiet.xy, p) * (1. - smoothstep(uQuiet.zw, uQuiet.zw + .17, p));
  return mix(L, .27 * (1. - exp(-L / .27)), q.x * q.y * step(uQuiet.x, uQuiet.z - 1e-4));
}

// device pixels below the sheet's edge; negative means we are above it, on the sheet behind
float below(vec2 p){
  float w = (texture(uNoise, vec2(p.x * .19 + uTime * .010, uSeed * .37)).r - .5) * 1.5
          + (texture(uNoise, vec2(p.x * .61 - uTime * .017, uSeed * .71)).g - .5) * .5;
  return (uSheet.x + w * uSheet.z + p.x * uSheet.w - p.y) * uRes.y;
}
`;

const TAIL = `
float alpha = 1.;         // a scene may lower this, where it is laid over something
void main(){
  vec2 p = vec2((vUv.x - .5) * uAspect, vUv.y);
  float e = 1e4;
  if (uSheet.y > .5) {
    e = below(p);
    if (e < 0.) { o = vec4(0., 0., 0., OVER ? 0. : .5 * exp(e / (24. * uPx))); return; }   // the shadow it casts
  }
  vec3 c = scene(vUv, p);
  if (uSheet.y > .5) {
    c += ramp(.92) * exp(-e / (7. * uPx)) * .10;
    c = mix(metal(p, .28), c, smoothstep(1.2 * uPx, 1.2 * uPx + 1.2, e));
  }
  o = vec4(max(c, 0.) * alpha, alpha);
}`;

/** `vs`: a vertex shader of its own, for things drawn over the sheet rather than as the sheet. It must set vUv. */
export function createScene(gl, name, body, vs) {
  const [decl, main] = TAIL.split('void main(){');
  const job = startProgram(gl, vs || FULLSCREEN_VS, `${HEAD}const bool OVER = ${!!vs};${decl}${body}void main(){${main}`, name);
  const vao = gl.createVertexArray();
  return {
    ready: job.ready,
    program: job.finish,
    draw(...uniforms) {
      const prog = job.finish().use();
      for (const u of uniforms) prog.setAll(u);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
