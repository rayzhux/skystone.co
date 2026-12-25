// The stone behind the cut paper. The page lays a white sheet over it with the words cut out, so this is only ever
// seen through letters; it is kept dark enough that the smallest of them can be read.
import { createScene } from './scene.js';
import { MOVED } from './fluid.js';

const BODY = `
${MOVED}
uniform float uScroll;
uniform vec4 uLarge;     // where the largest letters are, which may be brighter than the rest
vec3 scene(vec2 uv, vec2 p){
  vec4 D = moved(uv);
  vec2 m = p + D.xy * 1.2, q = m + vec2(uTime * .012, -uScroll);
  vec2 a = broad(q * vec2(.24, .34) + uSeed * 1.4).rg - .5;
  vec2 b = broad(q * vec2(.66, 1.0) + a * 1.1 + uSeed * .6 - uTime * .004).rg - .5;
  vec2 big = smoothstep(uLarge.xy - .10, uLarge.xy, p) * (1. - smoothstep(uLarge.zw, uLarge.zw + .10, p));
  float k = big.x * big.y, L = mix(.20, .36, k) + a.x * mix(.7, 1.25, k) + b.y * .34;
  vec3 c = strata(clamp(L, .02, mix(.46, .80, k)), m, p, .8) * 1.15;
  float y = dot(c, vec3(.2126, .7152, .0722));
  return c * min(1., mix(.128, .25, k) / max(y, 1e-4));
}`;

export function createWindows(ctx) {
  const S = createScene(ctx.gl, 'windows', BODY);
  return {
    ready: S.ready,
    liquid: 1.3,
    draw(common, zone) {
      const q = zone.quiet, b = zone.base;
      S.draw(common, ctx.fluid.uniforms(), { uScroll: (zone.top / ctx.view.h) * 0.6, uLarge: q ? [q.x0, q.y0 + b, q.x1, q.y1 + b] : [0, 0, 0, 0] });
    },
  };
}
