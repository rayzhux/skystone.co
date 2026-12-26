// Pale limestone, made on the graphics card when the page opens, so nothing has to be downloaded and it stays
// sharp on any screen. One 2048 tile covers 1024 page pixels and repeats without a seam.
import { program, texture, target, fullscreen, FULL } from './gl.js';

const NOISE = /* glsl */`
uint h2(uvec2 q){ q=q*uvec2(1597334677u,3812015801u); uint n=(q.x^q.y)*1597334677u; n^=n>>15; n*=2246822519u; n^=n>>13; return n; }
float rnd(ivec2 p,int per,int k){ p=((p%per)+per)%per; return float(h2(uvec2(p)+uvec2(k*131,k*977))>>8)/16777216.; }
vec2 grad(ivec2 p,int per,int k){ float a=6.2831853*rnd(p,per,k); return vec2(cos(a),sin(a)); }
float gn(vec2 p,int per,int k){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(dot(grad(i,per,k),f),dot(grad(i+ivec2(1,0),per,k),f-vec2(1,0)),u.x),mix(dot(grad(i+ivec2(0,1),per,k),f-vec2(0,1)),dot(grad(i+ivec2(1,1),per,k),f-vec2(1,1)),u.x),u.y); }
float fbm(vec2 uv,int per,int oct,int k,float gain){ float a=1.,s=0.,n=0.; for(int i=0;i<oct;i++){ s+=a*gn(uv*float(per),per,k+i); n+=a; per*=2; a*=gain; } return s/n; }
// pores: sparse, slightly flattened pits
float pores(vec2 uv,int per,int k,float keep,float r0,float r1){ vec2 p=uv*float(per); ivec2 i=ivec2(floor(p)); float d=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 c=i+ivec2(x,y); if(rnd(c,per,k+3)>keep) continue;
    vec2 o=vec2(c)+.5+(vec2(rnd(c,per,k),rnd(c,per,k+1))-.5)*.7; float r=mix(r0,r1,pow(rnd(c,per,k+2),2.)); vec2 q=(p-o)*vec2(mix(.45,1.,rnd(c,per,k+4)),1.); d=max(d,smoothstep(r,r*.35,length(q))); } return d; }
`;

const HEIGHT = /* glsl */`
in vec2 vUv; out vec4 o; ${NOISE}
void main(){
  // honed limestone: smooth to the hand, so nearly all of its character is in the colour, not in the surface
  float fine=fbm(vUv,640,2,3,.7), grit=gn(vUv*900.,900,17), mid=fbm(vUv,18,4,11,.55), cloud=fbm(vUv,4,4,23,.5);
  // faint bedding: the stone was laid down in water, level by level
  float drift=fbm(vUv,3,5,41,.55), beds=gn(vec2(vUv.x*3.,vUv.y*40.+drift*9.),40,43)*.5+gn(vec2(vUv.x*7.,vUv.y*150.+drift*22.),150,47)*.5;
  // shell fragments: pale and dark flecks, and here and there a pore
  float pale=pores(vUv,150,101,.13,.08,.26), dark=pores(vUv,190,61,.09,.07,.20), pit=pores(vUv,64,71,.020,.028,.060), speck=pores(vUv,420,81,.09,.14,.32);
  float vein=1.-smoothstep(.0,.014,abs(fbm(vUv+drift*.05,5,5,131,.52)+.02)); vein*=smoothstep(.04,.24,fbm(vUv,3,3,151,.5));
  float tone=.5+cloud*.26+mid*.15+fine*.20+grit*.14+beds*.20+pale*.11-dark*.12-pit*.50-speck*.11-vein*.10;
  float height=fine*.42+grit*.20+mid*.05+beds*.06-pit*1.5-dark*.10;
  float warm=.5+fbm(vUv,4,4,97,.55)*.7+beds*.30+pit*.2+vein*.30;
  o=vec4(tone,height*.5+.5,warm,1.);
}`;

const PACK = /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uH; uniform float uN;
void main(){ float e=1./uN; vec4 c=texture(uH,vUv);
  float x=texture(uH,vUv+vec2(e,0)).g-texture(uH,vUv-vec2(e,0)).g, y=texture(uH,vUv+vec2(0,e)).g-texture(uH,vUv-vec2(0,e)).g;
  o=vec4(c.r,clamp(vec2(x,y)*2.6*(uN/2048.)+.5,0.,1.),c.b); }`;

export function limestone(gl, n = 2048) {
  const a = texture(gl, { w: n, h: n, internal: gl.halfFloat ? gl.RGBA16F : gl.RGBA8, wrap: gl.REPEAT });
  const levels = Math.floor(Math.log2(n)) + 1;
  const b = texture(gl, { w: n, h: n, wrap: gl.REPEAT, levels });
  const height = program(gl, FULL, HEIGHT), pack = program(gl, FULL, PACK);
  return {
    tex: b,
    ready: () => height.ready() && pack.ready(),
    make() {
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, n, n);
      const fa = target(gl, a), fb = target(gl, b);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fa); height.use(); fullscreen(gl);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); const u = pack.use();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.uniform1i(u.uH, 0); gl.uniform1f(u.uN, n); fullscreen(gl);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, b.t); gl.generateMipmap(gl.TEXTURE_2D);
      if (gl.aniso) gl.texParameterf(gl.TEXTURE_2D, gl.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(gl.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      gl.deleteFramebuffer(fa); gl.deleteFramebuffer(fb); gl.deleteTexture(a.t);
    },
  };
}
