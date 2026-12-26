// The open wall between the rooms, and what stands out of it: every block throws a true shadow.
import { program, mesh } from './gl.js';
import { VIEW, FILM, STONE, SHADE } from './glsl.js';

// light on a face of the open wall. m: the way the grain faces, v: share of the sun, a: share of open air
export const OPEN = /* glsl */`
vec3 openLight(vec3 m, float v, float a){ return (uSkyC*.5763+uGndC*.5)*(1.+m.y*.35)*a+uSunC*max(dot(m,uSun),0.)*smoothstep(0.,.05,uSun.z)*v; }`;

const VS = /* glsl */`
${VIEW}
in vec3 aPos; out vec2 vPg; void main(){ vPg=aPos.xy; gl_Position=uVP*vec4(aPos,1.); }`;

const FS = (kind) => /* glsl */`
#define ${kind}
${VIEW}${FILM}${STONE}${SHADE}${OPEN}
in vec2 vPg; out vec4 o; uniform vec3 uFace; uniform float uVeil;
#ifdef CAST
uniform int uCount; uniform vec4 uBox[8]; uniform float uTall[8];
#endif
#ifdef DIAL
uniform vec4 uDial; uniform vec4 uHours; uniform float uBall;     // foot x, y, length and radius of the rod
const vec3 ROD=vec3(0.,-.4258,.9048), NOON=vec3(0.,.9048,.4258);  // the rod runs parallel to the earth's axis
float strip(float d, float r, float w){ return cover((r-d)/w)+cover((r+d)/w)-1.; }
float rodHides(vec2 q, vec3 s, float px){
  float L=uDial.z, r=uDial.w, b=dot(s,ROD), d=s.x*q.x+s.y*q.y, e=dot(ROD.xy,q), k=1.-b*b, t=(b*e-d)/k, u=(e-b*d)/k, w=max(t*DISC,px*.6), h=0.;
  if(t>0.) h=strip(length(vec3(q,0.)+s*t-ROD*u),r,w)*cover(u/w)*cover((L-u)/w);
  vec3 c=ROD*L-vec3(q,0.); t=dot(c,s); if(t>0.) h=max(h,cover((uBall-length(c-s*t))/max(t*DISC,px*.6))); return h; }
// engraved: the hours of the four stages, and the path the shadow of the ball takes along the wall on 21 December
float engraved(vec2 q, float px){
  float L=uDial.z; vec3 c=ROD*L-vec3(q,0.), s=normalize(c); float f=dot(s,ROD)-.39779, H=atan(-s.x,dot(s,NOON))*3.8197+12.;
  float day=f/max(length(vec2(dFdx(f),dFdy(f))),1e-7)*px, hour=length(vec2(dFdx(H),dFdy(H)))/px, R=length(q), line=1e3;
  for(int i=0;i<4;i++) line=min(line,abs(H-uHours[i])/hour);
  float side=min(H-8.95,15.05-H)/hour, w=1.-smoothstep(.55,.55+px,abs(day)-.25)*1.; w*=step(0.,side);
  float a=(1.-smoothstep(.45,.45+px,line-.25))*step(L*.15,R)*step(0.,day)*step(0.,side);
  float quarter=abs(fract(H*4.+.5)-.5)/4./hour, full=abs(fract(H+.5)-.5)/hour;
  float tick=(1.-smoothstep(.35,.35+px,quarter-.2))*step(day,0.)*step(-L*.012,day)+(1.-smoothstep(.5,.5+px,full-.25))*step(day,0.)*step(-L*.024,day);
  return clamp(max(max(w,a),tick*step(-px,side)),0.,1.); }
#endif
void main(){
  float px=length(fwidth(vPg))*.7; Stone st=stoneAt(vec2(vPg.x,-vPg.y),uFace,.055); courses(vPg,px,st);
  vec3 m=tilt(vec3(0,0,1),vec3(vPg,0.),vec2(vPg.x,-vPg.y),st.slope); float v=dawn(vPg.y)*wing(vec3(vPg,0.),px), a=1.;
#ifdef CAST
  for(int i=0;i<8;i++){ if(i>=uCount) break; vec4 b=uBox[i]; float h=uTall[i];
    v*=1.-hides(vec3(vPg,0.),uSun,vec3(b.xy,0.),vec3(b.zw,h),px);
    vec2 q=max(max(b.xy-vPg,vPg-b.zw),0.); float d=length(q)/(h*1.25+2.); d=1.-min(d,1.); a*=1.-.40*d*d*d; }
#endif
#ifdef DIAL
  vec2 q=vPg-uDial.xy; if(uSun.z>.01) v*=1.-rodHides(q,uSun,px); st.albedo*=1.-.60*engraved(q,px);
  a*=1.-.30*exp(-max(length(q)-uDial.w*2.6,0.)/(uDial.w*2.2));
#endif
  o=vec4(film(st.albedo*openLight(m,v,a)),1.-uVeil);
}`;

// A block: its front catches the light like the wall, its edges are eased, its sides see half the sky and half the wall
const BLOCK_VS = /* glsl */`
${VIEW}
in vec3 aPos, aNor; uniform vec4 uRect; uniform float uHigh_; centroid out vec3 vP; flat out vec3 vN;
void main(){ vP=vec3(mix(uRect.xy,uRect.zw,aPos.xy),aPos.z*uHigh_); vN=aNor; gl_Position=uVP*vec4(vP,1.); }`;
const BLOCK_FS = /* glsl */`
${VIEW}${FILM}${STONE}${SHADE}${OPEN}
centroid in vec3 vP; flat in vec3 vN; out vec4 o; uniform vec4 uRect; uniform vec3 uFace, uWallFace; uniform float uSmooth;
void main(){
  vec3 n=vN; Stone st=stoneAt(n.z>.5?vec2(vP.x,-vP.y)+311.:abs(n.x)>.5?vec2(vP.z,-vP.y):vec2(vP.x,vP.z),uFace,.04*(1.-uSmooth)); st.albedo=mix(st.albedo,uFace,uSmooth*.72);
  vec3 wall=uWallFace*openLight(vec3(0,0,1),1.,1.), e; float v=dawn(vP.y)*wing(vP,length(fwidth(vP))*.62);
  if(n.z>.5){ vec2 lo=vP.xy-uRect.xy, hi=uRect.zw-vP.xy; n.xy+=.85*(smoothstep(vec2(2.),vec2(0.),hi)-smoothstep(vec2(2.),vec2(0.),lo)); n=normalize(n); e=openLight(n,v,1.); }
  else e=uSkyC*max(n.y,0.)*.55+uGndC*max(-n.y,0.)*.5+(uSkyC*.32+uGndC*.25)*abs(n.x)+wall*.42*(n.y<-.5?.45:1.)+uSunC*max(dot(n,uSun),0.)*v;
  o=vec4(film(st.albedo*e),1.);
}`;
const CUBE = (() => {
  const pos = [], nor = [], idx = [];
  for (const [n, a, b, c] of [[[0, 0, 1], [0, 0, 1], [1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, 0], [1, 0, 0], [0, 0, 1]]]) {
    const k = pos.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(...a.map((q, i) => q + b[i] * u + c[i] * v)); nor.push(...n); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), idx };
})();

// rectangles left over when the holes are taken out of a big one; every list entry is [x0, y0, x1, y1], y down
function cutOut(big, holes) {
  const [X0, Y0, X1, Y1] = big, ys = new Set([Y0, Y1]);
  const inside = holes.map(([a, b, c, d]) => [Math.max(a, X0), Math.max(b, Y0), Math.min(c, X1), Math.min(d, Y1)]).filter(([a, b, c, d]) => c > a && d > b);
  inside.forEach(([, b, , d]) => { ys.add(b); ys.add(d); });
  const Y = [...ys].sort((a, b) => a - b), out = [];
  for (let i = 0; i < Y.length - 1; i++) {
    const y0 = Y[i], y1 = Y[i + 1], row = inside.filter((h) => h[1] < y1 && h[3] > y0).sort((a, b) => a[0] - b[0]);
    let x = X0;
    for (const h of row) { if (h[0] > x) out.push([x, y0, h[0], y1]); x = Math.max(x, h[2]); }
    if (x < X1) out.push([x, y0, X1, y1]);
  }
  return out;
}

export function makeWall(gl) {
  const plain = program(gl, VS, FS('PLAIN')), cast = program(gl, VS, FS('CAST')), dial = program(gl, VS, FS('DIAL')), block = program(gl, BLOCK_VS, BLOCK_FS);
  const cube = mesh(gl, CUBE), parts = [];
  const sheet = (big, holes) => {
    const pos = [], idx = [];
    cutOut(big, holes).forEach(([a, b, c, d]) => { const n = pos.length / 3; pos.push(a, -b, 0, c, -b, 0, c, -d, 0, a, -d, 0); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); });
    return idx.length ? mesh(gl, { pos: Float32Array.from(pos), idx }) : null;
  };
  return {
    ready: () => plain.ready() && cast.ready() && dial.ready() && block.ready(),
    // areas: [{ rect, holes, face, blocks?, dial? }]
    build(areas) { parts.splice(0).forEach((p) => p.body?.free()); areas.forEach((a) => parts.push({ ...a, body: sheet(a.rect, a.holes || []) })); },
    // the wall drawn over a room that has only just arrived, fading away
    veil(frame, [x0, y0, x1, y1], alpha, face) {
      const u = plain.use(), m = sheet([x0, y0, x1, y1], []); frame.uniforms(u); gl.uniform3fv(u.uFace, face); gl.uniform1f(u.uVeil, 1 - alpha);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); m.draw(); m.free(); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.uniform1f(u.uVeil, 0);
    },
    draw(frame, top, bottom) {
      for (const p of parts) {
        if (!p.body || p.rect[3] < top || p.rect[1] > bottom) continue;
        const u = (p.dial ? dial : p.blocks ? cast : plain).use(); frame.uniforms(u); gl.uniform3fv(u.uFace, p.face);
        if (p.blocks) {
          const n = Math.min(8, p.blocks.length), b = p.blocks.slice(0, n);
          gl.uniform1i(u.uCount, n); gl.uniform4fv(u.uBox, b.flatMap(({ box: [x0, y0, x1, y1] }) => [x0, -y1, x1, -y0])); gl.uniform1fv(u.uTall, b.map((q) => q.tall));
        }
        if (p.dial) { const d = p.dial; gl.uniform4f(u.uDial, d.x, -d.y, d.L, d.r); gl.uniform4fv(u.uHours, d.hours); gl.uniform1f(u.uBall, d.ball); }
        p.body.draw();
      }
      for (const p of parts) {
        if (!p.blocks ||  p.rect[3] < top || p.rect[1] > bottom) continue;
        const u = block.use(); frame.uniforms(u); gl.uniform3fv(u.uWallFace, p.face);
        for (const { box: [x0, y0, x1, y1], tall, face, smooth = 0 } of p.blocks) { gl.uniform4f(u.uRect, x0, -y1, x1, -y0); gl.uniform1f(u.uHigh_, tall); gl.uniform3fv(u.uFace, face); gl.uniform1f(u.uSmooth, smooth); cube.draw(); }
      }
    },
  };
}
