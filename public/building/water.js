// The pool in the last room: a true mirror image of the court, drawn once upside down and then disturbed by ripples.
import { program, texture, bind, mesh } from './gl.js';
import { VIEW, FILM } from './glsl.js';
import { RIPPLE } from './lights.js';

const VS = /* glsl */`
${VIEW}
in vec3 aPos; uniform vec4 uAt; out vec3 vP;
void main(){ vP=aPos; gl_Position=uVP*vec4(uAt.xy+aPos.xy*uAt.z,aPos.z*uAt.z,1.); }`;
const FS = /* glsl */`
${VIEW}${FILM}${RIPPLE}
in vec3 vP; out vec4 o; uniform vec4 uAt; uniform sampler2D uMirrorImage; uniform vec2 uSize; uniform float uEdge;
void main(){
  vec3 eye=vec3((uEye.xy-uAt.xy)/uAt.z,uEye.z/uAt.z), d=vP-eye; float L=length(d); d/=L;
  // ripples too small to be seen from here no longer bend the picture, they smear it, always towards the reader
  vec2 q=vP.xz, foot=vec2(length(vec2(dFdx(q.x),dFdy(q.x))),length(vec2(dFdx(q.y),dFdy(q.y)))); vec3 seen=ripple3(q,uTime,max(foot.x,foot.y));
  vec2 g=seen.xy*.017, uv=gl_FragCoord.xy/uSize; float lever=(uEye.z/uAt.z)/L;
  vec2 off=vec2(g.x*.5,-g.y)*lever; float smear=(.0035+.010*seen.z)*lever; vec3 r=vec3(0.); float sum=0.;
  for(int i=-3;i<=3;i++){ float k=float(i)/3., w=exp(-k*k*1.8); vec2 at=uv+off+vec2(0.,k*smear); at.y=min(at.y,uEdge); vec3 c=texture(uMirrorImage,at).rgb; r+=c*c*w; sum+=w; }
  r/=sum; float c=clamp(-d.y-g.y*.8,.02,1.), f=.42+.56*pow(1.-c,2.2);
  vec3 deep=film((uSkyC*.42+uGndC*.35+uSunC*.05)*vec3(.11,.14,.145)); deep*=deep;
  o=vec4(sqrt(mix(deep,r,f))+(hash12(gl_FragCoord.xy)-.5)/255.,1.);
}`;

export function makeWater(gl) {
  const prog = program(gl, VS, FS); let img = null, fb = null, depth = null, body = null;
  return {
    ready: () => prog.ready(),
    reflect(cw, ch, paint) {
      const w = Math.max(2, cw >> 1), h = Math.max(2, ch >> 1);
      if (!img || img.w !== w || img.h !== h) {
        if (img) { gl.deleteTexture(img.t); gl.deleteRenderbuffer(depth); gl.deleteFramebuffer(fb); }
        img = texture(gl, { w, h }); fb = gl.createFramebuffer(); depth = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, img.t, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      paint();
    },
    draw(frame, r, edge) {
      const y = -r.room.d.water, [x0, x1, z1, z0] = r.room.d.pool;
      body ||= mesh(gl, { pos: Float32Array.from([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0]), idx: [0, 1, 2, 0, 2, 3] });
      const u = prog.use(); frame.uniforms(u); gl.uniform4f(u.uAt, r.box[0], -r.box[1], r.s, 0); bind(gl, 3, img, u.uMirrorImage); gl.uniform2f(u.uSize, gl.canvas.width, gl.canvas.height);
      gl.uniform1f(u.uEdge, edge);
      body.draw();
    },
  };
}
