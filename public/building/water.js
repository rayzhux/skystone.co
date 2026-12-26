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
in vec3 vP; out vec4 o; uniform vec4 uAt; uniform sampler2D uMirrorImage; uniform vec2 uSize;
void main(){
  vec3 eye=vec3((uEye.xy-uAt.xy)/uAt.z,uEye.z/uAt.z), d=vP-eye; float L=length(d); d/=L;
  float calm=smoothstep(5200.,1500.,L); vec2 g=ripple(vP.xz,uTime).xy*.030*mix(.35,1.,calm);
  // a slope of g tips the mirror by twice as much; near the reader that moves the image further
  vec2 uv=gl_FragCoord.xy/uSize, off=vec2(g.x*.55,g.y*.9)*vec2(1.,-1.)*(uEye.z/uAt.z)/L*.42;
  vec3 r=texture(uMirrorImage,uv+off).rgb; float c=clamp(-d.y-g.y*.6,0.02,1.), f=.10+.90*pow(1.-c,4.6);
  vec3 deep=pow(film((uSkyC*.42+uGndC*.35+uSunC*.05)*vec3(.16,.27,.29)),vec3(2.2)); r=pow(r,vec3(2.2));
  o=vec4(pow(mix(deep,r,f),vec3(1./2.2))+(hash12(gl_FragCoord.xy)-.5)/255.,1.);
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
    draw(frame, r) {
      const y = -r.room.d.water, W = r.room.w;
      body ||= mesh(gl, { pos: Float32Array.from([0, y, -.5, W, y, -.5, W, y, -2320, 0, y, -2320]), idx: [0, 1, 2, 0, 2, 3] });
      const u = prog.use(); frame.uniforms(u); gl.uniform4f(u.uAt, r.box[0], -r.box[1], r.s, 0); bind(gl, 3, img, u.uMirrorImage); gl.uniform2f(u.uSize, gl.canvas.width, gl.canvas.height);
      body.draw();
    },
  };
}
