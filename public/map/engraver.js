// The engraver. It keeps the landscapes, mixes the two that are wanted, and draws them as lines.
//
//   const e = new Engraver(gl, { size: 1024, mesh: 512 });
//   e.addLand('coast', { layers, lines });        heights from land.js
//   e.define('coast', { kind: 'land', land: 'coast', … });
//   e.draw({ a: 'coast', b: 'calm', t: 0.4, view, look, … });
//
// Everything it needs for a frame is in the one argument to draw(); it remembers nothing between frames except
// the last mixture, so that a still page costs nothing to keep.
import { program, texture, sheet, bind } from './gl.js';
import * as S from './shaders.js';
import { camera, clamp, direction, mix } from './camera.js';
import { DUBAI } from './sky.js';

const RAD = Math.PI / 180, NONE = [0, 0, 0, 0], FRONT = [0, 1, 0.8, 0.35];
/** Where a land is put: its centre, the bearing it is to be read from, and its size. */
const at = ({ put: [x, y, az, size] = [0, 0, 0, 1] }) => [x, y, Math.cos(az * RAD) / size, -Math.sin(az * RAD) / size];
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export const colour = (c) => (typeof c === 'string' ? hex(c) : c);

export class Engraver {
  constructor(gl, { size, mesh }) {
    Object.assign(this, { gl, size, lands: {}, fields: {}, recipes: {}, last: null });
    this.programs = {
      field: program(gl, 'field', S.FULL_VS, S.FIELD_FS), mix: program(gl, 'mix', S.FULL_VS, S.MIX_FS),
      land: program(gl, 'land', S.LAND_VS, S.LAND_FS), sky: program(gl, 'sky', S.SKY_VS, S.SKY_FS),
      trail: program(gl, 'trail', S.TRAIL_VS, S.TRAIL_FS), star: program(gl, 'star', S.STAR_VS, S.STAR_FS),
      figure: program(gl, 'figure', S.FIGURE_VS, S.FIGURE_FS), wadi: program(gl, 'wadi', S.WADI_VS, S.WADI_FS),
      edge: program(gl, 'edge', S.FULL_VS, S.EDGE_FS),
    };
    this.mixed = sheet(gl, size, gl.MIRRORED_REPEAT);
    this.empty = gl.createVertexArray();
    // what a landscape that needs no land is drawn over
    const flat = () => texture(gl, { size: 1, internal: gl.RG32F, format: gl.RG, type: gl.FLOAT, data: new Float32Array(2), filter: gl.NEAREST });
    this.flat = { heights: flat(), soft: flat() };
    this.mesh = this.grid(mesh);
    this.section = this.ribbons([Array.from({ length: 1201 }, (_, i) => [0, (i - 600) / 200, 1, 0.3])]);
  }

  /** A grid over the picture, one step per `n`-th of it, with a looser border that runs out to the horizon. */
  grid(n) {
    const gl = this.gl, line = [-40, -18, -9, -5, -3.6], skirt = Math.round(n / 5);
    for (let i = 0; i < skirt; i++) line.push(-3 + (2 * i) / skirt);
    const half = line.slice().reverse().map((v) => -v), all = line.concat(Array.from({ length: n + 1 }, (_, i) => -1 + (2 * i) / n), half), m = all.length;
    const at = new Float32Array(m * m * 2), index = new Uint32Array((m - 1) * (m - 1) * 6);
    for (let j = 0, k = 0; j < m; j++) for (let i = 0; i < m; i++) { at[k++] = all[i]; at[k++] = all[j]; }
    for (let j = 0, k = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i; index[k++] = a; index[k++] = a + 1; index[k++] = a + m; index[k++] = a + 1; index[k++] = a + m + 1; index[k++] = a + m; }
    const vao = gl.createVertexArray();
    const points = gl.createBuffer(), corners = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, points); gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, corners); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { n, vao, count: index.length, buffers: [points, corners] };
  }
  /** Half as many steps each way, for a machine that finds the full grid heavy. The lines stay as fine: only the land's outline is simpler. */
  coarser() {
    const { gl, mesh: { n, vao, buffers } } = this;
    this.mesh = this.grid(n >> 1);
    gl.deleteVertexArray(vao); buffers.forEach((b) => gl.deleteBuffer(b));
  }

  /** Whether the graphics driver has finished with the shaders; until then drawing would hold the page up. */
  get compiled() { return (this.linked ||= Object.values(this.programs).every((p) => p.done())); }

  // -------------------------------------------------------------- what it knows
  addLand(name, { layers: [height, shore], lines, size = this.size }) {
    const gl = this.gl, both = new Float32Array(size * size * 2);
    for (let i = 0; i < size * size; i++) { both[i * 2] = height[i]; both[i * 2 + 1] = shore ? shore[i] : 0; }
    const heights = texture(gl, { size, internal: gl.RG32F, format: gl.RG, type: gl.FLOAT, data: both, filter: gl.NEAREST });
    const soft = texture(gl, { size, internal: gl.R16F, format: gl.RED, type: gl.FLOAT, data: height, min: gl.LINEAR_MIPMAP_LINEAR });
    gl.generateMipmap(gl.TEXTURE_2D);
    this.lands[name] = { heights, soft, size, wadis: lines ? this.wadis(lines) : null };
  }
  define(name, recipe) { this.recipes[name] = recipe; }
  has(name) { const r = this.recipes[name]; return !!r && (!r.land || !!this.lands[r.land]); }

  /** The pair of pictures for a landscape, made the first time it is asked for. */
  field(name) {
    if (this.fields[name]) return this.fields[name];
    const gl = this.gl, r = this.recipes[name], land = this.lands[r.land] || this.flat, out = sheet(gl, this.size, gl.MIRRORED_REPEAT), p = this.programs.field;
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo); gl.viewport(0, 0, this.size, this.size); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    p.use(); bind(gl, [land.heights, land.soft]);
    p.set({ uLand: 0, uSoft: 1, uKind: S.KIND[r.kind], uSize: this.size, uUp: r.up || 0, uEvery: r.every || 1, uShore: r.shore || 0, uMargin: r.margin || 0, uRule: r.rule || NONE, uSea: r.sea || NONE, uAt: at(r) });
    this.fill();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return (this.fields[name] = out);
  }
  fill() { this.gl.bindVertexArray(this.empty); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  /** The two landscapes mixed; a landscape on its own is used as it stands. */
  mix(f) {
    const a = this.field(f.a), b = this.field(f.b);
    if (!f.look.wave && (f.t <= 0 || f.t >= 1)) return f.t <= 0 ? a : b;
    const key = `${f.a} ${f.b} ${f.t.toFixed(5)}`;
    if (!f.look.wave && this.last === key) return this.mixed;
    const gl = this.gl, p = this.programs.mix;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.mixed.fbo); gl.viewport(0, 0, this.size, this.size); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    p.use(); bind(gl, [...a.tex, ...b.tex]);
    p.set({ uA0: 0, uA1: 1, uB0: 2, uB1: 3, uT: f.t, uSize: this.size, uTime: f.time, uWave: f.look.wave || 0, uFront: f.front || FRONT });
    this.fill();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.last = f.look.wave ? null : key;
    return this.mixed;
  }

  /** The wadis of a land file: points as x, y, distance from the mouth, and share of the water. */
  wadis(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset), count = v.getUint16(0, true), lines = [];
    for (let l = 0, o = 4 + count * 2; l < count; l++) {
      const p = [];
      for (let i = v.getUint16(4 + l * 2, true); i > 0; i--, o += 6) p.push([v.getUint16(o, true) / 32767.5 - 1, 1 - v.getUint16(o + 2, true) / 32767.5, v.getUint8(o + 4) / 255, v.getUint8(o + 5) / 255]);
      lines.push(p);
    }
    return this.ribbons(lines);
  }

  /** Lines as thin ribbons that lie on the land. */
  ribbons(lines) {
    const gl = this.gl, at = new Float32Array(lines.reduce((sum, p) => sum + p.length, 0) * 2 * 7), index = [];
    let k = 0, n = 0;
    for (const p of lines) {
      const len = p.length;
      for (let i = 0; i < len; i++) {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(len - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        // widths grow evenly along a line, so that one stream runs into the next without a step
        for (const side of [-1, 1]) { at.set([p[i][0], p[i][1], (b[0] - a[0]) / d, (b[1] - a[1]) / d, side, p[i][2], p[i][3]], k); k += 7; }
        if (i) index.push(n - 2, n - 1, n, n - 1, n + 1, n);
        n += 2;
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: index.length };
  }

  addStars({ stars, joins }, most) {
    const gl = this.gl, make = (data, set) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); set(); gl.bindVertexArray(null); return vao; };
    const each = (div) => () => { gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(0, div); };
    this.heavens = {
      count: Math.min(most, stars.length / 4), points: make(stars, each(0)), trails: make(stars, each(1)), joins: joins.length / 5,
      figures: make(joins, () => { for (const [i, n, at] of [[0, 4, 0], [1, 1, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 20, at); gl.vertexAttribDivisor(i, 1); } }),
    };
  }

  // -------------------------------------------------------------- a frame
  /** What every pass needs to know about the screen and the words on it. */
  screen(f) {
    const { width, height } = this.gl.canvas, quiet = new Float32Array(S.QUIET * 4), softness = new Float32Array(S.QUIET), island = new Float32Array(S.QUIET);
    (f.quiet || []).slice(0, S.QUIET).forEach((q, i) => { quiet.set(q.slice(0, 4), i * 4); softness[i] = q[4]; island[i] = q[5] || 0; });
    return { uDpr: f.dpr, uView: [width / f.dpr, height / f.dpr], uQuiet: quiet, uSoftness: softness, uIsland: island, uPart: f.look?.part || [0, 1] };
  }
  /** Draws only between two heights on the screen, in CSS pixels from its top. */
  clip(span, dpr) {
    const gl = this.gl;
    if (!span) { gl.disable(gl.SCISSOR_TEST); return; }
    const { width, height } = gl.canvas, top = Math.round(clamp(span[0] * dpr, 0, height)), end = Math.round(clamp(span[1] * dpr, 0, height));
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, height - end, width, Math.max(0, end - top));
  }

  draw(f) {
    const gl = this.gl, L = f.look, { width, height } = gl.canvas, cam = camera(f.view, width / height), screen = this.screen(f);
    const pair = this.mix(f), c = (k) => colour(L[k]), light = direction(L.light[0], L.light[1]), A = this.recipes[f.a], B = this.recipes[f.b];
    gl.viewport(0, 0, width, height); this.clip(f.clip, f.dpr);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    const far = c('far'); gl.clearColor(far[0], far[1], far[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const land = this.programs.land;
    land.use(); bind(gl, pair.tex);
    land.set({
      ...screen, uLines: 0, uRelief: 1, uCamera: cam.matrix, uEye: cam.eye, uTime: f.time, uRise: f.rise ?? 1, uLight: light, uWeight: L.weight, uTone: L.tone,
      uT: f.t, uFront: f.front || FRONT, uKindA: S.KIND[A.kind], uKindB: S.KIND[B.kind], uRuleA: A.rule || NONE, uRuleB: B.rule || NONE, uSeaA: A.sea || NONE, uSeaB: B.sea || NONE, uAtA: at(A), uAtB: at(B),
      uSpacing: [A.shore || 0, B.shore || 0], uTile: [A.tile ? 1 : 0, B.tile ? 1 : 0], uRepeat: mix(A.repeat || 0, B.repeat || 0, clamp(f.t)), uFade: L.fade,
      uLines1: L.lines, uFlow: f.flow || 0, uSwell: L.swell, uPaper: c('paper'), uGround: L.ground ? c('ground') : c('paper'), uInkA: c('inkA'), uInkB: c('inkB'), uInkC: c('inkC'), uShade: c('shade'), uGlow: c('glow'),
      uWater: c('water'), uWaterInk: c('waterInk'), uFar: far, uInkAt: L.inkAt, uHaze: L.haze, uReveal: f.reveal || [999, 999], uTouch: f.touch || [0, 0], uCrowd: L.crowd,
      uGold: [L.gold[0], L.gold[1], L.gold[2], f.glint || 0.6], uGoldInk: c('goldInk'), uGoldLit: c('goldLit'), uHold: L.hold, uGleam: [Math.sin(L.sun[0] * RAD), Math.cos(L.sun[0] * RAD), L.gleam[0], L.gleam[1]],
      uStep: L.step, uSheet: L.sheet, uSheetA: c('sheetA'), uSheetB: c('sheetB'), uPrint: L.print, uForks: FORKS,
    });
    gl.bindVertexArray(this.mesh.vao);
    gl.drawElements(gl.TRIANGLES, this.mesh.count, gl.UNSIGNED_INT, 0);

    const sky = this.programs.sky;
    gl.depthMask(false);
    sky.use();
    sky.set({
      ...screen, uTo: cam.to, uRight: cam.right, uUp3: cam.up, uLens: cam.lens, uSun: direction(L.sun[0], L.sun[1]), uFar: far, uMid: c('mid'), uTop: c('top'), uBelow: [...c('below'), L.solid], uRing: c('ring'), uSunInk: c('sunInk'), uSunLit: c('sunLit'),
      uRings: L.rings, uSkyLook: [L.skyHeight, L.sun[2]],
    });
    this.fill();

    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (L.stars > 0 && this.heavens) this.night(f, cam, screen, c);
    const wadis = L.wadis > 0 && this.lands[L.wadiLand]?.wadis;
    if (wadis || L.sections > 0) {
      const p = this.programs.wadi;
      p.use(); bind(gl, pair.tex);
      p.set({ ...screen, uRelief: 1, uCamera: cam.matrix, uRise: f.rise ?? 1, uTime: f.time, uGlint: f.glint || 0.6, uGoldInk: c('goldInk'), uGoldLit: c('goldLit') });
      if (wadis) {
        p.set({ uMove: [0, 0], uWide: L.wadiWide, uStrength: L.wadis, uRun: L.wadiRun });
        gl.bindVertexArray(wadis.vao); gl.drawElements(gl.TRIANGLES, wadis.count, gl.UNSIGNED_INT, 0);
      }
      // the section lines: solid where they can be seen, and faint where a nearer ridge hides them
      gl.bindVertexArray(this.section.vao);
      L.sectionAt.forEach((x, i) => {
        const v = clamp(L.sections - i);
        if (v <= 0) return;
        for (const [test, much] of [[gl.LEQUAL, 1], [gl.GREATER, 0.22]]) {
          gl.depthFunc(test);
          p.set({ uMove: [x, 0], uWide: L.sectionWide, uStrength: v * much, uRun: 2 });
          gl.drawElements(gl.TRIANGLES, this.section.count, gl.UNSIGNED_INT, 0);
        }
        gl.depthFunc(gl.LEQUAL);
      });
    }
    gl.disable(gl.BLEND); gl.depthMask(true); gl.bindVertexArray(null); this.clip(null);
    return cam;
  }

  /** The join between two sheets of different colour, laid over what has been drawn: { y, above, below, beside, ink }. */
  edge(f, { y, above, below, beside, ink }) {
    const gl = this.gl, { width, height } = gl.canvas, p = this.programs.edge, L = f.look, span = [y - above, y + below];
    if (span[1] <= 0 || span[0] >= height / f.dpr) return;
    if (this.shot?.w !== width || this.shot?.h !== height) {
      if (this.shot) gl.deleteTexture(this.shot.tex);
      this.shot = { w: width, h: height, tex: texture(gl, { w: width, h: height, internal: gl.RGB8, format: gl.RGB, type: gl.UNSIGNED_BYTE }) };
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.shot.tex);
    const from = Math.floor(clamp(height - span[1] * f.dpr, 0, height)), to = Math.ceil(clamp(height - span[0] * f.dpr, 0, height));
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, from, 0, from, width, to - from);
    this.clip(span, f.dpr); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    p.use();
    p.set({ ...this.screen(f), uShot: 0, uEdge: [y, above, below, beside], uInk: ink, uTime: f.time, uGoldInk: colour(L.goldInk), uGoldLit: colour(L.goldLit) });
    this.fill();
    gl.disable(gl.BLEND); gl.bindVertexArray(null); this.clip(null);
  }

  night(f, cam, screen, c) {
    const gl = this.gl, h = this.heavens, L = f.look, turn = { ...screen, uCamera: cam.matrix, uSidereal: f.sidereal, uLatitude: DUBAI.lat, uTrail: L.trail, uTime: f.time };
    const { trail, star, figure } = this.programs;
    if (L.trail > 0.002) {
      const segments = Math.max(4, Math.min(64, Math.ceil(L.trail * 26)));
      trail.use(); trail.set({ ...turn, uSegments: segments, uStrength: L.stars * L.trails });
      gl.bindVertexArray(h.trails); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, segments * 2 + 2, h.count);
    }
    if (L.figures > 0) {
      figure.use(); figure.set({ ...turn, uDrawn: L.figures, uStrength: L.stars, uGoldInk: c('goldInk'), uGoldLit: c('goldLit') });
      gl.bindVertexArray(h.figures); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, h.joins);
    }
    star.use(); star.set({ ...turn, uStrength: L.stars });
    gl.bindVertexArray(h.points); gl.drawArrays(gl.POINTS, 0, h.count);
  }
}

// where the lines of the finger mark fork: each row is a pair of line-ends, x and y of one and then the other
const FORKS = new Float32Array([
  -0.30, 0.22, -0.02, 0.33,  0.26, 0.10, 0.36, -0.16,  -0.42, -0.10, -0.33, -0.34,  0.12, 0.46, 0.38, 0.40,
  -0.14, -0.30, 0.10, -0.38,  0.44, 0.24, 0.30, 0.02,  -0.10, 0.56, 0.16, 0.62,  -0.22, 0.05, -0.36, 0.40,
]);
