// One tiling noise texture, made on the GPU at start-up and shared by every scene. Reading it is far cheaper
// than computing noise per pixel, which is what lets the stone run on a phone.
//   r, g  two independent smooth fields (fractal gradient noise)
//   b     cells (distance to the nearest of a scatter of points)
//   a     fine grain
import { createProgram, FULLSCREEN_VS } from './gl.js';

const FS = `#version 300 es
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
float fb(vec2 uv, float per, float s){ float a=1., r=0., n=0.; for(int k=0;k<4;k++){ r+=a*gn(uv*per,per,s); n+=a; a*=.5; per*=2.; s+=17.; } return r/n; }
float cell(vec2 uv, float per){ vec2 p=uv*per, i=floor(p), f=fract(p); float d=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 q=h3(mod(i+g,per)+3.7).xy; d=min(d,length(g+q-f)); } return d; }
void main(){
  o = vec4(fb(vUv,4.,1.)*1.55*.5+.5, fb(vUv,4.,71.)*1.55*.5+.5, clamp(cell(vUv,24.),0.,1.), h3(floor(vUv*256.)+9.).x);
}`;

export function createNoise(gl, size = 256) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, size, size, 0, gl.RGBA, gl.HALF_FLOAT, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, size, size);
  gl.disable(gl.BLEND);
  const p = createProgram(gl, FULLSCREEN_VS, FS, 'noise').use();
  gl.bindVertexArray(null);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.deleteProgram(p.program);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}
