// The slabs. Each is a flat, polished sheet of stone, seen straight on, with a little thickness that shows on the
// side towards the middle of the screen. One draw call for all the faces, one each for the two kinds of side, and one
// tiny picture of every slab for the floor to be lit by.
import { startProgram } from './gl.js';
import { AGATE } from './agate.js';
import { MOVED } from './fluid.js';

export const STRIDE = 16;           // floats for each slab: see the four inputs below
export const MOST = 24;             // slabs on the screen at once
export const GLASS = [64, 128];     // the size of the tiny pictures
export const AWAY = 2200;           // how far off the eye is, in CSS px

const VS = `#version 300 es
layout(location=0) in vec4 aRect;    // x, y, width, height in CSS px, y down, from the top left of the canvas
layout(location=1) in vec4 aWall;    // where the top left corner is in the wall; wall units per px; how far it is turned
layout(location=2) in vec4 aForm;    // figure to start from, figure to become, how far along, extra light behind it
layout(location=3) in vec4 aLight;   // where the light is, in wall units; how present the slab is; how far gold has run, or how high the light may come
uniform vec2 uView;                  // the canvas in CSS px
uniform vec2 uMiddle;                // the middle of the screen, on the canvas: the eye is straight in front of it
uniform int uPart;                   // 0 face, 1 upright side, 2 level side, 3 picture for the floor
out vec2 vL;                         // place on the slab, CSS px from its top left
out float vIn;                       // on a side: 0 at the face, 1 at the back
flat out float vShow;                // on a side: how much of it can be seen from here, CSS px
flat out vec4 vRect, vWall, vForm, vLight;
const float AWAY = ${AWAY}., THICK = 47.;                     // how far off the eye is, and how thick the stone, in CSS px
void main(){
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1), size = aRect.zw, mid = aRect.xy + size * .5;
  vRect = aRect; vWall = aWall; vForm = aForm; vLight = aLight;
  vIn = vShow = 0.;
  if (uPart == 3) {
    vL = vec2(q.x, 1. - q.y) * size;
    gl_Position = vec4(q * 2. - 1., 0., 1.);
    return;
  }
  float c = cos(aWall.w), s = sin(aWall.w);
  if (uPart == 0) {                                         // a little over, so the edge can be softened
    vec2 over = vec2(1.5 / max(c, .3), 1.5);
    vL = q * (size + 2. * over) - over;
  } else {
    float to = c * (uMiddle.x - mid.x) - s * AWAY;          // which of its sides can be seen from here, if any
    vec2 e = uPart == 1 ? vec2(step(0., to), q.y) : vec2(q.y, step(mid.y, uMiddle.y));
    vShow = (uPart == 1 ? abs(to) - size.x * .5 : abs(uMiddle.y - mid.y) - size.y * .5) * THICK / AWAY;
    float over = q.y * 3. - 1.5, under = (1. - q.x) * 1.2;  // it starts a pixel under the face: nothing shines through the joint
    vL = e * size + (uPart == 1 ? vec2((1. - 2. * e.x) * under / max(c, .3), over) : vec2(over, (1. - 2. * e.y) * under));
    vIn = q.x * 1.2;
    if (vShow <= 0.) { gl_Position = vec4(-9., -9., 0., 1.); return; }
  }
  vec3 l = vec3(vL - size * .5, -THICK * vIn);              // from its middle: right, down, towards you
  float w = 1. - (l.z * c - l.x * s) / AWAY;
  vec2 p = uMiddle * w + mid + vec2(l.x * c + l.z * s, l.y) - uMiddle;
  gl_Position = vec4((p / uView * 2. - w) * vec2(1., -1.), 0., w);
}`;

const FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;            // phones would read at half precision, and the thin gold lines would tremble
in vec2 vL;
in float vIn;
flat in float vShow;
flat in vec4 vRect, vWall, vForm, vLight;
out vec4 o;
uniform vec2 uView, uMiddle;
uniform float uTall;                  // the height of the screen, CSS px
uniform float uRoom;                  // how bright the room is that the polish reflects
uniform int uPart;
uniform float uGive;                  // 0 when nothing is pushing the stone about
${AGATE}
${MOVED}
vec3 srgb(vec3 c){ c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float pane(float x, float a, float b, float s){ return smoothstep(a - s, a + s, x) * (1. - smoothstep(b - s, b + s, x)); }

void main(){
  vec2 px = vRect.xy + vL, at = vL;
  if (uGive > 0.) at += moved(vec2(px.x / uView.x, 1. - px.y / uView.y)) * vec2(uView.y, -uView.y);
  vec2 P = vWall.xy + vec2(at.x, -at.y) * vWall.z, d = P - vLight.xy;
  float L = depth(P, at);
  vec2 g = vec2(dFdx(L), dFdy(L));               // change in depth from one device pixel to the next
  if (uPart == 3) { o = vec4(stone(L, g, P, d, 0.), 1.); return; }
  if (uPart > 0) {                               // a side: the same layers, running back into the stone
    vec3 c = stone(L, g, P, d, 0.);
    float lit = uPart == 2 ? (vRect.y + vRect.w * .5 > uMiddle.y ? 1.25 : .50) : .74;
    vec2 far = uPart == 1 ? vec2(min(vL.y, vRect.w - vL.y), vL.y) : vec2(min(vL.x, vRect.z - vL.x), vL.x);
    float edge = min(far.x / max(fwidth(far.y), 1e-4), (1. - vIn) / max(fwidth(vIn), 1e-5));
    o = vec4(srgb(c * lit * (1. - .30 * vIn) + .035 * lit), 1.) * clamp(edge + .5, 0., 1.) * clamp(vShow * 1.2 - .4, 0., 1.) * vLight.z;
    return;
  }
  vec3 c = stone(L, g, P, d, 1.);

  // the polish: two tall windows of the room, a little bent by the stone, that slide as you or the slab move
  vec2 s = (px - uMiddle) / uTall;
  vec4 bend = swell(P * vec2(.34, .22) + 2.);
  float rx = s.x + s.y * .30 + uLean.x * .16 + bend.x * .10 + vWall.w * 1.5, ry = s.y + uLean.y * .10 + bend.y * .08;
  float sheet = pane(rx, -.10, .13, .004) + pane(rx, .145, .24, .004) + .6 * pane(rx, .62, .80, .010) + .6 * pane(rx, -.72, -.60, .010);
  sheet *= (1. - smoothstep(-.35, .55, ry)) * (vForm.x > 6.5 ? .45 : 1.) * (1. + 5. * abs(sin(vWall.w)));      // more, the more it is turned
  float y = dot(c, vec3(.2126, .7152, .0722));
  c += (vec3(.021, .023, .026) * sheet * uRoom + .006) * (1. - .75 * smoothstep(.2, .8, y));

  // the arris: every edge is eased, and catches the light
  vec2 e = min(vL, vRect.zw - vL);
  float thin = .8 + 1.4 * min(1., abs(vWall.w) * 5.), top = exp(-vL.y / thin), foot = exp(-(vRect.w - vL.y) / 1.1), sides = exp(-e.x / thin);
  c += (c * .9 + .10) * (top * .9 + sides * .28);
  c *= 1. - .35 * foot;

  vec2 soft = e / max(fwidth(vL), 1e-4);
  float a = clamp(min(soft.x, soft.y) + .5, 0., 1.) * vLight.z;
  o = vec4(srgb(c) + (hash(gl_FragCoord.xy) - .5) / 255., 1.) * a;
}`;

export function createSlabs(gl) {
  const started = startProgram(gl, VS, FS, 'slab');     // the big one: some drivers take a while over it
  let prog = null;
  const vao = gl.createVertexArray(), buf = gl.createBuffer();
  const point = (first) => {
    for (let i = 0; i < 4; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, (first * STRIDE + i * 4) * 4);
  };
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, MOST * STRIDE * 4, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
  point(0);
  gl.bindVertexArray(null);

  // one tiny picture for each slab, for the light it throws
  const glass = gl.createTexture(), levels = Math.floor(Math.log2(GLASS[1])) + 1;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, glass);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA16F, GLASS[0], GLASS[1], MOST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer();

  return {
    glass,
    /** Has the driver finished with the program? Where it can work on the side, the page never waits for it. */
    ready: () => !!prog || (started.ready() && !!(prog = started.finish())),
    /** Hand over this frame's slabs, and take the tiny pictures. */
    begin(uniforms, data, count) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * STRIDE);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(vao);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, ...GLASS);
      prog.use().setAll(uniforms).set('uPart', 3);
      for (let i = 0; i < count; i++) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, glass, 0, i);
        point(i);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
      }
      point(0);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, glass);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    },
    /** Draw them on the screen, sides first. While any of them is turned they go one by one, as they may overlap. */
    draw(uniforms, count, turned = false) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      prog.use().setAll(uniforms);
      for (let i = 0; i < (turned ? count : 1); i++) {
        if (turned) point(i);
        for (const part of [1, 2, 0]) { prog.set('uPart', part); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, turned ? 1 : count); }
      }
      if (turned) point(0);
      gl.bindVertexArray(null);
    },
  };
}
