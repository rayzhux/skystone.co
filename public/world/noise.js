// Bakes the two tiling 3D textures that everything in the world is cut from, once, on the GPU:
//   noise  R billows (Perlin shaped by Worley)  G cauliflower detail (Worley fbm)  B soft Perlin fbm  A fine cells
//   cells  RGB a random direction per Voronoi cell (knapped facets)                 A distance to the cell's edge
import { startProgram, FULLSCREEN_VS } from './gl.js';

const FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
uniform float uZ;
uniform int uKind;
out vec4 o;

uvec3 pcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash3(ivec3 c, int per, uint salt) {
  uvec3 u = uvec3(((c % per) + per) % per) + salt * uvec3(1009u, 9176u, 6131u);
  return vec3(pcg3d(u) >> 8u) / 16777216.0;
}
float perlin(vec3 p, int per, uint salt) {
  ivec3 i = ivec3(floor(p));
  vec3 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n[8];
  for (int k = 0; k < 8; k++) {
    ivec3 c = ivec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    n[k] = dot(hash3(i + c, per, salt) * 2.0 - 1.0, f - vec3(c));
  }
  return mix(mix(mix(n[0], n[1], u.x), mix(n[2], n[3], u.x), u.y), mix(mix(n[4], n[5], u.x), mix(n[6], n[7], u.x), u.y), u.z);
}
float pfbm(vec3 p, int per, int oct, uint salt) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    s += a * perlin(p * float(per), per, salt + uint(i));
    per *= 2; a *= 0.5;
  }
  return s;
}
vec2 worley(vec3 p, int per, uint salt, out ivec3 id) {
  p *= float(per);
  ivec3 i = ivec3(floor(p));
  vec3 f = fract(p);
  float f1 = 9.0, f2 = 9.0;
  id = i;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    ivec3 c = ivec3(x, y, z);
    vec3 d = vec3(c) + hash3(i + c, per, salt) - f;
    float q = dot(d, d);
    if (q < f1) { f2 = f1; f1 = q; id = i + c; } else if (q < f2) f2 = q;
  }
  return sqrt(vec2(f1, f2));
}
float wfbm(vec3 p, int per, uint salt) {
  ivec3 id;
  return clamp((1.0 - worley(p, per, salt, id).x) * 0.625 + (1.0 - worley(p, per * 2, salt + 1u, id).x) * 0.25 + (1.0 - worley(p, per * 4, salt + 2u, id).x) * 0.125, 0.0, 1.0);
}
float remap(float x, float a, float b, float c, float d) { return c + (x - a) / (b - a) * (d - c); }

void main() {
  vec3 p = vec3(vUv, uZ);
  ivec3 id;
  if (uKind == 0) {
    float pf = clamp(pfbm(p, 4, 5, 3u) * 1.3 + 0.5, 0.0, 1.0);
    float w = wfbm(p, 4, 21u);
    float billow = clamp(remap(pf, 0.0, 1.0, w * 0.75, 1.0), 0.0, 1.0);
    float soft = clamp(pfbm(p, 5, 4, 41u) * 1.1 + 0.5, 0.0, 1.0);
    o = vec4(billow, wfbm(p, 8, 31u), soft, clamp(1.0 - worley(p, 26, 51u, id).x, 0.0, 1.0));
  } else {
    vec2 f = worley(p, 8, 61u, id);
    vec3 r = hash3(id, 8, 71u) * 2.0 - 1.0;
    o = vec4(normalize(r + 1e-4) * 0.5 + 0.5, clamp((f.y - f.x) * 2.0, 0.0, 1.0));
  }
}`;

export function startNoise(gl) {
  const job = startProgram(gl, FULLSCREEN_VS, FS, 'noise');
  return {
    program: job,
    /** renders size^3 slices; returns { noise, cells } */
    bake({ size = 96, cellSize = 64 } = {}) {
      const prog = job.finish();
      const vao = gl.createVertexArray();
      const fb = gl.createFramebuffer();
      const make = (n, kind, mips) => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_3D, tex);
        const levels = mips ? Math.floor(Math.log2(n)) + 1 : 1;
        gl.texStorage3D(gl.TEXTURE_3D, levels, gl.RGBA8, n, n, n);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.viewport(0, 0, n, n);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        prog.use().set('uKind', kind);
        gl.bindVertexArray(vao);
        for (let z = 0; z < n; z++) {
          gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z);
          prog.set('uZ', (z + 0.5) / n);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_3D, tex);
        if (mips) gl.generateMipmap(gl.TEXTURE_3D);
        return tex;
      };
      const out = { noise: make(size, 0, true), cells: make(cellSize, 1, false) };
      gl.deleteFramebuffer(fb);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog.program);
      return out;
    },
  };
}
