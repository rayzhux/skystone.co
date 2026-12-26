// Two tiling noise textures, made on the GPU at start-up and shared by everything. Reading them is far cheaper than
// computing noise per pixel, which is what lets the stone run on a phone.
//   grain  r, g  two rough fields (four octaves)   b  cells   a  a random value per texel
//   swell  four independent smooth fields around zero, for the slow movements; large, so no texel ever shows
import { createProgram, FULLSCREEN_VS } from './gl.js';

const LIB = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
vec3 h3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
vec2 grad(vec2 i, float per, float s){ i = mod(i, per); float a = h3(i + s).x * 6.2831853; return vec2(cos(a), sin(a)); }
float gn(vec2 p, float per, float s){
  vec2 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(dot(grad(i,per,s),f), dot(grad(i+vec2(1,0),per,s),f-vec2(1,0)),u.x),
             mix(dot(grad(i+vec2(0,1),per,s),f-vec2(0,1)), dot(grad(i+vec2(1,1),per,s),f-vec2(1,1)),u.x),u.y);
}
float fb(vec2 uv, float per, float s, int n, float g){ float a=1., r=0., t=0.; for(int k=0;k<n;k++){ r+=a*gn(uv*per,per,s); t+=a; a*=g; per*=2.; s+=17.; } return r/t*.78+.5; }
float cell(vec2 uv, float per){ vec2 p=uv*per, i=floor(p), f=fract(p); float d=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 q=h3(mod(i+g,per)+3.7).xy; d=min(d,length(g+q-f)); } return d; }
`;
const GRAIN = `${LIB}void main(){ o = vec4(fb(vUv,4.,1.,4,.5), fb(vUv,4.,71.,4,.5), clamp(cell(vUv,24.),0.,1.), h3(floor(vUv*256.)+9.).x); }`;
const SWELL = `${LIB}void main(){ o = vec4(fb(vUv,4.,5.,2,.3), fb(vUv,4.,33.,2,.3), fb(vUv,4.,57.,2,.3), fb(vUv,4.,91.,2,.3)) - .5; }`;

function tile(gl, src, size, name, mips) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, size, size, 0, gl.RGBA, gl.HALF_FLOAT, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, size, size);
  gl.disable(gl.BLEND);
  const p = createProgram(gl, FULLSCREEN_VS, src, name).use();
  gl.bindVertexArray(null);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.deleteProgram(p.program);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}

export const createNoise = (gl) => ({ uNoise: tile(gl, GRAIN, 256, 'grain', true), uSwell: tile(gl, SWELL, 1024, 'swell') });
