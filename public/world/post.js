// The lens and the print: depth of field, bloom, the anamorphic streak that turns a sun into a horizon, light
// shafts, then one grading pass (tone curve, split tone, fringing, vignette, grain, gate and fades).
import { startProgram, createTarget, FULLSCREEN_VS } from './gl.js';

const HEAD = '#version 300 es\nprecision highp float;\nin vec2 vUv;\n';

const COC_FS = HEAD + `
uniform sampler2D uTex;   // colour, distance
uniform vec3 uLens;       // focus, aperture (half-res pixels), widest disc
out vec4 o;
float coc(float z) { return clamp(uLens.y * (1.0 - uLens.x / max(z, 0.05)), -uLens.z, uLens.z); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 2, hi = textureSize(uTex, 0) - 1;
  vec4 a = texelFetch(uTex, min(p, hi), 0), b = texelFetch(uTex, min(p + ivec2(1, 0), hi), 0);
  vec4 c = texelFetch(uTex, min(p + ivec2(0, 1), hi), 0), d = texelFetch(uTex, min(p + ivec2(1, 1), hi), 0);
  vec4 z = vec4(coc(a.a), coc(b.a), coc(c.a), coc(d.a));
  // the nearest sample decides the focus; bright ones are held back so a single spark does not flicker
  float n = min(min(z.x, z.y), min(z.z, z.w)), f = max(max(z.x, z.y), max(z.z, z.w));
  vec4 w = 1.0 / (1.0 + vec4(max(max(a.r, a.g), a.b), max(max(b.r, b.g), b.b), max(max(c.r, c.g), c.b), max(max(d.r, d.g), d.b)));
  o = vec4((a.rgb * w.x + b.rgb * w.y + c.rgb * w.z + d.rgb * w.w) / dot(w, vec4(1.0)), abs(n) > abs(f) ? n : f);
}`;

const BOKEH_FS = HEAD + `
uniform sampler2D uTex;
uniform float uWide;
out vec4 o;
void main() {
  vec2 px = 1.0 / vec2(textureSize(uTex, 0));
  vec4 c = texture(uTex, vUv);
  float me = abs(c.a), tot = 1.0, near = 0.0;
  vec3 s = c.rgb;
  float r = 0.9, a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
  for (int i = 0; i < TAPS; i++) {
    if (r > uWide) break;
    a += 2.39996323;
    vec4 q = textureLod(uTex, vUv + vec2(cos(a), sin(a)) * px * r, 0.0);
    float z = abs(q.a);
    if (q.a > c.a) z = min(z, me * 2.0);
    float m = smoothstep(r - 0.6, r + 0.6, z);
    s += mix(s / tot, q.rgb, m);
    near += m * step(q.a, -0.6);
    tot += 1.0;
    r += STEP / r;
  }
  o = vec4(s / tot, clamp(max(me - 0.45, near / tot * 3.0), 0.0, 1.0));
}`;

const DOWN_FS = HEAD + `
uniform sampler2D uTex;
uniform float uThreshold;
uniform int uFirst;
out vec4 o;
void main() {
  vec2 t = 1.0 / vec2(textureSize(uTex, 0));
  vec3 a = texture(uTex, vUv).rgb, b = texture(uTex, vUv - t).rgb, c = texture(uTex, vUv + vec2(t.x, -t.y)).rgb;
  vec3 d = texture(uTex, vUv + vec2(-t.x, t.y)).rgb, e = texture(uTex, vUv + t).rgb;
  if (uFirst == 1) {
    // weigh down fireflies, then keep what is brighter than the picture
    vec3 s = vec3(0.0); float w = 0.0;
    #define ADD(x, k) { float g = k / (1.0 + max(max(x.r, x.g), x.b) * 0.25); s += x * g; w += g; }
    ADD(a, 4.0) ADD(b, 1.0) ADD(c, 1.0) ADD(d, 1.0) ADD(e, 1.0)
    s /= w;
    float l = max(max(s.r, s.g), s.b);
    o = vec4(s * smoothstep(uThreshold * 0.6, uThreshold * 1.6, l), 1.0);
  } else o = vec4((a * 4.0 + b + c + d + e) / 8.0, 1.0);
}`;

const UP_FS = HEAD + `
uniform sampler2D uTex;
uniform float uGain;
out vec4 o;
void main() {
  vec2 t = 0.5 / vec2(textureSize(uTex, 0));
  vec3 c = texture(uTex, vUv + vec2(-t.x * 2.0, 0.0)).rgb + texture(uTex, vUv + vec2(t.x * 2.0, 0.0)).rgb;
  c += texture(uTex, vUv + vec2(0.0, t.y * 2.0)).rgb + texture(uTex, vUv - vec2(0.0, t.y * 2.0)).rgb;
  c += (texture(uTex, vUv + t).rgb + texture(uTex, vUv - t).rgb + texture(uTex, vUv + vec2(t.x, -t.y)).rgb + texture(uTex, vUv + vec2(-t.x, t.y)).rgb) * 2.0;
  o = vec4(c / 12.0 * uGain, 1.0);
}`;

// repeated wide horizontal taps: a point of light becomes a line
const STREAK_FS = HEAD + `
uniform sampler2D uTex;
uniform float uStep, uCut;
out vec4 o;
void main() {
  float t = uStep / float(textureSize(uTex, 0).x);
  vec3 c = vec3(0.0);
  float w = 0.0;
  for (int i = -7; i <= 7; i++) {
    float k = exp(-abs(float(i)) * 0.24);
    c += max(texture(uTex, vUv + vec2(float(i) * t, 0.0)).rgb - uCut, 0.0) * k;
    w += k;
  }
  o = vec4(c / w, 1.0);
}`;

// light shafts: a radial blur towards the sun in three passes, long steps and then twice the gaps between them, so that
// even one small glint leaves a smooth beam. The steps are even in proportion, not in length: shorter near the sun
const RAYS_FS = HEAD + `
uniform sampler2D uTex;
uniform vec2 uSunUv;
uniform float uReach;   // the last step lands at exp(-reach) of the way out
uniform int uFill;      // a pass that closes gaps: a rounded window two and a half gaps long, which leaves no ripple
out vec4 o;
void main() {
  vec2 d = vUv - uSunUv;
  vec3 s = vec3(0.0);
  float t = 0.0;
  for (int i = 0; i < 12; i++) {
    float f = exp(-uReach * float(i) / 12.0);
    float k = uFill == 1 ? sin(3.14159 * (float(i) + 0.5) / 12.0) : f * exp(1.83 * (f - 1.0));
    s += texture(uTex, uSunUv + d * f).rgb * k; t += k;
  }
  o = vec4(s / t, 1.0);
}`;

const GRADE_FS = HEAD + `
uniform sampler2D uScene, uSoft, uBloom, uStreak, uRays;
uniform vec4 uSunAt;      // where the sun is in the frame, flare strength, radius of its disc
uniform vec4 uAmt;        // bloom, streak, rays, depth of field
uniform vec4 uLook;       // exposure, contrast, vignette, grain
uniform vec4 uFx;         // fringing, zoom blur, gate (0 a line, 1 open), time
uniform vec4 uFade;       // colour (display), amount
uniform vec3 uShade, uLight, uStreakTint;
uniform float uSat;
uniform vec2 uGateAt;
uniform vec3 uGrad;       // a graduated filter over the foot of the frame: from, to, how much
uniform float uSide;      // and one over its left half
out vec4 o;
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 pick(vec2 uv) {
  vec3 c = texture(uScene, uv).rgb;
  if (uAmt.w > 0.0) { vec4 s = texture(uSoft, uv); c = mix(c, s.rgb, s.a * uAmt.w); }
  return c;
}
void main() {
  vec2 res = vec2(textureSize(uScene, 0)), d = vUv - 0.5;
  vec3 c;
  if (uFx.y > 0.001) {
    c = vec3(0.0);
    float w = 0.0, j = hash12(gl_FragCoord.xy) - 0.5;
    for (int i = 0; i < 9; i++) { float f = (float(i) + j) / 8.0 - 0.5, k = 1.0 - abs(f); c += pick(vUv + d * uFx.y * f) * k; w += k; }
    c /= w;
  } else c = pick(vUv);
  if (uFx.x > 0.0) {
    vec2 k = d * dot(d, d) * uFx.x;
    c.r = pick(vUv - k).r; c.b = pick(vUv + k).b;
  }
  c += texture(uBloom, vUv).rgb * uAmt.x + texture(uStreak, vUv).rgb * uStreakTint * uAmt.y + texture(uRays, vUv).rgb * uAmt.z;
  if (uSunAt.z > 0.0) {
    // an anamorphic flare, as strong as the part of the sun that nothing covers
    float seen = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7854, r = uSunAt.w * (i % 2 == 0 ? 0.8 : 0.35);
      seen += clamp((texture(uScene, uSunAt.xy + vec2(cos(a) * res.y / res.x, sin(a)) * r).a - 420.0) / 480.0, 0.0, 1.0) * 0.125;
    }
    vec2 e = abs(vUv - uSunAt.xy) * vec2(res.x / res.y, 1.0);
    float line = exp(-e.y * 330.0) * exp(-e.x * 2.4) + 0.10 * exp(-e.y * 60.0) * exp(-e.x * 3.4);
    c += uStreakTint * line * seen * uSunAt.z;
  }
  c *= (1.0 - uGrad.z * smoothstep(uGrad.x, uGrad.y, 1.0 - vUv.y)) * (1.0 - uSide * smoothstep(0.55, 0.05, vUv.x));
  // tone curve: mostly per channel, so hot amber rolls through gold to white the way film does
  c = max(c, 0.0) * uLook.x;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 per = 1.0 - exp(-c), hue = c / max(l, 1e-4) * (1.0 - exp(-l));
  c = mix(per, min(hue, 1.0), 0.18);
  l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  c += uShade * (1.0 - smoothstep(0.0, 0.4, l)) + uLight * smoothstep(0.35, 1.0, l) * (1.0 - l);
  vec2 v = d * vec2(min(res.x / res.y, 1.9), 1.0);
  c *= 1.0 - uLook.z * smoothstep(0.32, 1.15, length(v));
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), uLook.y);
  // the gate: the frame opens from a line
  if (uFx.z < 1.0) {
    float y = abs(vUv.y - uGateAt.y), g = uFx.z * uFx.z * 0.75, soft = 0.0015 + 0.05 * uFx.z;
    c *= 1.0 - smoothstep(g, g + soft, y);
  }
  c = mix(c, uFade.rgb, uFade.a);
  float n = hash12(gl_FragCoord.xy + fract(uFx.w * 13.7) * 611.0) + hash12(gl_FragCoord.xy + 71.3 + fract(uFx.w * 7.3) * 397.0) - 1.0;
  o = vec4(c + n * uLook.w * (1.0 - uFade.a * 0.7), 1.0);
}`;

export function startPost(gl, { taps = 34, step = 1.5 } = {}) {
  const T = `#define TAPS ${taps}\n#define STEP ${step.toFixed(2)}\n`;
  return {
    coc: startProgram(gl, FULLSCREEN_VS, COC_FS, 'coc'),
    bokeh: startProgram(gl, FULLSCREEN_VS, BOKEH_FS.replace(HEAD, HEAD + T), 'bokeh'),
    down: startProgram(gl, FULLSCREEN_VS, DOWN_FS, 'bloom-down'),
    up: startProgram(gl, FULLSCREEN_VS, UP_FS, 'bloom-up'),
    streak: startProgram(gl, FULLSCREEN_VS, STREAK_FS, 'streak'),
    rays: startProgram(gl, FULLSCREEN_VS, RAYS_FS, 'rays'),
    grade: startProgram(gl, FULLSCREEN_VS, GRADE_FS, 'grade'),
  };
}

export function createLens(gl, w, h) {
  const half = (n) => Math.max(1, n >> 1);
  const coc = createTarget(gl, half(w), half(h)), soft = createTarget(gl, half(w), half(h));
  const chain = [];
  let cw = w, ch = h;
  for (let i = 0; i < 6; i++) { cw = half(cw); ch = half(ch); chain.push(createTarget(gl, cw, ch)); }
  const sw = Math.max(8, w >> 3), sh = Math.max(8, h >> 2);
  const s0 = createTarget(gl, sw, sh), s1 = createTarget(gl, sw, sh);
  const rays0 = createTarget(gl, Math.max(2, w >> 2), Math.max(2, h >> 2)), rays = createTarget(gl, Math.max(2, w >> 2), Math.max(2, h >> 2));
  const all = [coc, soft, ...chain, s0, s1, rays0, rays];
  return { coc, soft, chain, s0, s1, rays0, rays, dispose() { all.forEach((t) => t.dispose()); } };
}

/** scene: a target holding colour and, in alpha, distance. out: a framebuffer, or null for the canvas. */
export function develop(gl, P, L, scene, look, out, outW, outH, vao) {
  const pass = (prog, target, uniforms) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : out);
    gl.viewport(0, 0, target ? target.width : outW, target ? target.height : outH);
    prog.use().setAll(uniforms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  gl.bindVertexArray(vao);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  const k = scene.height / 1080;
  const dof = look.aperture > 0.05;
  if (dof) {
    const wide = Math.min(look.widest ?? 13, 13) * k;
    pass(P.coc, L.coc, { uTex: scene.tex, uLens: [look.focus, look.aperture * 0.5 * k, wide] });
    pass(P.bokeh, L.soft, { uTex: L.coc.tex, uWide: Math.max(wide, 1) });
  }
  let src = scene;
  L.chain.forEach((t, i) => { pass(P.down, t, { uTex: src.tex, uFirst: i === 0 ? 1 : 0, uThreshold: look.threshold }); src = t; });
  const streak = look.streak > 0.001, rays = look.rays > 0.001 && look.sunUv;
  if (streak) {
    pass(P.streak, L.s0, { uTex: L.chain[1].tex, uStep: 1.6, uCut: look.streakCut ?? 0.5 });
    pass(P.streak, L.s1, { uTex: L.s0.tex, uStep: 5, uCut: 0 });
    pass(P.streak, L.s0, { uTex: L.s1.tex, uStep: 15, uCut: 0 });
  }
  if (rays) {
    const reach = 2.5, gap = 2.5 / 12;
    pass(P.rays, L.rays, { uTex: L.chain[1].tex, uSunUv: look.sunUv, uReach: reach, uFill: 0 });
    pass(P.rays, L.rays0, { uTex: L.rays.tex, uSunUv: look.sunUv, uReach: reach * gap, uFill: 1 });
    pass(P.rays, L.rays, { uTex: L.rays0.tex, uSunUv: look.sunUv, uReach: reach * gap * gap, uFill: 1 });
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  for (let i = L.chain.length - 1; i > 0; i--) pass(P.up, L.chain[i - 1], { uTex: L.chain[i].tex, uGain: 0.78 });
  gl.disable(gl.BLEND);
  pass(P.grade, null, {
    uScene: scene.tex, uSoft: L.soft.tex, uBloom: L.chain[0].tex, uStreak: L.s0.tex, uRays: L.rays.tex,
    uSunAt: look.sunUv ? [...look.sunUv, look.flare || 0, look.sunSize] : [0, 0, 0, 0],
    uAmt: [look.bloom, streak ? look.streak : 0, rays ? look.rays : 0, dof ? 1 : 0],
    uLook: [look.exposure, look.contrast, look.vignette, look.grain],
    uFx: [look.fringe, look.zoom, look.gate, look.time],
    uFade: [...look.fadeCol, look.fade],
    uShade: look.shade, uLight: look.light, uStreakTint: look.streakTint, uSat: look.saturation, uGateAt: look.gateAt || [0.5, 0.5], uGrad: look.grad || [0, 1, 0], uSide: look.side || 0,
  });
}
