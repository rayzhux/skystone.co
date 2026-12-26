// The open wall between the rooms: everything on the page that is not cut away.
import { program, mesh } from './gl.js';
import { VIEW, FILM, STONE, SHADE } from './glsl.js';

const VS = /* glsl */`
${VIEW}
in vec3 aPos; out vec2 vPg; void main(){ vPg=aPos.xy; gl_Position=uVP*vec4(aPos,1.); }`;
const FS = /* glsl */`
${VIEW}${FILM}${STONE}${SHADE}
in vec2 vPg; out vec4 o; uniform vec3 uBase[6];
void main(){
  float px=length(fwidth(vPg))*.7; Stone st=stoneAt(vec2(vPg.x,-vPg.y),uBase[0],.15); courses(vPg,px,st);
  vec3 p=vec3(vPg,0.), m=tilt(vec3(0,0,1),p,vec2(vPg.x,-vPg.y),st.slope);
  vec3 e=(uSkyC*.5763+uGndC*.5)*(1.+m.y*.35)+uSunC*max(dot(m,uSun),0.)*smoothstep(0.,.05,uSun.z);
  o=vec4(film(st.albedo*e),1.);
}`;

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
  const prog = program(gl, VS, FS); let body = null;
  return {
    ready: () => prog.ready(),
    build(big, holes) {
      body?.free(); const pos = [], idx = [];
      cutOut(big, holes).forEach(([a, b, c, d]) => { const n = pos.length / 3; pos.push(a, -b, 0, c, -b, 0, c, -d, 0, a, -d, 0); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); });
      body = mesh(gl, { pos: Float32Array.from(pos), idx });
    },
    draw(frame) { const u = prog.use(); frame.uniforms(u); gl.uniform3fv(u.uBase, frame.base); body?.draw(); },
  };
}
