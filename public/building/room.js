// A room: its mesh, the light that was traced through it, and the shader that adds the sun.
import { program, texture, target, bind, fullscreen, mesh, FULL } from './gl.js';
import { VIEW, FILM, STONE, SHADE } from './glsl.js';
import { LIGHT } from './lights.js';

const VS = /* glsl */`
${VIEW}
in vec3 aPos, aNor; in vec2 aUv, aTex; in float aMat;
uniform vec4 uAt;            // page x, page y (up), scale
uniform vec2 uMirror;        // 1 and the water level when drawing the reflection
centroid out vec3 vP, vN; centroid out vec2 vUv, vTex; flat out int vMat;   // centroid: no light from beyond an edge
void main(){ vP=aPos; vN=aNor; vUv=aUv; vTex=aTex; vMat=int(aMat+.5); vec3 p=aPos; if(uMirror.x>.5) p.y=2.*uMirror.y-p.y; gl_Position=uVP*vec4(uAt.xy+p.xy*uAt.z,p.z*uAt.z,1.); }`;

const FS = (light) => /* glsl */`
${VIEW}${FILM}${STONE}${SHADE}
centroid in vec3 vP, vN; centroid in vec2 vUv, vTex; flat in int vMat; out vec4 o;
uniform vec4 uAt; uniform vec2 uMirror; uniform float uFill; uniform sampler2D uLight; uniform vec3 uBase[6];
${light}
vec3 soft(vec2 uv){            // cubic filtering, so the traced light has no visible grid
  vec2 s=vec2(textureSize(uLight,0)), p=uv*s-.5, i=floor(p), f=p-i, f2=f*f, f3=f2*f;
  vec2 w0=(1.-f)*(1.-f)*(1.-f)/6., w1=(4.-6.*f2+3.*f3)/6., w3=f3/6., w2=1.-w0-w1-w3, g0=w0+w1, g1=w2+w3;
  vec2 a=(i-.5+w1/g0)/s, b=(i+1.5+w3/g1)/s;
  return g0.y*(g0.x*texture(uLight,vec2(a.x,a.y)).rgb+g1.x*texture(uLight,vec2(b.x,a.y)).rgb)+g1.y*(g0.x*texture(uLight,vec2(a.x,b.y)).rgb+g1.x*texture(uLight,vec2(b.x,b.y)).rgb);
}
void main(){
  if(uMirror.x>.5&&vP.y<uMirror.y-.5) discard;
  vec3 n=normalize(vN); float px=length(fwidth(vP))*.62;
  bool face=abs(vP.z)<.2&&n.z>.5; vec2 pg=uAt.xy+vP.xy*uAt.z;    // in the plane of the page: carry the wall's own stone on
  Stone st=stoneAt(face?vec2(pg.x,-pg.y):vTex*uAt.z,uBase[vMat],vMat==5?.03:.055);
  if(vMat==1) { st.albedo=uBase[1]; st.slope*=.15; }
  if(face) courses(pg,px*uAt.z,st);
#ifdef BEDDED
  if(vMat==0) st.albedo*=bedding(vP,px);
#endif
  vec3 m=tilt(n,vP,vTex,st.slope); float g=dot(n,uSun), c=max(dot(m,uSun),0.)*smoothstep(0.,.05,g);
  float v=c>0.?sunAt(vP,n,uSun,px)*dawn(pg.y+vP.z*.12):0.;
  vec3 e=soft(vUv)*(1.+(m.y-n.y)*.35)*uFill+uSunC*c*v;
#ifdef THROWN
  e+=uSunC*thrown(vP,n,uSun,px);
#endif
  vec3 c3=st.albedo*e;
#ifdef AIR
  // sunlight caught by the air itself, along the line of sight from the doorway to the wall
  if(vP.z<-61.&&uSun.y>.02){ vec3 eye=vec3((uEye.xy-uAt.xy)/uAt.z,uEye.z/uAt.z), d=vP-eye; c3+=uSunC*airAlong(eye+d*((-60.-eye.z)/d.z),vP,uSun); }
#endif
  o=vec4(film(c3),1.);
}`;

const COMPOSE = /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2DArray uMaps; uniform float uRange[11]; uniform vec3 uSunC,uSkyC,uGndC; uniform vec3 uKey;
vec3 m(int i){ vec3 c=texture(uMaps,vec3(vUv,float(i))).rgb; return c*c*uRange[i]; }
void main(){ int a=int(uKey.x), b=int(uKey.y); o=vec4(uSkyC*m(0)+uGndC*m(1)+uSunC*mix(m(2+a),m(2+b),uKey.z),1.); }`;

// deep rooms let in a little less of the day than their open doorway suggests
const FILL = { disc: .74, blade: .66, order: .84, arches: .92 };
// the four stones on the terrace were cut from a deeper bed than the wall
const OWN_STONE = { stones: [.735, .682, .600] };

let compose = null; const programs = new Map();
export const forget = () => { compose = null; programs.clear(); };   // after the graphics card has let go of everything
const programFor = (gl, kind) => { if (!programs.has(kind)) programs.set(kind, program(gl, VS, FS(LIGHT[kind]))); return programs.get(kind); };

const image = async (url) => {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0); bmp.close();
  return x.getImageData(0, 0, c.width, c.height);
};

export async function loadRoom(gl, base, file, kind, extras) {
  compose ||= program(gl, FULL, COMPOSE);
  const prog = programFor(gl, kind);
  const [d, img] = await Promise.all([fetch(`${base}${file}.json`).then((r) => r.json()), image(`${base}${file}.webp`)]);
  const f = (a, k) => Float32Array.from(a, (v) => v / k);
  const body = mesh(gl, { pos: f(d.pos, 10), nor: f(d.nor, 100), uv: f(d.uv, 65535), tex: f(d.tex, 1), mat: f(d.mat, 1), idx: d.idx });
  const [W, H] = d.atlas, layers = d.range.length;
  const maps = texture(gl, { w: W, h: H, layers, filter: gl.LINEAR });
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, maps.t);
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, W, H, layers, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(img.data.buffer));
  const light = texture(gl, { w: W, h: H, internal: gl.halfFloat ? gl.RGBA16F : gl.RGBA8 }), fb = target(gl, light);
  const extra = extras ? await extras(gl, d) : null;
  let lit = NaN, colours = null;
  return {
    d, w: d.w, h: d.h,
    ready: () => prog.ready() && compose.ready(),
    // blend the traced light for this moment of the day into one small texture
    prepare(L) {
      if (lit === L.t) return; lit = L.t;
      const K = d.keys; let i = 0; while (i < K.length - 2 && L.t > K[i + 1]) i++;
      const k = Math.min(1, Math.max(0, (L.t - K[i]) / (K[i + 1] - K[i])));
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST);
      const u = compose.use(); bind(gl, 0, maps, u.uMaps); gl.uniform1fv(u.uRange, d.range);
      gl.uniform3fv(u.uSunC, L.sun); gl.uniform3fv(u.uSkyC, L.sky); gl.uniform3fv(u.uGndC, L.gnd); gl.uniform3f(u.uKey, i, i + 1, k);
      fullscreen(gl); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DEPTH_TEST);
    },
    draw(frame, x, y, s, mirror = 0) {
      const u = prog.use(); frame.uniforms(u); gl.uniform2f(u.uMirror, mirror, -(d.water || 0)); gl.uniform1f(u.uFill, FILL[kind] || 1);
      gl.uniform4f(u.uAt, x, y, s, 0); bind(gl, 1, light, u.uLight);
      gl.uniform3fv(u.uBase, colours ||= OWN_STONE[kind] ? [...OWN_STONE[kind], ...frame.base.slice(3)] : frame.base);
      if (extra) extra(gl, u);
      body.draw();
    },
    free() { body.free(); gl.deleteTexture(maps.t); gl.deleteTexture(light.t); gl.deleteFramebuffer(fb); },
  };
}
