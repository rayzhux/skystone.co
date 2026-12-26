// The building behind the page. One canvas, glued to the page, draws the stone wall that the words stand on,
// the rooms cut into it, and the sunlight on both. Scrolling moves the sun.
import { context, program, texture, bind, fullscreen, FULL } from './gl.js';
import { VIEW, SKY, FILM } from './glsl.js';
import { lightAt, clockAt } from './sun.js';
import { limestone } from './stone.js';
import { loadRoom } from './room.js';
import { makeWall } from './wall.js';
import { makeWater } from './water.js';
import { measure, ringPath } from './shapes.js';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector('.building'), gl = context(canvas);
const BASE = new URL('../light/', import.meta.url).href;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

const S = { vw: 0, vh: 0, H: 0, m: 0, dpr: 1, doc: 0, t: +(q.get('t') || 8.3), eye: [0, 0], rooms: [], wallTop: 0 };

const skyProg = program(gl, `${VIEW} out vec2 vPg; uniform vec4 uWin; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vPg=mix(uWin.xy,uWin.zw,p); gl_Position=vec4(p*2.-1.,1.,1.); }`,
  `${VIEW}${SKY}${FILM} in vec2 vPg; out vec4 o; uniform float uFlip; void main(){ vec3 d=normalize(vec3(vPg,0.)-uEye); o=vec4(film(skyColour(vec3(d.x,uFlip>.5?abs(d.y):d.y,-d.z))),1.); }`);
const grain = limestone(gl, +(q.get('tex') || 2048)), wall = makeWall(gl), water = makeWater(gl);

async function nameShape(g, d) {
  const k = 1.5, w = Math.round(d.w * k), h = Math.round(d.h * k);
  const [cut, up] = await Promise.all([d.cut, d.up].map((r) => measure(w, h, (x) => x.fill(ringPath(r, k / 10), 'evenodd'))));
  const both = new Float32Array(w * h * 2); for (let i = 0; i < w * h; i++) { both[i * 2] = cut[i] / k; both[i * 2 + 1] = -up[i] / k; }
  const t = texture(g, { w, h, internal: g.RG16F, format: g.RG, type: g.FLOAT, data: both });
  return (gl_, u) => { bind(gl_, 2, t, u.uShape); gl_.uniform2f(u.uShapeSize, d.w, d.h); gl_.uniform2f(u.uDepth, d.H, d.T); };
}

function measurePage() {
  S.vw = document.documentElement.clientWidth; S.vh = innerHeight; S.doc = document.documentElement.scrollHeight;
  S.m = Math.round(S.vh * .22); S.H = S.vh + 2 * S.m;
  S.dpr = +(q.get('dpr') || Math.min(devicePixelRatio || 1, 2));
  canvas.width = Math.round(S.vw * S.dpr); canvas.height = Math.round(S.H * S.dpr); canvas.style.height = `${S.H}px`;
  const top = document.querySelector('[data-wall-top]'); S.wallTop = top ? top.getBoundingClientRect().top + scrollY : 0;
  S.rooms.forEach((r) => { const b = r.el.getBoundingClientRect(); r.box = [b.left, b.top + scrollY, b.right, b.bottom + scrollY]; r.s = b.width / r.room.w; r.box[3] = r.box[1] + r.room.h * r.s; });
  wall.build([-10, S.wallTop, S.vw + 10, S.doc + 400], S.rooms.map((r) => r.box));
}

function frame() {
  const L = lightAt(S.t), sy = scrollY, top = Math.round(clamp(sy - S.m, 0, Math.max(0, S.doc - S.H)));
  const D = 1.18 * Math.max(S.vw, S.vh * 1.05), eye = [S.vw / 2 + S.eye[0], -(sy + S.vh / 2) + S.eye[1], D];
  const l = -eye[0], r = S.vw - eye[0], b = -(top + S.H) - eye[1], t = -top - eye[1], n = 120, f = D + 9000;
  const P = [2 * D / (r - l), 0, 0, 0, 0, 2 * D / (t - b), 0, 0, (r + l) / (r - l), (t + b) / (t - b), -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0];
  const vp = P.slice(); for (let i = 0; i < 4; i++) vp[12 + i] = -P[i] * eye[0] - P[4 + i] * eye[1] - P[8 + i] * eye[2] + P[12 + i];
  const fr = {
    base: [.775, .735, .665, .90, .34, .085, .62, .585, .525, .32, .20, .105, .035, .037, .045, .835, .800, .735],
    uniforms(u) {
      gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uSun, L.dir); gl.uniform3fv(u.uSunC, L.sun); gl.uniform3fv(u.uSkyC, L.sky); gl.uniform3fv(u.uGndC, L.gnd);
      gl.uniform1f(u.uExposure, L.exposure); gl.uniform1f(u.uDpr, S.dpr); gl.uniform1f(u.uTime, S.clock || 0); if (u.uBlock) gl.uniform2f(u.uBlock, S.vw / Math.max(2, Math.round(S.vw / 300)), Math.max(300, S.vw / 6)); if (u.uGrain) bind(gl, 0, grain.tex, u.uGrain);
    },
  };
  const seen = S.rooms.filter((r2) => r2.box[3] > top - 200 && r2.box[1] < top + S.H + 200);
  seen.forEach((r2) => r2.room.prepare(L));
  const sky = (flip) => { const u = skyProg.use(); fr.uniforms(u); gl.uniform3fv(u.uLow, L.low); gl.uniform3fv(u.uHigh, L.high); gl.uniform4f(u.uWin, 0, -(top + S.H), S.vw, -top); gl.uniform1f(u.uFlip, flip); fullscreen(gl); };
  const pool = seen.find((r2) => r2.room.d.water);
  if (pool) water.reflect(canvas.width, canvas.height, () => { pool.room.draw(fr, pool.box[0], -pool.box[1], pool.s, 1); sky(1); });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
  wall.draw(fr);
  seen.forEach((r2) => {   // a room is only ever seen through its own opening
    if (r2.free) return r2.room.draw(fr, r2.box[0], -r2.box[1], r2.s);
    const x0 = Math.floor(r2.box[0] * S.dpr) - 1, x1 = Math.ceil(r2.box[2] * S.dpr) + 1, y1 = Math.ceil((top + S.H - r2.box[1]) * S.dpr) + 1, y0 = Math.floor((top + S.H - r2.box[3]) * S.dpr) - 1;
    gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.max(x0, 0), y0, x1 - Math.max(x0, 0), y1 - y0); r2.room.draw(fr, r2.box[0], -r2.box[1], r2.s); if (r2 === pool) water.draw(fr, r2); gl.disable(gl.SCISSOR_TEST);
  });
  sky(0);
  canvas.style.transform = `translate3d(0,${top}px,0)`;
}

async function boot() {
  const els = [...document.querySelectorAll('[data-room]')].filter((e) => e.offsetParent !== null);
  S.rooms = await Promise.all(els.map(async (el) => ({ el, free: el.dataset.light === 'name', room: await loadRoom(gl, BASE, el.dataset.room, el.dataset.light || el.dataset.room, el.dataset.light === 'name' ? nameShape : null) })));
  grain.make(); measurePage(); frame();
  window.__b = { S, frame, measurePage, gl };
  document.documentElement.classList.add('built');
}
boot().catch((e) => { console.error(e); document.documentElement.dataset.error = String(e.message || e); });
