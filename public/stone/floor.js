// The page. It is a white floor in front of the slabs, and the sun is behind them: what reaches the page has come
// through the stone. Each slab's light starts along the line it stands on, runs out over the page away from the sun,
// and softens as it goes. The words are ordinary HTML and simply stand in it.
import { createProgram, FULLSCREEN_VS } from './gl.js';
import { MOST, GLASS } from './slabs.js';

const FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
in vec2 vUv;
out vec4 o;
uniform sampler2DArray uGlass;
uniform vec4 uRects[${MOST}];         // the slabs, as seen: x, y, width, height
uniform vec4 uFeet[${MOST}];          // the line each one stands on, from its left end to its right
uniform vec3 uThrow[${MOST}];         // how strongly each one lights the page; how much of its height does; how long the light is
uniform int uCount;
uniform vec2 uView;
uniform vec3 uRay;                    // how far the light runs sideways and down for each px of height; how fast it softens
uniform vec3 uPage;

vec3 srgb(vec3 c){ c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

void main(){
  vec2 p = vec2(vUv.x, 1. - vUv.y) * uView;
  vec3 lost = vec3(0.);
  float shade = 0.;
  for (int i = 0; i < ${MOST}; i++) {
    if (i >= uCount) break;
    vec4 r = uRects[i];
    vec3 power = uThrow[i];
    if (power.x <= 0.) continue;
    // the air is a little darker close round a slab
    vec2 off = max(max(r.xy - p, p - r.xy - r.zw), 0.);
    shade = max(shade, power.x * .055 * exp(-length(off) / 22.));
    // every point of the page lies some way along a foot, and some way out from it with the light
    vec2 along = uFeet[i].zw - uFeet[i].xy, out1 = vec2(-uRay.x, uRay.y * power.z), v = p - uFeet[i].xy;
    float wide = max(length(along), 1.), det = max(along.x * out1.y - along.y * out1.x, .25 * wide * out1.y);
    float up = (along.x * v.y - along.y * v.x) / det;         // the height on the slab that this point is lit through
    if (up <= 0. || up > r.w * 1.1) continue;
    float soft = 1.2 + up * uRay.z, x = (v.x * out1.y - v.y * out1.x) / det * wide;
    if (x < -soft * 1.5 || x > wide + soft * 1.5) continue;
    float in1 = smoothstep(-soft, soft, x) * (1. - smoothstep(wide - soft, wide + soft, x));
    float lod = max(0., log2(max(soft * ${GLASS[0]}. / wide, soft * ${GLASS[1]}. / r.w)) + .9);
    vec2 q0 = vec2(x / wide, up / r.w), e = exp2(lod) * .5 / vec2(${GLASS[0]}., ${GLASS[1]}.);      // four reads, so no texel shows
    vec3 c = .25 * (textureLod(uGlass, vec3(q0 + e, float(i)), lod).rgb + textureLod(uGlass, vec3(q0 - e, float(i)), lod).rgb
                  + textureLod(uGlass, vec3(q0 + vec2(e.x, -e.y), float(i)), lod).rgb + textureLod(uGlass, vec3(q0 + vec2(-e.x, e.y), float(i)), lod).rgb);
    float most = max(max(c.r, c.g), max(c.b, .14));
    c = mix(vec3(1.), pow(c / most, vec3(.86)), smoothstep(.02, .20, most));     // where the stone is dark, it lets nothing through worth seeing
    c = mix(c, vec3(dot(c, vec3(.35, .45, .20))), .16);
    float far = 1. - smoothstep(.12, 1., up / (r.w * power.y));
    lost += (1. - c) * in1 * power.x * far;
    shade += .16 * exp(-up * out1.y / 3.5) * in1 * power.x;
  }
  vec3 c = uPage * (1. - min(lost, vec3(.82))) * (1. - shade);
  o = vec4(srgb(c) + (hash(gl_FragCoord.xy) - .5) / 255., 1.);
}`;

export function createFloor(gl) {
  const prog = createProgram(gl, FULLSCREEN_VS, FS, 'floor'), vao = gl.createVertexArray();
  return {
    draw(uniforms) {
      gl.disable(gl.BLEND);
      gl.bindVertexArray(vao);
      prog.use().setAll(uniforms);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
