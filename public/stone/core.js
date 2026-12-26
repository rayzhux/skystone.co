// The core sample. Drill through an agate and you get a stick that shows every layer it ever laid down, in order.
// This is that stick, as a texture: along it, the layers from the dark outside to the light heart; across it, how
// each layer changes from place to place. The stone is then drawn by asking, for every pixel, how deep it lies.
//
// The layers are cut once, in JavaScript, from a seed. Their colours are laid on by the GPU whenever the light changes.
import { createTexture, createTarget, createProgram, FULLSCREEN_VS } from './gl.js';
import { rampTexels, lin } from './sky.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const LONG = 2048, WIDE = 32;
const TAU = Math.PI * 2;

/**
 * Lay down the layers. Broad calm ones are broken by runs of fine ones, as agate grows.
 * Each texel holds: colour (0 dark to 1 light), milk (how cloudy it is), shade, and how much is the contrasting mineral.
 * Also returns the joints that are filled with metal, as [depth, width in CSS px].
 */
export function cutCore(seed) {
  const r = rng(seed);
  const layers = [];
  let x = 0, last = -1;
  while (x < 1) {
    const calm = x < 0.16;                                  // the dark outside is quiet, so words can sit on it
    let kind = calm ? (r() < 0.6 ? 0 : 2) : Math.floor(r() * 4.6);
    if (kind === last && r() < 0.7) kind = (kind + 1) % 4;
    const w = calm ? 0.035 + r() * 0.05 : [0.026 + r() * 0.05, 0.03 + r() * 0.055, 0.012 + r() * 0.03, 0.02 + r() * 0.035, 0.012 + r() * 0.016][kind];
    layers.push({ lo: x, hi: x + w, kind, t: x + w / 2 + (r() - 0.5) * (calm ? 0.03 : 0.12), a: r(), b: r(), c: r(), n: 3 + Math.floor(r() * 7) });
    last = kind;
    x += w;
  }
  // one or two layers of a contrasting mineral, never in the quiet part nor at the heart
  const slots = layers.map((l, i) => i).filter((i) => layers[i].lo > 0.22 && layers[i].hi < 0.56);
  for (let i = 0; i < 2 && slots.length; i++) { const l = layers[slots.splice(Math.floor(r() * slots.length), 1)[0]]; l.kind = 5; }

  const out = new Float32Array(LONG * WIDE * 4);
  // growth lines: three sets of hair-fine layers that beat against each other, so no two stretches look alike
  const fine = Array.from({ length: 3 }, (_, i) => ({ f: 150 + i * 170 + r() * 90, p: r(), q: r(), s: 1 + Math.floor(r() * 3) }));
  for (let j = 0; j < WIDE; j++) {
    const v = j / WIDE;                                     // it wraps, so the layers can wander for ever
    let k = 0;
    for (let i = 0; i < LONG; i++) {
      const at = (i + 0.5) / LONG;
      while (k < layers.length - 1 && at >= layers[k].hi) k++;
      const l = layers[k], w = l.hi - l.lo, f = (at - l.lo) / w, inn = (at - l.lo) * LONG, off = (l.hi - at) * LONG;
      const drift = Math.sin(TAU * (v + l.a)) * 0.5 + Math.sin(TAU * (2 * v + l.b)) * 0.3;
      let t = l.t + drift * 0.045 + (l.b < 0.5 ? f - 0.5 : 0.5 - f) * 0.11, milk = 0.12 + 0.1 * drift, shade = 1, rock = 0;
      if (l.kind === 1) {                                   // pinstripes: fine layers, light and dark by turns
        const s = f * l.n, g = Math.floor(s), h = s - g, odd = g % 2;
        const fade = 0.55 + 0.45 * Math.sin(TAU * (v * (1 + (g % 2)) + l.c + g * 0.13));
        t += (odd ? 0.1 : -0.05) * fade * (0.5 + 0.5 * l.a);
        milk = odd ? 0.6 * fade : 0.05;
        shade = 1 - 0.22 * Math.exp(-h * 9) * fade;
      } else if (l.kind === 2) {                            // milk: pale and cloudy, thinner in some places than others
        t += 0.1 * (0.6 + 0.4 * Math.sin(TAU * (v + l.c)));
        milk = 0.45 + 0.4 * Math.sin(Math.PI * f) * (0.7 + 0.3 * drift);
      } else if (l.kind === 3) {                            // hair lines in clear stone
        const h = Math.abs(Math.sin(Math.PI * f * (l.n + 4) * 1.5)), line = Math.exp(-h * h * 30);
        const fade = 0.5 + 0.5 * Math.sin(TAU * (v + l.c));
        t += line * 0.2 * fade;
        milk = line * 0.8 * fade;
      } else if (l.kind === 4) {                            // one bright thread
        t += 0.2;
        milk = 0.85;
      } else if (l.kind === 5) {
        rock = 0.92;
        t += 0.05 * Math.sin(f * 9 + l.a * 6);
        shade = 0.88 + 0.22 * f;
      }
      for (const g of fine) {
        const on = 0.5 + 0.5 * Math.sin(TAU * (g.s * v + g.p + at * 9.3 * (1 + g.q)));
        const c = Math.sin(TAU * (at * g.f + g.q)) * on * on;
        shade *= 1 + 0.055 * c;
        milk += 0.10 * Math.max(0, c);
      }
      // where one layer meets the next: a thin dark skin on one side, a thin pale one on the other
      shade *= 1 - 0.30 * Math.exp(-inn / 2.2) - 0.14 * Math.exp(-inn / 14);
      milk += 0.5 * Math.exp(-off / 2) * l.c;
      shade *= 1 + 0.10 * Math.exp(-off / 7);
      out.set([Math.min(1, Math.max(0, t)), Math.min(1, Math.max(0, milk)), shade, rock], (j * LONG + i) * 4);
    }
  }
  const joints = layers.slice(1).filter((l) => l.lo > 0.1 && l.lo < 0.82 && r() < 0.42).map((l) => [l.lo, 0.7 + r() * r() * 1.7]);
  while (joints.length > 8) joints.splice(Math.floor(r() * joints.length), 1);
  return { texels: out, joints };
}

const PAINT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform highp sampler2D uCut, uRamp;
uniform vec3 uRock;
vec3 ramp(float t){ return texture(uRamp, vec2(clamp(t, 0., 1.) * .9922 + .0039, .5)).rgb; }
void main(){
  vec4 k = texelFetch(uCut, ivec2(gl_FragCoord.xy), 0);
  vec3 c = ramp(k.r);
  vec3 cloud = mix(ramp(k.r + .22), vec3(dot(ramp(k.r + .3), vec3(.3, .5, .2))), .35);
  c = mix(c, cloud, k.g * .46);
  c = mix(c, uRock * (.8 + .5 * k.r), k.a);
  o = vec4(c * k.b, k.g + k.a * .7);
}`;

export function createCore(gl) {
  const cut = createTexture(gl, { width: LONG, height: WIDE, internalFormat: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST });
  const ramp = createTexture(gl, { width: 128, height: 1, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, filter: gl.LINEAR });
  const paint = createProgram(gl, FULLSCREEN_VS, PAINT, 'core');
  const core = createTarget(gl, LONG, WIDE, 'half', gl.LINEAR);
  gl.bindTexture(gl.TEXTURE_2D, core.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const vao = gl.createVertexArray();
  const u = { uCore: core.tex, uRamp: ramp, uJoints: new Float32Array(16), uSeed: 0 };
  return {
    uniforms: u,
    cut(seed) {
      const { texels, joints } = cutCore(seed);
      gl.bindTexture(gl.TEXTURE_2D, cut);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LONG, WIDE, gl.RGBA, gl.FLOAT, texels);
      u.uJoints.fill(-9);
      joints.forEach((j, i) => u.uJoints.set(j, i * 2));
      u.uSeed = (rng(seed ^ 0x5f3759df)() * 97) % 31;
    },
    /** Lay the colours of the hour over the layers. */
    tint(pal) {
      gl.bindTexture(gl.TEXTURE_2D, ramp);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, 1, gl.RGBA, gl.FLOAT, rampTexels(pal));
      Object.assign(u, { uRock: lin(pal.rock), uMetal: lin(pal.metal), uHeart: lin(pal.core), uMid: lin(pal.mid), uRim: lin(pal.rim) });
      gl.disable(gl.BLEND);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, core.fb);
      gl.viewport(0, 0, LONG, WIDE);
      gl.bindVertexArray(vao);
      paint.use().setAll({ uCut: cut, uRamp: ramp, uRock: u.uRock });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, core.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
    },
  };
}
