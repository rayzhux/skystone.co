// The rod of the sundial: a dark bronze bar parallel to the earth's axis, with a ball of orange stone at its end.
import { program, mesh } from './gl.js';
import { VIEW, FILM, SHADE } from './glsl.js';
import { OPEN } from './wall.js';

export const HOURS = [9.4, 11.1, 12.9, 14.6];      // solar time of each stage
const ROD = [0, -.4258, .9048];

const VS = /* glsl */`
${VIEW}
in vec3 aPos, aNor; in float aMat; uniform vec4 uAt; out vec3 vP, vN; flat out float vStone; void main(){ vP=vec3(uAt.xy,0.)+aPos; vN=aNor; vStone=aMat; gl_Position=uVP*vec4(vP,1.); }`;
const FS = /* glsl */`
${VIEW}${FILM}${SHADE}${OPEN}
in vec3 vP, vN; flat in float vStone; out vec4 o; uniform vec3 uFace, uBallFace, uLow, uHigh;
void main(){
  vec3 n=normalize(vN), e=normalize(uEye-vP), h=normalize(e+uSun); float nv=max(dot(n,e),.02), ns=max(dot(n,uSun),0.), nh=max(dot(n,h),0.), v=dawn(vP.y);
  // light from the sky, from the ground, and back from the sunlit wall behind
  vec3 wall=uFace*openLight(vec3(0,0,1),1.,1.); float back=.5-.5*n.z, front=1.-back, up=.5+.5*n.y;
  vec3 e0=mix(uGndC,uSkyC,up)*front+wall*back*.95*(1.-.5*exp(-max(vP.z,0.)/40.)), c;
  if(vStone>.5) c=uBallFace*(e0+uSunC*ns*v);
  else {   // dark, waxed bronze: little colour of its own, a soft streak of sun
    vec3 r=reflect(-e,n), f0=vec3(.24,.165,.10), f=f0+(1.-f0)*pow(1.-nv,5.)*.6; float a=.32, d=a*a/(3.14159*pow(nh*nh*(a*a-1.)+1.,2.));
    vec3 seen=mix(mix(uGndC*.7,mix(uLow,uHigh,smoothstep(0.,.9,r.y)),smoothstep(-.35,.35,r.y)),wall,smoothstep(.45,-.45,r.z));
    c=vec3(.052,.036,.024)*(e0+uSunC*ns*v)+f*seen*.62+f*uSunC*ns*d*.25*v; }
  o=vec4(film(c),1.);
}`;

function shape(L, r, R) {
  const pos = [], nor = [], mat = [], idx = [], n = 40; let stone = 0; const up = [1, 0, 0], side = [0, ROD[2], -ROD[1]];
  const ring = (u, rad, slope = 0) => { const k = pos.length / 3; for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), d = up.map((q, j) => q * c + side[j] * s), l = Math.hypot(1, slope); pos.push(...ROD.map((q, j) => q * u + d[j] * rad)); nor.push(...d.map((q, j) => (q + ROD[j] * slope) / l)); mat.push(stone); } return k; };
  const join = (a, b) => { for (let i = 0; i < n; i++) idx.push(a + i, a + i + 1, b + i + 1, a + i, b + i + 1, b + i); };
  let p = ring(-r * 2, r); let q = ring(L, r); join(p, q);
  stone = 1; for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI, k = ring(L - Math.cos(a) * R, Math.max(Math.sin(a) * R, 1e-3), Math.tan(Math.min(Math.max(a - Math.PI / 2, -1.55), 1.55))); if (i) join(p, k); p = k; }
  stone = 0;   // the plate it stands on, flat against the wall
  const plate = (z, rad, nz) => { const k = pos.length / 3; for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI; pos.push(Math.cos(a) * rad, Math.sin(a) * rad, z); nor.push(Math.cos(a) * (1 - nz), Math.sin(a) * (1 - nz), nz); mat.push(stone); } return k; };
  p = plate(0, r * 3, 0); q = plate(r * .5, r * 3, 0); join(p, q); p = plate(r * .5, r * 3, .75); q = plate(r * .75, r * 2.7, .97); join(p, q); p = q; q = plate(r * .75, 0.001, 1); join(p, q);
  return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), mat: Float32Array.from(mat), idx };
}

export function makeRod(gl) {
  const prog = program(gl, VS, FS); let body = null, key = '';
  return {
    ready: () => prog.ready(),
    draw(frame, d, face, ball) {
      const k = `${d.L} ${d.r}`; if (k !== key) { body?.free(); body = mesh(gl, shape(d.L, d.r, d.ball)); key = k; }
      const u = prog.use(); frame.uniforms(u); gl.uniform3fv(u.uFace, face); gl.uniform3fv(u.uBallFace, ball); gl.uniform3fv(u.uLow, frame.L.low); gl.uniform3fv(u.uHigh, frame.L.high); gl.uniform4f(u.uAt, d.x, -d.y, 0, 0); body.draw();
    },
  };
}
