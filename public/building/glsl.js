// Shader code shared by everything that is made of stone.

export const VIEW = /* glsl */`
uniform mat4 uVP;          // page pixels to clip space
uniform vec3 uEye;         // where the reader's eye is, in page pixels
uniform vec3 uSun;         // unit vector towards the sun
uniform vec3 uSunC, uSkyC, uGndC;
uniform float uExposure, uTime;
uniform vec2 uDawn;        // at sunrise the light comes down the page: how far it has come, and how soft its edge is
float dawn(float y){ return smoothstep(uDawn.x-uDawn.y,uDawn.x+uDawn.y,y); }
`;

export const SKY = /* glsl */`
uniform vec3 uLow, uHigh;
float skyHash(vec2 p){ p=fract(p*vec2(234.34,435.345)); p+=dot(p,p+34.23); return fract(p.x*p.y); }
float skyNoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(skyHash(i),skyHash(i+vec2(1,0)),f.x),mix(skyHash(i+vec2(0,1)),skyHash(i+vec2(1,1)),f.x),f.y); }
vec3 skyColour(vec3 d){
  float y=max(d.y,0.);
  vec3 c=mix(uLow,uHigh,smoothstep(-.06,.42,y));
  if(d.y<0.){   // below the horizon lies the sea: it mirrors the sky above it, less and less towards the reader
    float k=-d.y; vec3 r=mix(uLow,uHigh,smoothstep(0.,.42,k*2.4)); float lum=dot(r,vec3(.25,.6,.15));
    vec3 w=mix(vec3(.30,.52,.60)*lum,r,mix(.62,.30,smoothstep(0.,.14,k)))*mix(.80,.66,smoothstep(0.,.12,k));
    float g=skyNoise(vec2(d.x/k*2.2,.62/k))*.6+skyNoise(vec2(d.x/k*7.,2.1/k))*.4;   // long, low swell
    return w*(1.+.11*(g-.5)*smoothstep(.004,.03,k)); }
  // high, thin cloud, drawn out along the horizon
  vec2 q=d.xz/(y+.22)*vec2(1.1,2.6); float n=0.,a=.5; for(int i=0;i<4;i++){ n+=a*skyNoise(q); q=q*2.07+vec2(3.1,1.7); a*=.5; }
  c+=(uLow*.55+.06)*smoothstep(.50,.86,n)*.34*smoothstep(.0,.10,y);
  return c;
}
`;

// Exposure, film curve, dither. Everything ends here.
export const FILM = /* glsl */`
float hash12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 film(vec3 c){
  c=max(c*uExposure,0.);
  // straight through the middle, a small toe, a long shoulder: bright stone keeps its grain
  vec3 y=c*1.16; y=y*(y+.004)/(y+.022); y=mix(y,.60+.40*(1.-exp(-(y-.60)/.40)),step(.60,y));
  y=mix(1.055*pow(max(y,0.),vec3(1./2.4))-.055,y*12.92,step(y,vec3(.0031308)));
  return y+(hash12(gl_FragCoord.xy+fract(uTime)*61.)-.5)/255.*1.6;
}
`;

// The stone itself. uGrain: r tone, g and b slope, a warmth. One tile is 1024 page pixels.
export const STONE = /* glsl */`
uniform sampler2D uGrain;
struct Stone { vec3 albedo; vec2 slope; };
Stone stoneAt(vec2 t, vec3 base, float rough){
  vec4 a=texture(uGrain,t/1024.), b=texture(uGrain,t/3697.+vec2(.37,.61));
  float tone=(a.r-.5)*.24+(b.r-.5)*.13, warm=(b.a-.5)*.6+(a.a-.5)*.3;
  Stone s; s.albedo=base*(1.+tone)*mix(vec3(1.),vec3(1.035,1.,.945),clamp(warm,-1.,1.));
  s.slope=(a.gb-.5)*2.*rough; return s;
}
// the wall is hung in tall slabs with hairline joints, and no two slabs are quite the same colour
uniform vec2 uBlock;
void courses(vec2 page, float px, inout Stone s){
  vec2 q=vec2(page.x,-page.y)/uBlock, id=floor(q), f=fract(q), e=min(f,1.-f)*uBlock, side=sign(f-.5);
  float h=fract(sin(dot(id,vec2(41.3,289.1)))*43758.5453), h2=fract(h*57.31);
  s.albedo*=1.+(h-.5)*.045; s.albedo=mix(s.albedo,s.albedo*vec3(1.018,1.,.972),h2-.4);
  s.slope+=side*smoothstep(vec2(1.6),vec2(.4),e)*.16;
  float w=max(px*.6,.35); s.albedo*=1.-.24*(1.-smoothstep(.45-w*.5,.45+w,min(e.x,e.y)));
}
// tangent frame from the surface's own texture coordinates
vec3 tilt(vec3 n, vec3 p, vec2 t, vec2 slope){
  vec3 px=dFdx(p), py=dFdy(p); vec2 tx=dFdx(t), ty=dFdy(t); float d=tx.x*ty.y-tx.y*ty.x; if(abs(d)<1e-9) return n;
  vec3 T=(px*ty.y-py*tx.y)/d, B=(py*tx.x-px*ty.x)/d; T=normalize(T-n*dot(T,n)); B=normalize(B-n*dot(B,n));
  return normalize(n-T*slope.x-B*slope.y);
}
`;

// Soft shadows worked out exactly, not sampled: how much of the sun's disc does an edge leave uncovered?
export const SHADE = /* glsl */`
const float DISC=.0062;                                         // half the sun's width, a little generous for haze
float cover(float x){ x=clamp(x,-1.,1.); return .5+x*(.75-.25*x*x); }   // share of the disc on the free side of an edge
// one block, corners a (low) and b (high); returns the share of the sun it hides from p. px: size of a screen pixel here
float hides(vec3 p, vec3 s, vec3 a, vec3 b, float px){
  vec3 inv=1./s, t0=(a-p)*inv, t1=(b-p)*inv, tn=min(t0,t1), tf=max(t0,t1);
  if(min(min(tf.x,tf.y),tf.z)<=0.) return 0.;
  vec3 q=abs(s); float xy=q.x*q.y/sqrt(q.x*q.x+q.y*q.y+1e-9), yz=q.y*q.z/sqrt(q.y*q.y+q.z*q.z+1e-9), zx=q.z*q.x/sqrt(q.z*q.z+q.x*q.x+1e-9);
  float t=max(max(max(tn.x,tn.y),tn.z),0.), w=max(t*DISC,px*.6);
  // six silhouette edges: far plane of one axis against near plane of another
  return cover((tf.x-tn.y)*xy/w)*cover((tf.y-tn.x)*xy/w)*cover((tf.y-tn.z)*yz/w)*cover((tf.z-tn.y)*yz/w)*cover((tf.z-tn.x)*zx/w)*cover((tf.x-tn.z)*zx/w);
}
// a wing of the building beyond the edge of the page: only its shadow is seen, falling across the open wall
uniform vec3 uWing[2]; uniform float uWingShade;
float wing(vec3 p, float px){ return uWingShade>0.?1.-uWingShade*hides(p,uSun,uWing[0],uWing[1],px):1.; }
// an upright column of radius r standing at c (x, z), from height y0 to y1
float hidesColumn(vec3 p, vec3 s, vec2 c, float r, float y0, float y1, float px){
  vec2 d=s.xz, o=c-p.xz; float L=length(d), along=dot(o,d)/L; if(along<=0.) return 0.;
  float t=along/L, side=r-abs(o.x*d.y-o.y*d.x)/L, w=max(t*DISC,px*.6), y=p.y+s.y*t;
  return cover(side/w)*cover((y1-y)/w)*cover((y-y0)/w);
}
// openings in a flat wall: distance t to the wall's plane, then how far inside the opening the ray passes (d > 0 is inside)
float opens(float d, float t, float px){ return cover(d/max(t*DISC,px*.6)); }
float inRect(vec2 q, vec4 r){ vec2 c=min(q-r.xy,r.zw-q); return min(c.x,c.y); }
float inRound(vec2 q, vec2 c, float r){ return r-length(q-c); }
float inArch(vec2 q, float cx, float half_, float spring, float foot){ return q.y>spring ? half_-length(q-vec2(cx,spring)) : min(half_-abs(q.x-cx), q.y-foot); }
`;
