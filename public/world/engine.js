// The engine: owns the GL context, every program and target, and turns one scene description (director.js) into one
// frame. It keeps no state between frames, so any moment of the film can be drawn on its own.
import { createContext, createTarget, createMultisample, createBuffer, hdrFormat } from './gl.js';
import { m4, v3, DEG, clamp } from './math.js';
import { FRAME_SLOTS, FORM } from './glsl.js';
import { startNoise } from './noise.js';
import { cutStone } from './stone.js';
import { startPieces, uploadStone, createCrystals } from './pieces.js';
import { startAtmosphere, createAir } from './atmosphere.js';
import { startPost, createLens, develop } from './post.js';
import { startType, createLetters, createWords } from './type.js';

export const TIERS = {
  high: { maxPixels: 2.7e6, maxDpr: 1.75, crystals: 9216, motes: 30000, air: 4200, bounces: 3, deckSteps: 46, hazeSteps: 20, airDiv: 4, shadow: 2048, noise: 128, taps: 40, step: 1.5 },
  medium: { maxPixels: 1.9e6, maxDpr: 1.5, crystals: 6144, motes: 18000, air: 3000, bounces: 2, deckSteps: 40, hazeSteps: 16, airDiv: 4, shadow: 1536, noise: 96, taps: 32, step: 1.6 },
  low: { maxPixels: 1.05e6, maxDpr: 1.6, crystals: 3072, motes: 7000, air: 1500, bounces: 2, deckSteps: 30, hazeSteps: 11, airDiv: 5, shadow: 1024, noise: 64, taps: 20, step: 2.0 },
};

export function detectTier() {
  const coarse = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 8;
  if (coarse || cores <= 4 || mem <= 4) return 'low';
  return cores <= 8 ? 'medium' : 'high';
}

const nextFrame = () => new Promise((r) => setTimeout(r, 0));

export async function createWorld(canvas, { tier = detectTier(), seed = 1, fixed = null, software = false, onProgress = () => {}, overrides = {} } = {}) {
  const gl = createContext(canvas, { software });
  if (!gl) throw new Error('webgl2-unavailable');
  if (!gl.ext.float && !gl.ext.half) throw new Error('float-targets-unavailable');
  const Q = { ...TIERS[tier], ...overrides };

  // start every program at once and let the driver work through them while the page stays responsive
  const noiseJob = startNoise(gl);
  const jobs = {
    noise: noiseJob.program,
    ...startPieces(gl, Q),
    ...startAtmosphere(gl, Q),
    ...startPost(gl, Q),
    ...startType(gl),
  };
  const names = Object.keys(jobs), P = {};
  onProgress(0.04);
  await nextFrame();
  let stone = cutStone(seed);
  onProgress(0.14);
  const began = performance.now();
  for (let left = names.slice(); left.length;) {
    left = left.filter((n) => !jobs[n].done);
    onProgress(0.14 + 0.62 * (1 - left.length / names.length));
    if (left.length) await new Promise((r) => setTimeout(r, 12));
    if (!software && performance.now() - began > 25000) throw new Error('the driver is still compiling');
  }
  for (const n of names) if (n !== 'noise') { P[n] = jobs[n].finish(); await nextFrame(); }
  onProgress(0.82);
  await nextFrame();
  const tex = noiseJob.bake({ size: Q.noise });
  onProgress(0.94);
  await nextFrame();

  const frameData = new Float32Array(16 * 3 + FRAME_SLOTS.length * 4);
  const frameUbo = createBuffer(gl, frameData.byteLength, gl.UNIFORM_BUFFER, gl.DYNAMIC_DRAW);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, frameUbo);
  const slot = Object.fromEntries(FRAME_SLOTS.map((n, i) => [n, 48 + i * 4]));
  const put = (name, ...v) => frameData.set(v.flat(), slot[name]);

  const empty = gl.createVertexArray();
  const crystals = createCrystals(gl);
  const letters = createLetters(gl);
  let rock = uploadStone(gl, stone);
  let words = null;
  const shadow = createTarget(gl, Q.shadow, Q.shadow, { colors: [], depth: true, compare: true });

  // ---------------------------------------------------------------- size
  let W = 1, H = 1, scale = 1, T = null;
  function build(w, h) {
    if (T) { T.ms.dispose(); T.solid.dispose(); T.scene.dispose(); T.air.dispose(); T.lens.dispose(); }
    const ms = createMultisample(gl, w, h, 4, hdrFormat(gl).internal);
    T = {
      ms, solid: createTarget(gl, w, h, { depth: true, filter: gl.NEAREST }), scene: createTarget(gl, w, h),
      air: createAir(gl, w, h, Q.airDiv), lens: createLens(gl, w, h),
    };
  }
  function resize(cssW, cssH, dpr = window.devicePixelRatio || 1) {
    let w, h;
    if (fixed) [w, h] = fixed;
    else {
      const d = Math.min(dpr, Q.maxDpr) * scale;
      const k = Math.min(1, Math.sqrt((Q.maxPixels * scale * scale) / (cssW * cssH * d * d)));
      w = Math.max(16, Math.round(cssW * d * k));
      h = Math.max(16, Math.round(cssH * d * k));
    }
    if (w === W && h === H && T) return;
    W = w; H = h;
    canvas.width = w;
    canvas.height = h;
    build(w, h);
  }

  // ---------------------------------------------------------------- camera and light
  const view = m4.create(), proj = m4.create(), vp = m4.create(), inv = m4.create();
  const lview = m4.create(), lproj = m4.create(), lvp = m4.create(), smat = m4.create();
  const roll = m4.create();
  const bias = new Float32Array([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1]);
  const NEAR = 0.15, FAR = 900;
  let pxPerUnit = 1;

  function aim(s) {
    const c = s.camera, aspect = W / H;
    m4.perspective(proj, c.fov * DEG, aspect, NEAR, FAR);
    proj[8] = -(c.shift?.[0] || 0);
    proj[9] = -(c.shift?.[1] || 0);
    m4.lookAt(view, c.pos, c.target, [0, 1, 0]);
    if (c.roll) {
      const a = c.roll * DEG;
      roll[0] = roll[5] = Math.cos(a); roll[1] = Math.sin(a); roll[4] = -Math.sin(a);
      m4.multiply(view, roll, view);
    }
    m4.multiply(vp, proj, view);
    m4.invert(inv, vp);
    pxPerUnit = H / (2 * Math.tan((c.fov * DEG) / 2));
    const b = s.stone.box, at = s.stone.look || s.stone.pos, sun = s.sun.dir;
    m4.ortho(lproj, -b, b, -b, b, 1, 160);
    m4.lookAt(lview, v3.mad(at, sun, 80), at, Math.abs(sun[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]);
    m4.multiply(lvp, lproj, lview);
    m4.multiply(smat, bias, lvp);
  }

  function writeFrame(s) {
    frameData.set(vp, 0);
    frameData.set(inv, 16);
    frameData.set(smat, 32);
    put('cam', s.camera.pos, s.time);
    put('res', W, H, 1 / W, 1 / H);
    put('lens', s.look.focus, s.look.aperture * (H / 1080), NEAR, FAR);
    put('sun', s.sun.dir, s.sun.radius);
    put('sunCol', s.sun.col, s.sun.ring || 0);
    put('disc', s.sun.disc, s.sun.ringAt || 0.38);
    put('zenith', s.sky.zenith, s.sky.stars);
    put('mid', s.sky.mid, s.sky.band);
    put('horizon', s.sky.horizon, s.sky.halo);
    put('glow', s.sky.glow, s.sky.bandAmt);
    put('below', s.sky.below, s.sky.haloAmt);
    put('fill', s.fill);
    put('haze', s.haze);
    put('deckA', s.deckA);
    put('deckB', s.deckB);
    put('cloud', s.cloud);
    put('cloudAmb', s.cloudAmb);
    put('core', v3.add(s.stone.pos, s.core.pos || [0, 0, 0]), s.core.power);
    put('coreCol', s.core.col, s.core.reach);
    put('ptr', s.pointer || [0, 0, -1, 0]);
    put('stone', s.stone.pos, s.stone.box);
    put('extra', s.wind[0], s.wind[1], s.seam || 0, s.scan ?? -999);
    gl.bindBuffer(gl.UNIFORM_BUFFER, frameUbo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, frameData);
  }

  // ---------------------------------------------------------------- draws
  const poseUniforms = (d, count) => ({
    uFormA: d.A, uFormB: d.B ?? d.A, uParA: d.parA, uParB: d.parB || d.parA, uMorph: d.morph || [0, 0, 0, 1],
    uMotion: d.motion || [0, 0, 0, 0], uOrigin: d.origin || [0, 0, 0], uCount: count, uSizeK: d.size ?? 1,
  });
  function drawPieces(s, prog, extra) {
    const d = s.pieces;
    if (!d || (d.A === FORM.gone && !(d.morph && d.morph[0] > 0))) return;
    prog.use().setAll({
      ...poseUniforms(d, rock.stone.cells), uTable: rock.table, uSpin: s.stone.spin, uRing: s.rings, uTime: s.time,
      uQuarterC: rock.stone.quarters.flatMap((q) => [...q.center, 0]), uQuarterO: s.quarters, ...extra,
    });
    gl.bindVertexArray(rock.vao);
    gl.drawArrays(gl.TRIANGLES, 0, rock.count);
  }
  function drawCrystals(s, prog, extra) {
    const d = s.crystals;
    if (!d || (d.A === FORM.gone && !(d.morph && d.morph[0] > 0))) return;
    prog.use().setAll({ ...poseUniforms(d, Q.crystals), uRing: s.rings, uTime: s.time, ...extra });
    crystals.forEach((c, v) => {
      prog.set('uVariant', v).set('uSlab', c.slabs);
      gl.bindVertexArray(c.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, c.count, Math.floor(Q.crystals / 3));
    });
  }
  function drawLetters(s) {
    if (!s.letters?.length) return;
    P.solid.use().set('uNoise', tex.noise);
    for (const l of s.letters) {
      if (l.rise <= 0) continue;
      const g = letters[l.set];
      P.solid.setAll({ uModel: l.model, uDeep: l.deep, uRise: l.rise, uFaceCol: l.face, uSideCol: l.side, uSunward: l.sunward ?? 0, uEdge: g.edge.tex, uBox: g.edge.box });
      gl.bindVertexArray(g.vao);
      gl.drawArrays(gl.TRIANGLES, 0, g.count);
    }
  }
  // titles go over the finished picture, so they keep their exact colour and edge, but still stand behind whatever
  // is nearer to the camera than they are
  function drawWords(s, out, outW, outH) {
    if (!words || !s.words?.length) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, out);
    gl.viewport(0, 0, outW, outH);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    P.word.use().setAll({ uAtlas: words.atlas, uDepth: T.solid.depth, uOut: [outW, outH] });
    gl.bindVertexArray(words.vao);
    for (const w of s.words) {
      if (w.show <= 0 || w.gone >= 1) continue;
      P.word.setAll({ uModel: w.model, uShow: w.show, uGone: w.gone, uLine: w.line, uCol: w.col });
      gl.drawArrays(gl.TRIANGLES, 0, words.count);
    }
    gl.disable(gl.BLEND);
  }
  const full = (prog, target, uniforms) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
    gl.viewport(0, 0, target.width, target.height);
    prog.use().setAll(uniforms);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  function render(s, out = null, outW = W, outH = H) {
    aim(s);
    writeFrame(s);

    // the sun's view of the stone
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fb);
    gl.viewport(0, 0, Q.shadow, Q.shadow);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 3);
    drawPieces(s, P.pieceDepth, { uLightVP: lvp });
    drawCrystals(s, P.crystalDepth, { uLightVP: lvp });
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // everything solid, then the sky behind it
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms.fb);
    gl.viewport(0, 0, W, H);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const lit = { uShadow: shadow.depth, uNoise: tex.noise, uCells: tex.cells };
    drawPieces(s, P.piece, lit);
    drawCrystals(s, P.crystal, lit);
    drawLetters(s);
    gl.depthMask(false);
    P.sky.use().setAll({ uNoise: tex.noise, uDisc: 2 * Math.tan((s.camera.fov * DEG) / 2) });
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    T.ms.resolve(T.solid);
    gl.disable(gl.DEPTH_TEST);

    // the air in front of it
    full(P.march, T.air.raw, { uDepth: T.solid.depth, uNoise: tex.noise, uShadow: shadow.depth, uLow: [T.air.width, T.air.height] });
    full(P.smooth, T.air.soft, { uTex: T.air.raw.texs[0], uZ: T.air.raw.texs[1] });
    full(P.lay, T.scene, { uScene: T.solid.tex, uDepth: T.solid.depth, uAir: T.air.soft.tex, uZ: T.air.raw.texs[1] });

    // motes
    const m = s.motes;
    if (m && (m.air > 0 || m.share > 0)) {
      const air = Math.floor(Q.air * m.air);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      P.mote.use().setAll({
        ...poseUniforms(s.crystals, Q.motes), uRing: s.rings, uTime: s.time, uAir: air, uGlowAmt: m.glow, uPx: pxPerUnit, uAirBox: m.box || 16,
        uDepth: T.solid.depth, uShadow: shadow.depth,
      });
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.POINTS, 0, air + Math.floor(Q.motes * m.share));
      gl.disable(gl.BLEND);
    }
    const sun = project(v3.mad(s.camera.pos, s.sun.dir, 400));
    develop(gl, P, T.lens, T.scene, { ...s.look, time: s.time, sunUv: sun ? [sun[0], 1 - sun[1]] : null, sunSize: s.sun.radius / (2 * Math.tan((s.camera.fov * DEG) / 2)) }, out, outW, outH, empty);
    drawWords(s, out, outW, outH);
  }

  /** one frame at a size of its own, as a 2D canvas. Draw the live frame again before giving the browser a turn. */
  function still(make, w, h) {
    const was = [W, H];
    const at = (x, y) => { W = x; H = y; canvas.width = x; canvas.height = y; build(x, y); };
    at(w, h);
    render(make(w / h));
    const copy = Object.assign(document.createElement('canvas'), { width: w, height: h });
    copy.getContext('2d').drawImage(canvas, 0, 0);
    at(...was);
    return copy;
  }

  /** world point -> [x, y from the top, distance], in fractions of the frame; null behind the camera */
  function project(p) {
    const v = m4.transform(vp, p);
    return v[3] <= 0.01 ? null : [(v[0] / v[3]) * 0.5 + 0.5, 0.5 - (v[1] / v[3]) * 0.5, v[3]];
  }

  onProgress(1);
  return {
    gl, tier, quality: Q, render, resize, project, aim, still,
    get size() { return [W, H]; },
    get aspect() { return W / H; },
    get stone() { return stone; },
    get scale() { return scale; },
    set scale(v) { scale = clamp(v, 0.4, 1); },
    get words() { return words; },
    setWords(lines) { words = createWords(gl, lines); },
    recut(next) { stone = cutStone(next); rock.dispose(); rock = uploadStone(gl, stone); },
    /** the direction through a point of the frame (0..1 from the top left) */
    ray(x, y) {
      const a = m4.transform(inv, [x * 2 - 1, 1 - y * 2, 1]), p = [a[0] / a[3], a[1] / a[3], a[2] / a[3]];
      return v3.norm(v3.sub(p, [frameData[slot.cam], frameData[slot.cam + 1], frameData[slot.cam + 2]]));
    },
  };
}
