// Words cut into the wall. The page's own text is measured letter by letter, turned into a distance field, and drawn
// as V-shaped cuts, painted dark as stone carvers do, and lit by the same sun as everything else.
import { program, texture, bind } from './gl.js';
import { measure } from './shapes.js';
import { VIEW, FILM, STONE, SHADE } from './glsl.js';

const VS = /* glsl */`
${VIEW}
uniform vec4 uRect; out vec2 vPg; void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); vPg=vec2(uRect.x+c.x*uRect.z,uRect.y-c.y*uRect.w); gl_Position=uVP*vec4(vPg,0.,1.); }`;
const FS = /* glsl */`
${VIEW}${FILM}${STONE}${SHADE}
in vec2 vPg; out vec4 o; uniform vec4 uRect; uniform sampler2D uShape; uniform vec3 uInk[2]; uniform float uShow, uSteep;
vec2 look(vec2 p){ return texture(uShape,vec2(p.x-uRect.x,uRect.y-p.y)/uRect.zw).rg; }
void main(){
  float px=length(fwidth(vPg))*.7; vec2 c=look(vPg); float d=c.r, a=clamp(d/px+.5,0.,1.)*uShow; if(a<=.003) discard;
  float e=max(.45,px*.6); vec2 g=vec2(look(vPg+vec2(e,0)).r-look(vPg-vec2(e,0)).r,look(vPg+vec2(0,e)).r-look(vPg-vec2(0,e)).r)/(2.*e);
  vec3 n=normalize(vec3(g*uSteep,1.)); float deep=uSteep*max(d,0.), v=0.;
  if(uSun.z>.01){   // walk up the ray until it leaves the cut: does the far lip stand in the way?
    vec2 s=uSun.xy/uSun.z*deep; v=1.;
    for(int i=1;i<=8;i++){ float f=float(i)/8.; v=min(v,clamp((uSteep*look(vPg+s*f).r-deep*(1.-f))/(.30+.05*deep)+1.,0.,1.)); } }
  float open=1./(1.+deep*.045); vec3 ink=mix(uInk[0],uInk[1],step(.5,c.g))*(1.+(texture(uGrain,vPg/512.).r-.5)*.5);
  vec3 light=(uSkyC*(.5763+.40*n.y)+uGndC*(.5-.40*n.y))*open+uSunC*max(dot(n,uSun),0.)*v*dawn(vPg.y)*wing(vec3(vPg,0.),px);
  o=vec4(film(ink*light),a);
}`;

// where every letter stands on the page, straight from the browser's own layout
function lettersOf(el, ox, oy) {
  const out = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let node; (node = walk.nextNode());) {
    const p = node.parentElement; if (p.closest('.sr-only')) continue;
    const st = getComputedStyle(p), font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`, second = !!p.closest('em');
    let i = 0;
    for (const ch of node.data) {
      const n = ch.length;
      if (ch.trim()) { range.setStart(node, i); range.setEnd(node, i + n); const r = range.getBoundingClientRect(); if (r.width) out.push({ ch: st.textTransform === 'uppercase' ? ch.toUpperCase() : ch, x: r.left - ox, y: r.top - oy, w: r.width, h: r.height, font, second }); }
      i += n;
    }
  }
  return out;
}

export function makeCarver(gl) {
  const prog = program(gl, VS, FS);
  return {
    ready: () => prog.ready(),
    // el's text as a cut: rect is [x, y, w, h] on the page, off is where it starts inside el
    async cut(el) {
      const b = el.getBoundingClientRect(), size = parseFloat(getComputedStyle(el).fontSize), pad = Math.ceil(size * .22), letters = lettersOf(el, b.left, b.top); if (!letters.length) return null;
      const x0 = Math.floor(Math.min(...letters.map((l) => l.x))) - pad, y0 = -pad, w = Math.ceil(Math.max(...letters.map((l) => l.x + l.w))) + pad - x0, h = Math.ceil(b.height) + pad * 2;
      letters.forEach((l) => { l.x -= x0; l.y -= y0; });
      const k = Math.min(size > 90 ? 1.75 : size > 50 ? 2.25 : 3, 4000 / w, 4000 / h), W = Math.round(w * k), H = Math.round(h * k);
      const up = {}, write = (x, only) => {
        x.scale(k, k); x.fontKerning = 'none'; if ('fontVariantLigatures' in x) x.fontVariantLigatures = 'none'; x.lineWidth = 3; x.lineJoin = 'round';
        for (const l of letters) if (!only || l.second) { x.font = l.font; up[l.font] ??= x.measureText('H').fontBoundingBoxAscent; x.fillText(l.ch, l.x, l.y + up[l.font]); if (only) x.strokeText(l.ch, l.x, l.y + up[l.font]); }
      };
      const dist = await measure(W, H, write), both = new Float32Array(W * H * 2); for (let i = 0; i < W * H; i++) both[i * 2] = dist[i] / k;
      if (letters.some((l) => l.second)) {   // the second clause is painted in its own colour
        const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); write(x, true);
        const d = x.getImageData(0, 0, W, H).data; for (let i = 0; i < W * H; i++) both[i * 2 + 1] = d[i * 4 + 3] ? 1 : 0;
      }
      return { off: [x0, y0], rect: [b.left + scrollX + x0, b.top + scrollY + y0, w, h], tex: texture(gl, { w: W, h: H, internal: gl.RG16F, format: gl.RG, type: gl.FLOAT, data: both }), size, free() { gl.deleteTexture(this.tex.t); } };
    },
    draw(frame, cuts) {
      if (!cuts.length) return; const u = prog.use(); frame.uniforms(u);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null);
      for (const c of cuts) {
        gl.uniform4f(u.uRect, c.rect[0], -c.rect[1], c.rect[2], c.rect[3]); gl.uniform3fv(u.uInk, c.ink); gl.uniform1f(u.uShow, c.show ?? 1); gl.uniform1f(u.uSteep, 1.15);
        bind(gl, 2, c.tex, u.uShape); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
    },
  };
}
