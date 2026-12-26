// Direct sunlight inside each room. `sunAt(p, n, s, px)` returns how much of the sun's disc a point sees.
// p is in the room's own pixels: x right, y up (so the page runs from 0 down to -h), z out of the wall.

export const LIGHT = {};

// The name: march along the ray in plan, through the cut letters and then between the standing ones.
LIGHT.name = /* glsl */`
uniform sampler2D uShape; uniform vec2 uShapeSize; uniform vec2 uDepth;   // x: how far letters stand out, y: wall thickness
vec2 shape(vec2 p){ return texture(uShape,vec2(p.x,-p.y)/uShapeSize).rg; }   // r: inside "Sky", g: outside "stone."
float run(vec2 a, vec2 d, float z0, float z1, int c, float px, float v){
  float L=length(d), k=sqrt(1.+L*L), z=z0, st=(z1-z0)/90.;
  for(int i=0;i<28;i++){ z=min(z,z1);
    vec2 f2=shape(a+d*(z-z0)); float f=c==0?f2.r:f2.g; v=min(v,cover(f/max((z-z0)*k*DISC,px*.55)));
    if(z>=z1||v<=0.) break; z+=max(abs(f)/max(L,1e-3)*.92,st); }
  return v;
}
float sunAt(vec3 p, vec3 n, vec3 s, float px){
  if(s.z<=.01) return 0.;
  vec2 d=s.xy/s.z, a=p.xy+n.xy*.9; float v=1.;
  if(p.z<-.02){ v=run(a,d,p.z,0.,0,px,v); a+=d*(-p.z); v=min(v,run(a,d,0.,uDepth.x,1,px,1.)); }
  else if(p.z<uDepth.x-.5) v=run(a+(n.z>.5?normalize(d)*1.2:vec2(0)),d,p.z,uDepth.x,1,px,v);
  return v;
}`;

// Every service room is entered by the same doorway, 240 by 520, in a wall 60 thick.
const DOOR = /* glsl */`
float door(vec3 p, vec3 s, float px){
  if(s.z<=.01) return 0.; float k=sqrt(1.+dot(s.xy,s.xy)/(s.z*s.z)), v=1.; vec4 r=vec4(0.,-520.,240.,0.);
  if(p.z<-60.1){ float t=-60.-p.z; v*=opens(inRect(p.xy+s.xy/s.z*t,r),t*k,px); }
  if(p.z<-.1){ float t=-p.z; v*=opens(inRect(p.xy+s.xy/s.z*t,r),t*k,px); }
  return v;
}
// where the ray leaves through a flat roof at height y; w = distance travelled
vec3 roof(vec3 p, vec3 s, float y){ float t=(y-p.y)/max(s.y,.01); return vec3(p.xz+s.xz*t,t); }`;

LIGHT.disc = /* glsl */`${DOOR}
float roofAt(vec3 p, vec3 s, float px){ if(p.y>29.9) return 0.; vec3 q=roof(p,s,30.); return opens(inRound(q.xy,vec2(240.,-330.),60.),q.z,px); }
float sunAt(vec3 p, vec3 n, vec3 s, float px){ p+=n*.4; if(p.z>-.1) return 1.; return min(1.,door(p,s,px)+roofAt(p,s,px)); }
// length of the line of sight that lies inside the slanting column of light
#define AIR
float airAlong(vec3 a, vec3 b, vec3 s){ vec2 q=roof(a,s,30.).xy-vec2(240.,-330.), d=roof(b,s,30.).xy-vec2(240.,-330.)-q; float A=dot(d,d), B=dot(q,d), C=dot(q,q)-60.*60., D=B*B-A*C; if(D<=0.) return 0.;
  D=sqrt(D); return max(0.,min(1.,(-B+D)/A)-max(0.,(-B-D)/A))*length(b-a)*.00062; }`;

LIGHT.order = /* glsl */`${DOOR}
float roofAt(vec3 p, vec3 s, float px){ if(p.y>29.9) return 0.; vec3 a=roof(p,s,30.), b=roof(p,s,40.); float f=opens(inRect(a.xy,vec4(-60.,-514.,700.,-60.)),a.z,px); if(f<=0.) return 0.;
  float z0=a.y, z1=b.y; float wa=max(a.z*DISC,px*.6);
  // the lit gap between two slats is what neither slat edge hides
  float k=floor((z0+514.)/40.), v=0.; for(float i=-1.;i<=1.;i++){ float lo=-514.+40.*(k+i), hi=lo+28.; v+=cover((z0-lo)/wa)*cover((hi-z1)/wa); } return f*min(v,1.); }
float sunAt(vec3 p, vec3 n, vec3 s, float px){ p+=n*.4; if(p.z>-.1) return 1.; return min(1.,door(p,s,px)+roofAt(p,s,px)); }
#define AIR
// sheets of light, one per gap: how much of the line of sight they fill
float lit(float z, float w){ float k=(z+514.)/40., i=floor(k); return i*w+min((k-i)*40.,w); }
float airAlong(vec3 a, vec3 b, vec3 s){ float w=max(28.-10.*s.z/s.y,0.), za=roof(a,s,30.).y, zb=roof(b,s,30.).y, d=zb-za; d=abs(d)<.6?.6:d; float f=(lit(za+d,w)-lit(za,w))/d;
  float in0=clamp((-60.-za)/d,0.,1.), in1=clamp((-514.-za)/d,0.,1.); return f*abs(in1-in0)*length(b-a)*.00030; }`;

LIGHT.arches = /* glsl */`${DOOR}
float arch(vec3 p, vec3 s, float z, float px){ if(p.z>z-.2) return 1.; float t=z-p.z, k=sqrt(1.+dot(s.xy,s.xy)/(s.z*s.z)); vec2 q=p.xy+s.xy/s.z*t;
  return max(opens(inArch(q,120.,88.,-214.,-560.),t*k,px),opens(q.y-60.,t*k,px)); }
float sunAt(vec3 p, vec3 n, vec3 s, float px){ p+=n*.4; if(p.z>-.1||s.z<=.01) return 1.;
  float t=-60.-p.z, k=sqrt(1.+dot(s.xy,s.xy)/(s.z*s.z)), v=1.; if(t>0.){ vec2 q=p.xy+s.xy/s.z*t; v=max(door(p,s,px),opens(q.y-60.,t*k,px)); } else v=door(p,s,px);
  for(float i=0.;i<4.;i++){ float z=-150.-i*400.; v*=arch(p,s,z,px); v*=arch(p,s,z-40.,px); } return v; }`;

LIGHT.stair = /* glsl */`${DOOR}
float sunAt(vec3 p, vec3 n, vec3 s, float px){ p+=n*.4; if(p.z>-.1||s.z<=.01) return 1.;
  float t=-60.-p.z, k=sqrt(1.+dot(s.xy,s.xy)/(s.z*s.z)), v; if(t>0.){ vec2 q=p.xy+s.xy/s.z*t; v=max(door(p,s,px),opens(q.y-44.,t*k,px)); } else v=door(p,s,px); if(v<=0.) return 0.;
  // the low wall on the right, its top rising with the stair; then the tall one on the left
  if(s.x>.001&&p.x<264.){ float a=(264.-p.x)/s.x; vec3 q=p+s*a; float top=q.z>-96.?-390.:q.z>-708.?-390.+(-96.-q.z)*(342./612.):-48.; v*=max(opens((q.y-top)*.87,a,px),step(-60.,q.z)); }
  if(s.x<-.001&&p.x>-24.){ float a=(p.x+24.)/-s.x; vec3 q=p+s*a; v*=max(opens(q.y-300.,a,px),step(-60.,q.z)); }
  return v; }`;

// one upright cut in the side wall; `off` says how far from its middle a ray passes through that wall
LIGHT.blade = /* glsl */`${DOOR}
float off(vec3 p, vec3 s){ return p.z+s.z*(300.-p.x)/s.x+276.; }
float slit(vec3 p, vec3 s, float px){ if(s.x<.02||p.x>299.9) return 0.; float t=(300.-p.x)/s.x, k=s.x/length(s.xz), w=max(t*DISC,px*.7), d=off(p,s)*k; return max(0.,cover((d+6.*k)/w)-cover((d-6.*k)/w))*opens(30.-p.y-s.y*t,t,px); }
float sunAt(vec3 p, vec3 n, vec3 s, float px){ p+=n*.4; if(p.z>-.1) return 1.; return min(1.,door(p,s,px)+slit(p,s,px)); }
#define AIR
// one thin sheet of lit air behind the cut
float airAlong(vec3 a, vec3 b, vec3 s){ if(s.x<.02) return 0.; float da=off(a,s), d=off(b,s)-da; d=abs(d)<.5?.5:d; float t0=(-6.-da)/d, t1=(6.-da)/d; if(t0>t1){ float t=t0; t0=t1; t1=t; }
  float f=max(0.,min(t1,1.)-max(t0,0.)); vec3 m=mix(a,b,clamp(.5*(t0+t1),0.,1.)); m+=s*(300.-m.x)/s.x; return f*smoothstep(34.,10.,m.y)*length(b-a)*.0050; }`;

// The hall: a row of piers under a deep wall, a ceiling, then open sky.
LIGHT.hall = /* glsl */`
float sunAt(vec3 p, vec3 n, vec3 s, float px){
  p+=n*.4; if(s.z<=.01) return 0.; float v=1.;
  if(p.z<-.5){
    // the wall over the opening, then the piers the ray passes on its way out
    v*=1.-hides(p,s,vec3(-4e3,0.,-130.),vec3(6e3,620.,0.),px); if(v<=0.) return 0.;
    vec2 d=s.xy/s.z; float x0=p.x+d.x*max(-130.-p.z,0.), x1=p.x-d.x*p.z, k=floor((.5*(x0+x1)-570.)/300.+.5);
    for(float i=-2.;i<=2.;i++){ float c=570.+300.*(k+i); v*=1.-hides(p,s,vec3(c-36.,-660.,-130.),vec3(c+36.,20.,0.),px); }
    v*=1.-hides(p,s,vec3(-4e3,50.,-760.),vec3(6e3,84.,-120.),px);
    v*=1.-hides(p,s,vec3(2020.,-700.,-2100.),vec3(2400.,620.,-125.),px); v*=1.-hides(p,s,vec3(-960.,-700.,-2100.),vec3(-580.,620.,-125.),px);
    // the stair's own steps shade each other only at the edges
    if(p.x>440.&&p.x<1000.&&p.z<-1140.) for(float i=0.;i<14.;i++) v*=1.-hides(p,s,vec3(470.,-640.,-1900.),vec3(970.,-640.+22.*(i+1.)-.8,-1160.-i*50.),px);
  }
  return v;
}`;

// The terrace: four stones, each cut in its own way, under a deep lintel.
LIGHT.stones = /* glsl */`
#define BEDDED
// water laid this stone down level by level, and the levels run through the whole block: round its corners and through its openings
float hash1(float x){ return fract(sin(x*127.1+3.7)*43758.5); }
float level(float x){ float i=floor(x), f=x-i; f=f*f*(3.-2.*f); return mix(hash1(i),hash1(i+1.),f)-.5; }
vec3 bedding(vec3 p, float px){ float id=floor(p.x/360.), y=p.y+id*733.+p.x*.03+7.*sin(p.x*.011+p.z*.015+id*2.)+2.*sin(p.x*.041-p.z*.033);
  float k=level(y*.019)*.85+level(y*.071)*.62+level(y*.23)*.42*smoothstep(2.6,1.,px)+level(y*.61)*.24*smoothstep(1.1,.4,px);
  return 1.+k*vec3(.150,.196,.262); }
// each stone is turned 32 degrees to the left: instead of turning it, turn the ray the other way
vec3 turn(vec3 v){ return vec3(v.x*.84805+v.z*.52992,v.y,v.z*.84805-v.x*.52992); }
float ring(vec3 p, vec3 s, float z, float px){ if(s.z<=.01||p.z>z-.1) return 1.; float t=(z-p.z)/s.z; return opens(inRound(p.xy+s.xy*t,vec2(0.,-272.),54.),t,px); }
float slab(vec3 p, vec3 s, float x, float w, float y0, float y1, float d, float px){ return hides(p,s,vec3(x-w*.5,y0,-d),vec3(x+w*.5,y1,0.),px); }
float sunAt(vec3 p, vec3 n, vec3 s, float px){
  p+=n*.4; if(p.z>-.1) return 1.; float v=1.-hides(p,s,vec3(-3e3,0.,-90.),vec3(4.5e3,70.,0.),px); const float F=-545.; vec3 d=turn(s), q=turn(p-vec3(190.,0.,-230.));
  float a=slab(q,d,0.,176.,F,-130.,78.,px); if(a>0.) a*=1.-ring(q,d,0.,px)*ring(q,d,-78.,px); v*=1.-a;
  v*=1.-slab(turn(p-vec3(475.,0.,-250.)),d,0.,46.,F,-140.,62.,px); v*=1.-slab(turn(p-vec3(545.,0.,-210.)),d,0.,46.,F,-210.,62.,px); v*=1.-slab(turn(p-vec3(615.,0.,-270.)),d,0.,46.,F,-172.,62.,px);
  q=turn(p-vec3(899.,0.,-230.)); v*=1.-slab(q,d,0.,190.,F,-390.,92.,px); v*=1.-slab(q,d,0.,128.,F,-255.,92.,px); v*=1.-slab(q,d,0.,66.,F,-130.,92.,px);
  q=turn(p-vec3(1250.,0.,-230.)); v*=1.-slab(q,d,-67.,54.,F,-136.,72.,px); v*=1.-slab(q,d,67.,54.,F,-136.,72.,px); v*=1.-slab(q,d,0.,188.,-228.,-136.,72.,px);
  return v;
}`;

// Moving water, shared by the pool and by the light it throws on the walls. Returns slope (xy) and height (z).
export const RIPPLE = /* glsl */`
float rh(vec2 p){ p=fract(p*vec2(127.31,311.73)); p+=dot(p,p+27.19); return fract(p.x*p.y); }
vec3 rn(vec2 p){ vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.); float a=rh(i),b=rh(i+vec2(1,0)),c=rh(i+vec2(0,1)),d=rh(i+vec2(1,1));
  return vec3(du*vec2(b-a+(a-b-c+d)*u.y,c-a+(a-b-c+d)*u.x),mix(mix(a,b,u.x),mix(c,d,u.x),u.y)-.5); }
vec3 ripple(vec2 p, float t){ vec3 a=rn(p*.0105+vec2(t*.11,-t*.07)), b=rn(mat2(.8,-.6,.6,.8)*p*.024+vec2(-t*.16,t*.12)), c=rn(mat2(.6,.8,-.8,.6)*p*.055+vec2(t*.24,t*.19));
  return vec3(a.xy*.0105*46.+b.xy*.024*15.+c.xy*.055*4.2,a.z*.6+b.z*.3+c.z*.1); }
// the same water seen from far away: slope (xy) of the ripples that are still larger than a pixel, and how many are not (z)
vec3 ripple3(vec2 p, float t, float foot){ p.x*=.6; const vec3 F=vec3(.0062,.0155,.041); vec3 w=smoothstep(vec3(.30),vec3(.06),foot*F);
  vec3 a=rn(p*F.x+vec2(t*.07,-t*.05)), b=rn(mat2(.92,-.39,.39,.92)*p*F.y+vec2(-t*.12,t*.10)), c=rn(mat2(.8,.6,-.6,.8)*p*F.z+vec2(t*.2,t*.17));
  return vec3(a.xy*.40*w.x+b.xy*.20*w.y+c.xy*.10*w.z,1.-dot(w,vec3(.4,.35,.25))); }`;

// The water court: two long walls, a lintel, and the half circle at the far end.
LIGHT.court = /* glsl */`${RIPPLE}
float sunAt(vec3 p, vec3 n, vec3 s, float px){
  p+=n*.4; if(p.z>-.1) return 1.; float v=1.-hides(p,s,vec3(-3e3,0.,-90.),vec3(4.5e3,70.,0.),px);
  v*=1.-hides(p,s,vec3(-20.,-700.,-2320.),vec3(60.,150.,-90.),px); v*=1.-hides(p,s,vec3(1380.,-700.,-2320.),vec3(1460.,150.,-90.),px);
  return v;
}
// sunlight that has bounced off the pool: follow it back down to the water and see how the ripples bunch it
#define THROWN
float thrown(vec3 p, vec3 n, vec3 s, float px){
  if(p.y<-639.||s.y<.02||p.z>-1.) return 0.; vec3 m=vec3(s.x,-s.y,s.z); float c=dot(n,m); if(c<=0.) return 0.;
  float t=(p.y+654.)/s.y; vec3 q=p+m*t; if(q.z>-90.||q.z<-2200.) return 0.;
  float in_=smoothstep(210.,250.,q.x)*smoothstep(1230.,1190.,q.x)*smoothstep(-90.,-140.,q.z); if(in_<=0.) return 0.;
  // two drifting nets of light, one through the other, softer the further they have travelled
  vec3 a=ripple(q.xz*.62,uTime*.8), b=ripple(q.xz*.94+300.,uTime); float soft=mix(.16,.34,smoothstep(150.,1100.,t));
  float w=smoothstep(soft,0.,abs(a.z*1.5+b.z*.35))*.95+smoothstep(soft,0.,abs(b.z*1.5-a.z*.4))*.6+.10;
  return in_*c*w*sunAt(vec3(q.x,-653.,q.z),vec3(0,1,0),s,px)*(.10+.62*pow(1.-s.y,5.))*exp(-t*.00045);
}`;
