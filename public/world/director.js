// The director: a pure function from film time to a complete description of one frame. Film time is the scroll: it
// runs from 0, the last minute before dawn, to 15, full day, in one continuous shot.
//
//   0 hero · 1 practice (the stone eclipses the sun, then opens) · 2 it breaks · 3-7 the five disciplines, one form
//   each · 8 it is whole again and starts to climb · 9-12 four stages, a cloud deck between each and the next ·
//   13 clients (it divides in four) · 14 contact · 15 the wordmark, in daylight
import { track, clamp, lerp, sstep, window01, seg, m4, v3, dirFrom, DEG, TAU } from './math.js';
import { FORM, STAGGER } from './glsl.js';
import { MARK } from './type.js';

export const LENGTH = 15;
export const DISCIPLINES = [
  { t: 3, a: 'Investment', b: 'Advisory', near: 0.42 },
  { t: 4, a: 'Management', b: 'Consulting', near: 0.42 },
  { t: 5, a: 'Programme', b: 'Management', near: 0.42 },
  { t: 6, a: 'Implementation', b: '& Oversight', near: 0.42 },
  { t: 7, a: 'Strategic', b: 'Insights', near: 0.25 }, // in front of the sea of crystal
];
export const WORD_LINES = DISCIPLINES.flatMap((d) => [{ text: d.a, weight: 600 }, { text: d.b, weight: 300 }]);

// ---------------------------------------------------------------- colour
const mul = (a, k) => a.map((x) => x * k);
const lin = (h, k = 1) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2 * k);
/** the scene value that develops into exactly this colour: the inverse of the print's tone curve */
const print = (h) => lin(h).map((c) => -Math.log(1 - Math.min(c, 0.985)));
const ACCENT = lin('#F2A65E'), SUNRISE = print('#F2A65E'), PAPER = print('#F4F2EE');

// ---------------------------------------------------------------- places
const LETTER_Z = -70;
const STOREY = 44;                       // height between one stage of the climb and the next
const SEA = [-18, -11];                  // the cloud sea under the first half of the film
// it lingers inside each deck and settles above it
const CLIMB = [[7.45, 0], [8.0, 2], [8.24, 13], [8.5, 28], [8.72, 41], [9.0, 44], [9.26, 57], [9.5, 72], [9.72, 85], [10.0, 88], [10.26, 101], [10.5, 116], [10.72, 129], [11.0, 132], [11.26, 145], [11.5, 160], [11.72, 173], [12, 176], [15, 176]];
export const climb = (t) => track(t, CLIMB);

const place = (x, y, z, s) => { const m = m4.create(); m[0] = m[5] = m[10] = s; m[12] = x; m[13] = y; m[14] = z; return m; };
const sph = ([az, el, r]) => [r * Math.sin(az * DEG) * Math.cos(el * DEG), r * Math.sin(el * DEG), r * Math.cos(az * DEG) * Math.cos(el * DEG)];
const quat = (axis, a) => { const n = v3.norm(axis), s = Math.sin(a / 2); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(a / 2)]; };
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

const qrot = (q, v) => { const a = v3.cross(q, v), b = v3.cross(q, v3.mad(a, v, q[3])); return v3.mad(v, b, 2); };

/** the direction from the camera to the edge of the stone, at an angle round its middle as the picture shows it */
function edgeOf({ corners }, spin, at, eye, angle, out) {
  const fwd = v3.norm(v3.sub(at, eye)), right = v3.norm(v3.cross(fwd, [0, 1, 0])), up = v3.cross(right, fwd), c = Math.cos(angle), s = Math.sin(angle);
  const p = corners.map((v) => { const w = v3.sub(v3.add(qrot(spin, v), at), eye), d = v3.dot(w, fwd); return [v3.dot(w, right) / d, v3.dot(w, up) / d]; });
  let far = 0; // a line from the middle leaves the outline on the last of the chords it crosses
  for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) {
    const a = c * p[i][1] - s * p[i][0], b = c * p[j][1] - s * p[j][0];
    if (a * b < 0) { const k = a / (a - b); far = Math.max(far, c * lerp(p[i][0], p[j][0], k) + s * lerp(p[i][1], p[j][1], k)); }
  }
  far += out;
  return v3.norm(v3.add(fwd, v3.add(v3.scale(right, c * far), v3.scale(up, s * far))));
}

// ---------------------------------------------------------------- the hero frame
// Eye level sits just over the clouds; the lens is shifted, not tilted, so the letters stand straight. The word
// spans the frame whatever its shape, the sun stands where its full stop belongs, and the stone hovers above.
function heroFrame(wide, aspect, horizon, foot, aloft = false) {
  const fov = lerp(42, 30, wide), tan = Math.tan((fov / 2) * DEG), dist = 33, far = dist - LETTER_Z;
  const span = MARK.width + 0.05 + MARK.dot * 2, share = (lerp(0.9, 0.86, wide) * 2 * aspect) / span; // an em, in half frames
  const em = share * far * tan, cap = share * MARK.cap, half = 4.2 / dist / tan;
  let centre, eye, base = SEA[1] + lerp(0.4, 0.5, wide);
  for (let i = 0; i < 4; i++) { // the page needs the foot of the frame: the word stays clear of it
    centre = Math.min(horizon + cap + half * lerp(1.5, 0.94, wide), 0.98 - half * 0.94 - 0.1);
    eye = -(centre - horizon) * dist * tan;
    base = Math.max(base, eye + (aloft ? 0.5 : -0.35) - (MARK.dot + 0.035) * em); // the sun touches the far edge of the clouds; by day it clears them
    const low = horizon + (base - eye) / far / tan - share * 0.225, floor = foot * 2 - 0.97;
    if (low >= floor) break;
    horizon += floor - low;
  }
  const left = (-span * em) / 2, dot = [left + (MARK.width + 0.05 + MARK.dot) * em, base + (MARK.dot + 0.035) * em, LETTER_Z];
  return { fov, horizon, dist, centre, eye, em, base, left, sunDir: v3.norm(v3.sub(dot, [0, eye, dist])), sunR: (MARK.dot * em) / far };
}

// ---------------------------------------------------------------- the shot list
// One row per key moment. Wide frames keep words left and the subject right; tall ones keep the subject up and the
// words below. Everything between two rows is one smooth move.
//        t     camera: azimuth, elevation, distance   looks at          wide: lens, shift x, y    tall: lens, shift y, x   roll
const SHOTS = [
  [1.00, [-24, -5.6, 17.5], [0, 0, 0], [33, 0.36, 0], [48, 0.44], 0],
  [1.55, [-15, -2.5, 16.5], [0, 0, 0], [34, 0.36, 0], [55, 0.47], 0],
  [2.02, [3, 5, 16], [0, 0, 0], [36, 0.44, 0], [59, 0.5], 0],
  [2.50, [-16, 15, 14], [0, 0, 0], [44, 0.2, 0.04], [60, 0.26], -5],
  [3.00, [-38, 30, 17.5], [0, -0.6, 0], [42, 0.22, 0.12], [62, 0.24], 2],
  [3.45, [-22, 13, 14], [0, 0.1, 0], [40, 0.12, 0.1], [60, 0.24], -2],
  [4.00, [-7, 3, 14.5], [0.4, 0, 0], [38, 0.1, 0.12], [58, 0.24], -1.5],
  [4.48, [14, 7, 13.5], [0, 0, 0], [39, 0.18, 0.1], [59, 0.24], 2],
  [5.00, [38, 21, 15.5], [0, 0, 0], [40, 0.26, 0.12], [60, 0.24], 3],
  [5.48, [27, 6, 14], [0, 0, 0], [42, 0.25, 0.1], [60, 0.24], -1],
  [6.00, [21, 13, 17.5], [0, 0, 0], [42, 0.28, 0.1], [60, 0.24], -2],
  [6.46, [-10, 7, 14], [0, 0, -0.5], [43, 0.16, 0.12], [59, 0.24], 1],
  [7.00, [-4, 9, 17], [0, -0.7, -2], [42, 0.12, 0.16], [58, 0.24], 0],
  [7.45, [3, 11, 16], [0, -0.4, -2], [41, 0.2, 0.1], [57, 0.3], 0],
  [8.00, [6, -5, 18], [0, 0.6, 0], [38, 0.34, 0], [56, 0.36], 0],
  [8.50, [8, -14, 17], [0, 1.4, 0], [40, 0.34, 0], [56, 0.36], 0],
  [9.00, [10, -3, 19], [0, 0, 0], [38, 0.36, 0], [54, 0.4, 0.3], 0],
  [9.50, [-2, -13, 17], [0, 1.0, 0], [40, 0.36, 0], [55, 0.38, 0.24], 0],
  [10.0, [-12, -2, 19], [0, 0, 0], [38, 0.36, 0], [54, 0.4, 0.3], 0],
  [10.5, [0, -13, 17], [0, 1.0, 0], [40, 0.36, 0], [55, 0.38, 0.24], 0],
  [11.0, [12, -2, 19], [0, 0, 0], [38, 0.36, 0], [54, 0.4, 0.3], 0],
  [11.5, [4, -12, 18], [0, 1.0, 0], [40, 0.36, 0], [55, 0.38, 0.24], 0],
  [12.0, [-6, 1, 20], [0, 0, 0], [38, 0.36, 0], [54, 0.4, 0.3], 0],
  [12.5, [-2, 3, 27], [0, 0, 0], [33, 0.12, 0.06], [58, 0.3], 0],
  [13.0, [0, 3, 37.5], [0, 0, 0], [30, 0, 0.06], [64, 0.08], 0],
  [13.3, [3, 3, 36.5], [0, 0, 0], [30, 0.02, 0.06], [64, 0.1], 0],
  [13.72, [-6, -6, 24], [0, 0, 0], [31.5, 0.36, 0], [54, 0.44], 0],
  [14.0, [-10, -10, 21], [0, 0, 0], [32, 0.4, 0], [50, 0.5], 0],
];
const FEET = [0.16, 0.2, 0.2];
let frame = null, key = ''; // the shot list resolved for one frame shape
/** aspect: width / height. stacked: the words stand under the subject, not beside it. feet: the share of the frame the
 *  page needs at its foot in the first shot, in the last, and under the name of a discipline */
function plan({ aspect, stacked, feet = FEET }) {
  const is = `${aspect.toFixed(4)} ${stacked} ${feet.map((f) => f.toFixed(3))}`;
  if (frame && key === is) return frame;
  key = is;
  const wide = clamp((aspect - 0.7) / 0.5) * (stacked ? 0.5 : 1), H = heroFrame(wide, aspect, lerp(-0.17, -0.42, wide), feet[0]), e = H.eye, d = H.dist;
  const E = heroFrame(wide, aspect, lerp(0.06, -0.27, wide), feet[1], true); // the last frame: the same, with room under the name
  const face = (h, t) => ({ t, pos: [0, h.eye, h.dist], at: [0, h.eye, 0], lens: h.fov, shift: [0, h.horizon], roll: 0 });
  const lean = { t: 0.45, pos: v3.lerp([0, e, d], sph([-15, -4, 25]), 0.62), at: [0, e * 0.42, 0], lens: lerp(46, 32, wide), shift: [0.1 * wide, H.horizon * 0.45], roll: 0 };
  const rows = [face(H, 0), lean, ...SHOTS.map(([t, cam, at, w, n, roll]) => ({
    t, pos: sph(cam), at, lens: lerp(n[0], w[0], wide), shift: [lerp(n[2] || 0, w[1], wide), lerp(n[1], w[2], wide)], roll,
  })), face(E, 15)];
  const col = (k) => rows.map((r) => [r.t, r[k]]);
  const T = { pos: col('pos'), at: col('at'), lens: col('lens'), shift: col('shift'), roll: col('roll') };
  const lensAt = (t) => ({ pos: track(t, T.pos), at: track(t, T.at), lens: track(t, T.lens), shift: track(t, T.shift), roll: track(t, T.roll) });
  /** the picture plane of a key moment, before pointer and breath; what belongs to that shot is set in it */
  const stand = (t) => {
    const k = lensAt(t), up = [0, climb(t), 0], pos = v3.add(k.pos, up), v = v3.sub(v3.add(k.at, up), pos), fwd = v3.norm(v);
    const r0 = v3.norm(v3.cross(fwd, [0, 1, 0])), u0 = v3.cross(r0, fwd), c = Math.cos(k.roll * DEG), s = Math.sin(k.roll * DEG);
    const right = v3.add(v3.scale(r0, c), v3.scale(u0, -s)), upv = v3.add(v3.scale(u0, c), v3.scale(r0, s)), tan = Math.tan((k.lens / 2) * DEG);
    return {
      dist: v3.len(v),
      /** half the height of the frame at this depth */
      half: (depth) => tan * depth,
      /** a model matrix that sets something upright in the frame: x, y in -1..1, its size in world units */
      set(x, y, depth, size) {
        const at = v3.add(v3.add(v3.mad(pos, fwd, depth), v3.scale(right, (x - k.shift[0]) * tan * depth * aspect)), v3.scale(upv, (y - k.shift[1]) * tan * depth));
        const m = m4.create();
        m.set([...mul(right, size), 0, ...mul(upv, size), 0, ...mul(fwd, -size), 0, ...at, 1]);
        return m;
      },
    };
  };
  const stands = new Map();
  frame = { aspect, wide, H, E, foot: feet[2], lensAt, stand: (t) => { if (!stands.has(t)) stands.set(t, stand(t)); return stands.get(t); } };
  return frame;
}

/** where the four parts of the stone stand when it divides, in fractions of the frame (-1..1), for the page to label */
export function quarterSpots(view) {
  const { wide } = plan(view);
  return wide > 0.5 ? [-0.6825, -0.2275, 0.2275, 0.6825].map((x) => [x, 0.1]) : [[-0.47, 0.49], [0.47, 0.49], [-0.47, -0.28], [0.47, -0.28]];
}

/** where a discipline's name is set, and how large; pair: its two lines, with their widths in ems */
function titleAt(F, k, pair) {
  const S = F.stand(k.t), depth = S.dist * k.near, half = S.half(depth);
  const size = Math.min((half * F.aspect * 2 * lerp(0.89, 0.5, F.wide)) / Math.max(pair[0].width, pair[1].width), half * 2 * lerp(0.12, 0.19, F.wide));
  return { S, depth, half, size, x: -1 + lerp(0.11, 0.09, F.wide), y: Math.max(lerp(-0.23, -0.2, F.wide), F.foot * 2 - 1 + (size * 1.24) / half) };
}
/** the middle of the stone in the first frame, in fractions of the frame from the top left */
export const heroSpot = (view) => ({ x: 0.5, y: (1 - plan(view).H.centre) / 2 });
/** where the name of discipline i ends, in fractions of the frame from the top left, so the page can continue below it */
export function titleSpot(i, view) {
  const at = titleAt(plan(view), DISCIPLINES[i], [view.words[i * 2], view.words[i * 2 + 1]]);
  return { x: (1 + at.x) / 2, y: (1 - (at.y - (at.size * 1.24) / at.half)) / 2 };
}
/** a colour of the scene as it will look on screen */
export const printed = (c) => c.map((v) => Math.round((1 - Math.exp(-v)) ** (1 / 2.2) * 255));

/**
 * t: film time. clock: seconds, for everything that moves on its own.
 * view: { aspect, stacked, feet, stone, words, pointer: { x, y, ray, push }, hold, gate, rise, ride, columns, cell, fade, fadeCol }
 * ride: how far the picture is pushed up, in half frames, where the page scrolls on over a shot that stands still
 */
export function direct(t, clock, view) {
  const F = plan(view), { H, E, wide } = F;
  const px = view.pointer?.x || 0, py = view.pointer?.y || 0, hold = view.hold || 0;
  const up = climb(t), pivot = [0, up, 0];
  const day = track(t, [[8.6, 0], [9.6, 0.06], [10.4, 0.3], [11.1, 0.62], [11.6, 1], [15, 1]]);

  // ---------------------------------------------------------------- camera
  const key = F.lensAt(t), pos = v3.add(key.pos, pivot), target = v3.add(key.at, pivot);
  // the pointer leans it a little; the picture breathes even when nobody moves
  const sway = 1 - 0.6 * window01(t, 8, 8.4, 11.6, 12), reach = v3.len(v3.sub(pos, target)) * 0.035;
  pos[0] += (px * 1.0 + Math.sin(clock * 0.21) * 0.16) * reach * sway;
  pos[1] += (-py * 0.6 + Math.sin(clock * 0.17 + 1) * 0.12) * reach * sway;
  const camera = { pos, target, fov: key.lens, roll: key.roll, shift: [key.shift[0], key.shift[1] + (view.ride || 0)] };

  // ---------------------------------------------------------------- the stone turns, except where it divides
  const turn = clock * 0.045 + track(t, [[0, 0], [2, 0.9], [8, 3.2], [12.4, 5.4], [13, TAU], [15, TAU]]), still = sstep(12.2, 12.9, t);
  const spin = qmul(quat([0, 0, 1], lerp(0.06, 0, still)), quat([0, 1, 0], lerp(turn, Math.round(turn / TAU) * TAU + 0.18, still)));

  // ---------------------------------------------------------------- the sun climbs with the scroll
  const end = sstep(14.1, 15, t);
  const sunAz = track(t, [[1, 24], [2.4, 22], [3, 30], [4, 26], [5, -12], [6, -30], [7, 6], [8, 14], [9, 16], [11, 25], [12, 22], [13, 14], [14, 10], [15, 10]]);
  const sunEl = track(t, [[1, 5.6], [2, 7], [3, 9], [4, 7], [5, 12], [6, 9], [7, 4.2], [8, 3], [9, 2.2], [10, 3.0], [11, 5], [12, 12], [13, 17], [14, 12], [15, 12]]);
  let dir = v3.norm(v3.lerp(H.sunDir, dirFrom(sunAz, sunEl), sstep(0, 0.9, t)));
  if (end > 0) dir = v3.norm(v3.lerp(dir, E.sunDir, end));
  // the eclipse: while the first words are up, the sun stands exactly on the edge of the stone, whichever stone it is
  const rim = view.stone ? window01(t, 0.74, 0.97, 1.08, 1.4) : 0;
  if (rim > 0) dir = v3.norm(v3.lerp(dir, edgeOf(view.stone, spin, pivot, pos, lerp(48, 34, wide) * DEG, 0.003), rim));
  // and once more by day, from right behind it: the light comes through the vein, and the crystals in the air draw a ring round both
  dir = v3.norm(v3.lerp(dir, v3.norm(v3.sub(pivot, pos)), window01(t, 13.5, 13.9, 14.12, 14.6)));
  const sun = {
    dir, radius: end > 0 ? lerp(0.0125, E.sunR, end) : lerp(H.sunR, 0.0125, sstep(0.1, 1, t)),
    col: track(t, [[0, [3.4, 1.25, 0.4]], [1, [5.2, 2.9, 1.35]], [2.5, [5.4, 3.3, 1.7]], [7, [5.2, 2.7, 1.15]], [9, [3.2, 1.35, 0.5]], [10, [4.4, 2.0, 0.8]], [11, [5.6, 3.1, 1.5]], [12, [5.8, 5.3, 4.6]], [15, [5.0, 4.6, 4.1]]]),
    ring: track(t, [[11.5, 0], [12, 1.1], [13, 1.1], [14, 1.7], [14.6, 0.9], [15, 0.7]]), ringAt: 0.245,
    disc: track(t, [[0, [14, 5.4, 1.6]], [0.4, [20, 9, 3.4]], [1, [36, 20, 9.5]], [7, [26, 13.5, 5.8]], [9, [9.6, 4, 1.5]], [11, [22, 12, 6]], [11.8, mul(PAPER, 1.6)], [14.2, mul(PAPER, 1.6)], [14.7, SUNRISE], [15, SUNRISE]]),
  };

  // ---------------------------------------------------------------- the sky: ink, then accent, then paper
  const K = [0, 1, 2.5, 7, 8.6, 9, 10, 11, 11.7, 15];
  const ramp = (...v) => track(t, K.map((k, i) => [k, v[i]]));
  const amber = (k) => mul(SUNRISE, k), paper = (k) => mul(PAPER, k), glow = (k) => mul(ACCENT, k);
  const sky = {
    zenith: ramp([0.0012, 0.0016, 0.0034], [0.0013, 0.0017, 0.0036], [0.0014, 0.0018, 0.0036], [0.0016, 0.0021, 0.0042], [0.002, 0.0026, 0.005], [0.0026, 0.0033, 0.0064], [0.014, 0.0125, 0.018], amber(0.8), print('#D1CFD4'), print('#D9D7DA')),
    mid: ramp([0.0034, 0.0043, 0.0084], [0.0038, 0.0045, 0.0085], [0.0032, 0.0039, 0.0074], [0.005, 0.0055, 0.0094], [0.005, 0.006, 0.0105], [0.0085, 0.009, 0.0145], [0.06, 0.031, 0.022], amber(0.92), print('#E6E4E2'), print('#ECEAE8')),
    horizon: ramp([0.0125, 0.0112, 0.0158], [0.014, 0.0115, 0.0145], [0.01, 0.009, 0.0125], [0.022, 0.016, 0.017], [0.02, 0.015, 0.018], [0.045, 0.027, 0.022], [0.26, 0.115, 0.05], amber(1.1), print('#FAF6EE'), print('#FAF7F1')),
    glow: ramp(glow(0.42), glow(0.5), glow(0.36), glow(0.6), glow(0.55), glow(0.8), glow(1.6), [1.5, 0.82, 0.36], [1.2, 0.92, 0.62], [0.9, 0.72, 0.5]),
    below: ramp([0.004, 0.0045, 0.0072], [0.0045, 0.0048, 0.0072], [0.004, 0.0043, 0.0066], [0.006, 0.006, 0.008], [0.006, 0.006, 0.009], [0.01, 0.0092, 0.0125], [0.06, 0.032, 0.022], amber(0.85), print('#E3DED7'), print('#E7E3DC')),
    bandAmt: ramp(0.75, 0.4, 0.14, 0.42, 0.36, 0.5, 0.75, 0.5, 0.25, 0.2),
    band: ramp(26, 24, 18, 24, 26, 24, 13, 6, 6, 6),
    halo: ramp(190, 90, 50, 80, 80, 60, 30, 20, 40, 40),
    haloAmt: ramp(0.85, 0.5, 0.25, 0.45, 0.4, 0.6, 0.7, 0.8, 1.5, 0.6),
    stars: ramp(0.6, 0.6, 0.9, 0.5, 0.35, 0.2, 0, 0, 0, 0),
  };

  // ---------------------------------------------------------------- air
  const storey = Math.floor((pos[1] + STOREY * 0.5) / STOREY);
  const deckAt = (k) => (k <= 0 ? SEA : [STOREY * (k - 0.5) - 4.5, STOREY * (k - 0.5) + (k === 4 ? 9.5 : 4.5)]); // the last one towers
  const below = deckAt(storey), above = deckAt(storey + 1);
  const ceiling = storey >= 4 ? 0 : sstep(7.7, 8.2, t);
  const cloudLit = track(t, [[0, [0.3, 0.135, 0.052]], [1, [0.25, 0.12, 0.05]], [2.2, [0.12, 0.064, 0.032]], [6.4, [0.11, 0.06, 0.031]], [7, [0.3, 0.145, 0.06]], [9, [0.34, 0.15, 0.06]], [10, [0.8, 0.35, 0.13]], [11, [2.6, 1.45, 0.7]], [11.7, [3.6, 3.3, 2.95]], [15, [3.4, 3.15, 2.85]]]);
  const cloudAmb = track(t, [[0, [0.0085, 0.0118, 0.0225]], [2.5, [0.0058, 0.0092, 0.0195]], [7, [0.0078, 0.0108, 0.021]], [9, [0.0105, 0.0124, 0.0225]], [10, [0.05, 0.028, 0.024]], [11, [0.72, 0.37, 0.18]], [11.7, print('#C0BFC0')], [15, print('#C6C5C5')]]);

  // ---------------------------------------------------------------- matter: which form, or which two and how far between
  const whole = sstep(4.5, 5.0, t);
  const rings7 = Array.from({ length: 7 }, (_, j) => {
    const a = sstep(4.95, 5.42, t);
    const tilt = qmul(quat([0, 1, 0], (j * Math.PI) / 7 + clock * 0.02 * (1 - a)), quat([1, 0, 0], (58 + (j % 3) * 11) * DEG));
    const flat = qmul(quat([0, 0, 1], -13 * DEG), quat([1, 0, 0], 8 * DEG));
    const s = tilt[3] * flat[3] + tilt[0] * flat[0] + tilt[1] * flat[1] + tilt[2] * flat[2] < 0 ? -1 : 1;
    const q = tilt.map((v, i) => lerp(v * s, flat[i], a)), l = Math.hypot(...q);
    return q.map((v) => v / l);
  });
  const small = lerp(1, 0.56, whole) * lerp(1, 1 / 0.56, sstep(7.35, 8.0, t));
  const pry = hold * (1 - window01(t, 0.95, 1.45, 4.8, 5.2)) * (1 - window01(t, 12.2, 12.4, 13.7, 13.9)); // a long press opens it, wherever it is whole
  const open = Math.max(track(t, [[1.05, 0], [1.55, 0.42], [2.02, 0.8], [2.4, 1.2]]) * (1 - sstep(2.9, 3.2, t)), pry * 0.62);
  const divide = sstep(12.35, 13.0, t) * (1 - sstep(13.32, 13.74, t));
  const hover = track(t, [[6.5, 0], [7, 2.6], [7.4, 2.6], [8, 0]]);
  const turnAt = clock * 0.05 + t * 0.9, scan = lerp(-7.1, 7.1, sstep(5.58, 6.14, t));
  const cols = view.columns || 96, cell = view.cell || 0.24;
  const par = {
    home: [open, 3.4, 1.5, 1, 0, 0, 0, 0, 0, 0, 0, 0],
    again: [pry * 0.55, 3.4, 1.5, small, 0, hover, 0, divide, 0, 0, 0, 0],
    spiral: [9.4, 2.6, clock * 0.035 + (t - 3) * 0.7, 3.2, 1.05, 0.74, 0, 0, 0, 0, 0, 0],
    flow: [15, 4.6, lerp(-19, 21, sstep(3.6, 4.36, t)), 3.4, 1.7, 0.16, 2.2, 40, clock * 0.012 + t * 0.35, 0, 0, 0],
    rings: [4.1, 9.2, sstep(4.95, 5.42, t), turnAt, turnAt * 1.6, 0, 0, 0, 0, 0, 0, 0],
    lattice: [6, 6.0, 0, 0, scan, 0, 1, 1.28, 0.3, 0, 0, 0],
    field: [cols, cell, lerp(1.05, 0.1, sstep(6.7, 7.3, t)), 1.9, 0.6, 0.75, lerp(-26, 26, sstep(6.72, 7.2, t)), 1.15, 0, 0, 0, 0],
    trail: [16, 2.4, 0.05 + 0.05 * window01(t, 8, 8.3, 11.6, 12), track(t, [[8, 0.55], [10, 0.42], [11, 0.14], [12, 0.06]]), sstep(10.4, 11.2, t) * 0.92, 0, 0, 0, 0, 0, 0, 0],
    halo: [4.6, 9.5, 0.8, track(t, [[12, 0.16], [13, 0.08], [14, 0.05], [14.7, 0]]), 0, 0, 0, 0, 0, 0, 0, 0],
  };
  const go = (from, to, t0, t1, o) => ({ t0, t1, A: FORM[from] ?? FORM.home, parA: par[from], B: FORM[to] ?? FORM.home, parB: par[to], ...o });
  const breaks = go('home', 'spiral', 2.1, 2.95, { order: STAGGER.random, stagger: 0.4, motion: [0.7, -1.7, 0.5, 5] });
  const combs = go('spiral', 'flow', 3.45, 3.98, { order: STAGGER.along, stagger: 0.45, range: 30, origin: [-15, 0, 0], motion: [0.8, 0.7, 0.4, 3] });
  const at = (moves) => {
    const m = moves.filter((k) => t >= k.t0).pop();
    if (!m) return { A: moves[0].A, parA: moves[0].parA };
    if (t >= m.t1) return { A: m.B, parA: m.parB };
    return { A: m.A, parA: m.parA, B: m.B, parB: m.parB, morph: [seg(t, m.t0, m.t1), m.stagger, m.order, m.range || 10], motion: m.motion, origin: m.origin };
  };
  const crystals = at([
    breaks, combs,
    go('flow', 'rings', 4.46, 5.0, { order: STAGGER.random, stagger: 0.35, motion: [0.5, 1.9, 0.2, 4] }),
    go('rings', 'lattice', 5.46, 5.96, { order: STAGGER.height, stagger: 0.45, range: 12.4, origin: [0, -6.2, 0], motion: [0.3, 0.8, 0, 2] }),
    go('lattice', 'field', 6.46, 6.96, { order: STAGGER.outward, stagger: 0.4, range: 8, motion: [0.3, 0.3, -1.2, 2] }),
    go('field', 'trail', 7.42, 8.05, { order: STAGGER.random, stagger: 0.4, motion: [0.8, 2.4, 1.6, 4] }),
    go('trail', 'halo', 11.9, 12.6, { order: STAGGER.random, stagger: 0.3, motion: [0.6, 0.8, 0.8, 2] }),
  ]);
  // the big pieces travel with the crystals for the first two forms, then come home: whole, but smaller
  const pieces = at([breaks, combs, go('flow', 'again', 4.46, 5.02, { order: STAGGER.random, stagger: 0.4, motion: [0.3, 1.6, 0.2, 3] })]);
  pieces.size = lerp(0.62, 0.95, sstep(3.5, 4, t));

  const four = F.stand(13), hh = four.half(four.dist);
  const quarters = view.stone ? quarterSpots(view).flatMap(([x, y], i) => [
    x * hh * view.aspect, (y - lerp(0.08, 0.06, wide)) * hh + Math.sin(clock * 0.4 + i * 1.7) * 0.12, 0, [0.7, -0.5, 0.5, -0.75][i] + Math.sin(clock * 0.15 + i) * 0.12,
  ]) : new Array(16).fill(0);

  // the light inside: a coal when it is closed, a hearth when it opens
  const ember = track(t, [[0, 0.85], [0.75, 0.5], [1.1, 0.9], [2.0, 1.9], [2.6, 2.6], [3.0, 1.15], [3.6, 0.9], [4.2, 0.1], [4.8, 0.1], [5.2, 0.5], [6, 0.55], [6.6, 0.4], [7.2, 0.35], [8, 0.4], [10, 0.7], [11.3, 0.8], [11.8, 0.55], [13, 0.5], [15, 0.3]]);
  const core = { power: ember + pry * 1.6, col: [2.2, 0.92, 0.27], reach: track(t, [[0, 1.6], [2, 2.0], [3, 2.6], [5, 1.4], [15, 1.4]]), pos: [0, hover * whole, 0] };
  const seam = Math.max(track(t, [[0, 0.42], [0.7, 0.4], [1.0, 0.7], [1.6, 0.8], [2.4, 0.5], [4.9, 0.25], [6, 0.35], [7, 0.3], [9, 0.3], [11, 0.4], [12, 0.12], [13, 0], [15, 0.05]]), pry * 0.9);

  // ---------------------------------------------------------------- words
  const letters = [];
  const night = t < 7, markOn = night ? Math.min(view.rise ?? 1, 1 - sstep(0.24, 0.56, t)) : sstep(14.25, 14.7, t);
  if (markOn > 0) {
    const M = night ? H : E;
    letters.push({
      set: 'mark', model: place(M.left, M.base + (night ? 0 : up), LETTER_Z, M.em), deep: 0.16, rise: markOn,
      face: night ? [1.5, 1.42, 1.3] : lin('#0B0C10', 1.2), side: night ? [0.5, 0.45, 0.4] : [0.05, 0.05, 0.06], sunward: night ? 1 : 0.015,
    });
  }
  // the numeral of each stage stands behind the stone, on the clouds
  [9, 10, 11, 12].forEach((k, i) => {
    const show = window01(t, k - 0.44, k - 0.14, k + 0.3, k + 0.52);
    if (show <= 0) return;
    const S = F.stand(k), depth = S.dist + 34, half = S.half(depth), size = Math.min(half * lerp(1.0, 1.9, wide), half * view.aspect * lerp(1.7, 1.0, wide));
    letters.push({
      set: String(i + 1), model: S.set(lerp(-0.4, [0, 0, 0.01, 0.05][i], wide), lerp(0.13, -0.4, wide) - (1 - show) * 0.5, depth, size), deep: 0.16, rise: 1,
      face: [[0.07, 0.066, 0.075], [0.2, 0.12, 0.085], [0.62, 0.25, 0.075], paper(0.62)][i], side: [[0.4, 0.36, 0.32], [0.5, 0.4, 0.32], [0.2, 0.12, 0.08], [0.6, 0.6, 0.6]][i], sunward: [0.9, 0.9, 0.5, 0.2][i],
    });
  });
  // each discipline's name is set in the picture plane of its own shot, so the camera drifts past it
  const words = [];
  if (view.words) DISCIPLINES.forEach((k, i) => {
    const show = seg(t, k.t - 0.3, k.t - 0.04), gone = seg(t, k.t + 0.17, k.t + 0.36);
    if (show <= 0 || gone >= 1) return;
    const pair = [view.words[i * 2], view.words[i * 2 + 1]], { S, depth, half, size, x, y } = titleAt(F, k, pair);
    pair.forEach((_, l) => words.push({
      line: i * 2 + l, model: S.set(x, y - (l * size * 0.98) / half, depth, size),
      show: clamp(show * 1.15 - l * 0.15), gone: clamp(gone * 1.1 - l * 0.1), col: [0.957, 0.949, 0.933, 1 - (view.fade || 0)],
    }));
  });

  // ---------------------------------------------------------------- lens and print
  const subject = v3.len(v3.sub(pos, pivot));
  const look = {
    focus: track(t, [[0, H.dist], [0.8, 17], [1, subject], [2, subject - 1], [2.5, 9], [3, 14], [4, 13], [5, subject], [6, 11], [7, 13], [8, subject], [14, subject], [15, E.dist]]),
    aperture: track(t, [[0, 0.3], [1, 6], [2, 9], [2.5, 16], [3, 11], [4, 9], [5, 7], [6, 6], [7, 8], [8, 5], [11, 5], [12, 2], [13, 1.6], [14, 2], [15, 0.3]]),
    exposure: track(t, [[0, 1.12], [1, 1.1], [7, 1.12], [9, 1.05], [10.5, 1.0], [15, 1.0]]),
    contrast: lerp(0.32, 0, sstep(10.6, 11.6, t)), vignette: lerp(0.55, 0.02, sstep(10, 11.7, t)), grain: lerp(0.02, 0.01, sstep(10.5, 11.7, t)),
    saturation: 1.04 - 0.04 * day, shade: mul([0.0014, 0.0029, 0.0078], 1 - day), light: mul([0.03, 0.012, 0], 1 - day),
    bloom: track(t, [[0, 0.36], [1, 0.38], [2.5, 0.4], [7, 0.38], [10, 0.38], [11.6, 0.06], [13.6, 0.07], [14, 0.11], [14.5, 0.06], [15, 0.05]]), threshold: track(t, [[0, 2.0], [7, 1.8], [10, 2.0], [11, 3], [15, 3]]),
    streak: track(t, [[0, 0.18], [1, 0.16], [2.5, 0.12], [6.6, 0.12], [7.2, 0.4], [9, 0.2], [10.6, 0.15], [11.5, 0], [15, 0]]), streakTint: [1.15, 0.62, 0.3], streakCut: 0.6,
    flare: track(t, [[0, 1.2], [0.6, 1.6], [1.4, 1.1], [2.5, 0.8], [7, 1.0], [10, 1.2], [11, 0.8], [11.6, 0], [15, 0]]),
    rays: track(t, [[0, 0.06], [0.8, 0.26], [1.4, 0.24], [2.4, 0.18], [3, 0.12], [6.4, 0.12], [6.9, 0.08], [7.3, 0.1], [8, 0.15], [9, 0.14], [11, 0.1], [11.6, 0], [13.6, 0], [14, 0.035], [14.5, 0], [15, 0]]),
    fringe: 0.012 * (1 - day) + 0.065 * window01(t, 2.1, 2.5, 2.6, 3.0), zoom: 0.1 * window01(t, 2.1, 2.45, 2.55, 2.9) + 0.05 * window01(t, 8.1, 8.4, 8.45, 8.8),
    // the picture is held back where the words stand: at the foot of a tall frame, at the left of a wide one
    grad: [track(t, [[0, 0.64], [0.8, 0.46]]), track(t, [[0, 0.88], [0.8, 0.74]]), track(t, [[0, 0.6], [1, 0.62], [9.2, 0.62], [10, 0.8], [10.5, 0.5], [10.9, 0]]) * (1 - wide)],
    side: track(t, [[9, 0], [9.75, 0.4], [10, 0.62], [10.2, 0.5], [10.5, 0]]) * wide,
    gate: view.gate ?? 1, gateAt: [0.5, 0.5 + H.horizon * 0.5],
    fadeCol: view.fadeCol || [0.043, 0.047, 0.063], fade: view.fade || 0,
  };

  return {
    t, time: clock, camera, sun, sky, look, core, seam, crystals, pieces, letters, words, quarters, wind: [clock * 0.22, clock * 0.05],
    scan: t > 5.56 && t < 6.15 ? scan + up : undefined,
    // the cool window that crystal reflects, and how much of the sky the crust mirrors
    fill: [...track(t, [[0, [0.05, 0.062, 0.095]], [7, [0.05, 0.062, 0.095]], [10, [0.16, 0.12, 0.1]], [11, [0.4, 0.26, 0.16]], [11.7, [0.6, 0.6, 0.6]], [15, [0.6, 0.6, 0.6]]]), track(t, [[9.5, 1], [11, 0.6], [11.7, 0.34], [15, 0.34]])],
    haze: [track(t, [[0, 0.0105], [0.8, 0.02], [1.5, 0.02], [2.1, 0.013], [2.5, 0.01], [3.2, 0.008], [4, 0.008], [6, 0.007], [7, 0.009], [8, 0.02], [9, 0.012], [10, 0.01], [11, 0.004], [11.7, 0.0002], [15, 0.0002]]), up - 6, 0.05, 0.84],
    deckA: [...below, 1, storey * 37], deckB: [...above, ceiling, (storey + 1) * 37],
    cloud: [...cloudLit, lerp(3.2, 2.6, day)], cloudAmb: [...cloudAmb, lerp(170, 210, day)],
    stone: { pos: pivot, spin, box: track(t, [[0, 6.5], [1, 6.5], [2, 9], [2.5, 13], [3, 12], [7, 13], [8, 8], [12, 8], [12.6, 14], [13, 16], [13.4, 16], [13.8, 7], [15, 7]]) },
    rings: rings7.flat(),
    motes: {
      air: track(t, [[0, 0.25], [1, 0.3], [2, 0.4], [7, 0.35], [8, 0.4], [11, 0.3], [11.6, 0], [15, 0]]), box: 18,
      share: window01(t, 1.2, 2.2, 8.4, 9.2) * track(t, [[1, 0.5], [2, 0.6], [3, 1], [4, 0.6], [5, 0.6], [5.6, 0.5], [6, 0.12], [7, 0.25], [8, 0.6]]),
      glow: track(t, [[1, 0.5], [3, 1], [7, 0.8], [8.4, 0.6], [9, 0]]),
    },
    pointer: view.pointer?.ray ? [...view.pointer.ray, view.pointer.push * window01(t, 2.6, 2.9, 7.5, 7.9)] : [0, 0, -1, 0],
  };
}
