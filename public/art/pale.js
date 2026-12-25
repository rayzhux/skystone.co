// White stone, for reading on: the same cuts with the colour taken out, so only relief and a few threads of metal
// are left. The visitor can still move it.
import { createScene } from './scene.js';
import { MOVED } from './fluid.js';

const BODY = `
${MOVED}
uniform float uScroll;
vec3 scene(vec2 uv, vec2 p){
  vec4 D = moved(uv);
  vec2 m = p + D.xy;
  vec2 q = m + vec2(0., -uScroll);
  vec2 a = broad(q * vec2(.13, .20) + uSeed * 2.3).rg - .5;
  vec2 b = broad(q * vec2(.42, .66) + a * .9 + uSeed + uTime * .0012).rg - .5;
  float L = .56 + a.x * .95 + b.y * .22 + q.y * .05 + (nz(q, vec2(2.2, 4.), b).g - .5) * .008;
  vec3 c = strata(L, m, p, .34);
  vec2 g = p - uLight.xy;
  return c * (.985 + .03 * exp(-dot(g, g) / .09) * uLight.z);
}`;

export function createPale(ctx) {
  const S = createScene(ctx.gl, 'pale', BODY);
  return {
    ready: S.ready,
    liquid: 0.9,
    draw(common, zone) {
      S.draw(common, ctx.fluid.uniforms(), { uPale: 1, uScroll: (zone.top - ctx.scroll) / ctx.view.h * 0.55 });
    },
  };
}
