// Cuts the stone. A seed decides everything: the silhouette (a convex hull of chiselled planes), where the vein of
// amber runs, and how it breaks (a Voronoi fracture, so every piece fits its neighbours exactly).
// Pure geometry, no GL: it returns vertex data for one draw call and a table of each piece's planes for refraction.
import { mulberry32, v3, clamp, TAU } from './math.js';

const EPS = 1e-6;

// ---------------------------------------------------------------- convex polyhedra as lists of faces
const boxFaces = (r) => {
  const f = [];
  for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const n = [0, 0, 0];
    n[a] = s;
    const u = (a + 1) % 3, w = (a + 2) % 3;
    const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => { const x = [0, 0, 0]; x[a] = s * r; x[u] = p * r; x[w] = q * r * s; return x; });
    f.push({ n, d: r, v, tag: -1 });
  }
  return f;
};

/** keep the side of the plane where n·x <= d; the cut becomes a new face carrying the tag */
function clip(faces, n, d, tag) {
  let cut = false;
  const out = [], rim = [];
  for (const f of faces) {
    const v = f.v, m = v.length, dist = v.map((p) => v3.dot(n, p) - d);
    if (dist.every((x) => x <= EPS)) { out.push(f); continue; }
    cut = true;
    const poly = [];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, a = dist[i], b = dist[j];
      if (a <= EPS) poly.push(v[i]);
      if ((a <= EPS) !== (b <= EPS)) {
        const p = v3.lerp(v[i], v[j], a / (a - b));
        poly.push(p);
        rim.push(p);
      }
    }
    if (poly.length > 2) out.push({ ...f, v: poly });
  }
  if (!cut) return faces;
  if (rim.length > 2) {
    const c = v3.scale(rim.reduce(v3.add, [0, 0, 0]), 1 / rim.length);
    const u = v3.norm(v3.cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)), w = v3.cross(n, u);
    const ring = rim.map((p) => { const q = v3.sub(p, c); return { p, a: Math.atan2(v3.dot(q, w), v3.dot(q, u)) }; }).sort((x, y) => x.a - y.a);
    const v = [];
    for (const { p } of ring) if (!v.length || v3.len(v3.sub(p, v[v.length - 1])) > 1e-4) v.push(p);
    if (v.length > 2 && v3.len(v3.sub(v[0], v[v.length - 1])) <= 1e-4) v.pop();
    if (v.length > 2) out.push({ n, d, v, tag });
  }
  return out;
}

/** centroid-fan triangles; every triangle knows the face across its edge, which is all a bevel needs */
function emitFaces(faces, origin, push) {
  for (const f of faces) {
    const m = f.v.length, c = v3.scale(f.v.reduce(v3.add, [0, 0, 0]), 1 / m);
    for (let i = 0; i < m; i++) {
      const a = f.v[i], b = f.v[(i + 1) % m];
      let nb = null, best = 1e-3;
      for (const g of faces) {
        if (g === f) continue;
        const e = Math.max(Math.abs(v3.dot(g.n, a) - g.d), Math.abs(v3.dot(g.n, b) - g.d));
        if (e < best) { best = e; nb = g; }
      }
      const ab = v3.norm(v3.sub(b, a)), ca = v3.sub(c, a);
      const h = v3.len(v3.sub(ca, v3.scale(ab, v3.dot(ca, ab))));
      push(f, nb || f, v3.sub(c, origin), v3.sub(a, origin), v3.sub(b, origin), h);
    }
  }
}

// ---------------------------------------------------------------- the silhouette
function hullPlanes(rng) {
  // a loose body to cut from: rings of points, widest above the middle, drawn to a point below
  const tall = 1.32 + rng() * 0.3, wide = 0.92 + rng() * 0.16, deep = 0.7 + rng() * 0.18, waist = 0.62 + rng() * 0.2, crown = 0.42 + rng() * 0.22;
  const lean = (rng() - 0.5) * 0.3, turn = rng() * TAU;
  const body = [];
  for (const [y, r] of [[1.02, crown], [0.42, 1], [-0.5, waist], [-1.12, 0.26], [-1.34, 0.05]]) {
    for (let i = 0; i < 9; i++) {
      const a = turn + ((i + rng() * 0.7) / 9) * TAU, k = r * (0.84 + rng() * 0.26);
      body.push([Math.cos(a) * k * wide + lean * y, y * tall * 0.86, Math.sin(a) * k * deep]);
    }
  }
  const support = (n) => Math.max(...body.map((p) => v3.dot(p, n)));
  const planes = [];
  const N = 30;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N + (rng() - 0.5) * 0.16, a = i * 2.39996 + turn + (rng() - 0.5) * 0.7, r = Math.sqrt(Math.max(0, 1 - y * y));
    const n = v3.norm([Math.cos(a) * r, y, Math.sin(a) * r]);
    // a few deep strikes make the big flat faces; the rest are chips
    const strike = i % 7 === 2 ? 0.8 + rng() * 0.08 : 0.9 + rng() * 0.09;
    planes.push({ n, d: support(n) * strike });
  }
  return planes;
}

// ---------------------------------------------------------------- the whole stone
export const MAX_PLANES = 22;
export const CELL_TEXELS = 4 + MAX_PLANES;

export function cutStone(seed, { pieces = 380, size = 2.75 } = {}) {
  const rng = mulberry32(seed);
  let hull = boxFaces(4);
  hullPlanes(rng).forEach((p, i) => { hull = clip(hull, p.n, p.d, -2 - i); });
  const inside = (p, m) => hull.every((f) => v3.dot(f.n, p) < f.d - m);
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  hull.forEach((f) => f.v.forEach((p) => p.forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); })));
  const corners = [];
  hull.forEach((f) => f.v.forEach((p) => { if (corners.every((c) => v3.len(v3.sub(c, p)) > 1e-3)) corners.push(p); }));

  // the vein: a wavy sheet through the body where the amber reaches the surface, in finer crystals
  const vn = v3.norm([rng() - 0.5, 0.75 + rng() * 0.5, (rng() - 0.5) * 0.9]), vd = (rng() - 0.5) * 0.5, vp = [rng() * 6, rng() * 6];
  const veinAt = (p) => Math.abs(v3.dot(p, vn) - vd - 0.16 * Math.sin(p[0] * 3.1 + vp[0]) - 0.12 * Math.sin(p[2] * 3.7 + vp[1]));

  const seeds = [];
  const draw = () => lo.map((l, k) => l + rng() * (hi[k] - l));
  let guard = 0;
  while (seeds.length < pieces && guard++ < pieces * 60) {
    const fine = seeds.length > pieces * 0.52;
    let best = null, bd = -1;
    for (let k = 0; k < (fine ? 3 : 7); k++) {
      const p = draw();
      if (!inside(p, 0.015) || (fine && veinAt(p) > 0.13 + rng() * 0.12)) continue;
      const q = Math.min(...seeds.map((s) => v3.len(v3.sub(s, p))), 9);
      if (q > bd) { bd = q; best = p; }
    }
    if (best && bd > 0.03) seeds.push(best);
  }

  const cells = [];
  for (const s of seeds) {
    const near = seeds.map((q, j) => [v3.len(v3.sub(q, s)), j]).filter((e) => e[0] > 0).sort((a, b) => a[0] - b[0]);
    let faces = hull;
    let reach = 9;
    for (const [dist, j] of near) {
      if (dist * 0.5 > reach) break;
      const q = seeds[j], n = v3.scale(v3.sub(q, s), 1 / dist), d = v3.dot(n, v3.scale(v3.add(q, s), 0.5));
      const cut = clip(faces, n, d, j);
      if (cut !== faces) { faces = cut; reach = Math.max(...faces.flatMap((f) => f.v.map((p) => v3.len(v3.sub(p, s))))); }
    }
    if (faces.length > 3) cells.push({ s, faces });
  }

  // slice left to right into four, for the scene where the stone divides
  const order = cells.map((c, i) => [c.s[0] + c.s[1] * 0.16 + Math.sin(c.s[1] * 4 + c.s[2] * 3) * 0.05, i]).sort((a, b) => a[0] - b[0]);
  const quarter = new Uint8Array(cells.length);
  order.forEach(([, i], k) => { quarter[i] = Math.min(3, Math.floor((k / cells.length) * 4)); });
  const quarters = [0, 1, 2, 3].map(() => ({ c: [0, 0, 0], n: 0, lo: 9, hi: -9 }));

  const table = new Float32Array(cells.length * CELL_TEXELS * 4);
  const verts = [];
  let radius = 0;
  cells.forEach((cell, i) => {
    const pts = cell.faces.flatMap((f) => f.v);
    const c = v3.scale(pts.reduce(v3.add, [0, 0, 0]), 1 / pts.length);
    const r = Math.max(...pts.map((p) => v3.len(v3.sub(p, c))));
    const gem = veinAt(cell.s) < 0.2 ? 1 : 0;
    const depth = Math.min(...hull.map((f) => f.d - v3.dot(f.n, c)));
    const Q = quarters[quarter[i]];
    Q.c = v3.add(Q.c, v3.scale(c, size)); Q.n++;
    Q.lo = Math.min(Q.lo, ...pts.map((p) => p[1] * size)); Q.hi = Math.max(Q.hi, ...pts.map((p) => p[1] * size));
    const at = i * CELL_TEXELS * 4;
    table.set([...v3.scale(c, size), r * size], at);
    table.set([rng(), rng(), rng(), gem], at + 4);
    table.set([quarter[i], depth * size, 0, 0], at + 8);
    const planes = [...cell.faces].sort((a, b) => a.v.length - b.v.length).slice(-MAX_PLANES);
    table[at + 12] = planes.length;
    planes.forEach((f, k) => {
      const d = (f.d - v3.dot(f.n, c)) * size;
      // a face that is crust carries a negative distance: light cannot leave through it
      table.set([...f.n, f.tag < -1 && !gem ? -d : d], at + 16 + k * 4);
    });
    emitFaces(cell.faces, c, (f, nb, p0, p1, p2, h) => {
      const crust = f.tag < -1, flags = (crust && !gem ? 1 : 0) + (crust && nb.tag >= 0 ? 2 : 0) + (crust ? 0 : 4); // 4: a wall between two pieces
      for (const [p, e] of [[p0, h], [p1, 0], [p2, 0]]) verts.push({ p: v3.scale(p, size), n: f.n, a: nb.n, e: e * size, i, flags });
    });
    pts.forEach((p) => { radius = Math.max(radius, v3.len(p) * size); });
  });
  quarters.forEach((q) => { q.c = v3.scale(q.c, 1 / Math.max(1, q.n)); });

  // 32 bytes a vertex: position, edge distance, face normal + flags, neighbour's normal, piece
  const data = new ArrayBuffer(verts.length * 32), f32 = new Float32Array(data), i8 = new Int8Array(data);
  const snorm = (x) => Math.round(clamp(x, -1, 1) * 127);
  verts.forEach((v, k) => {
    f32.set([...v.p, v.e], k * 8);
    i8.set([...v.n.map(snorm), v.flags], k * 32 + 16);
    i8.set([...v.a.map(snorm), 0], k * 32 + 20);
    f32[k * 8 + 6] = v.i;
  });
  return {
    seed, data, vertexCount: verts.length, table, cells: cells.length, radius, corners: corners.map((p) => v3.scale(p, size)),
    top: hi[1] * size, bottom: lo[1] * size, width: (hi[0] - lo[0]) * size,
    quarters: quarters.map((q) => ({ center: q.c, top: q.hi, bottom: q.lo })),
  };
}

// ---------------------------------------------------------------- loose crystals: six pairs of parallel planes each,
// so the shader can trace light through one with six dot products a bounce
export function crystalShapes() {
  const side = (k) => { const a = (k * Math.PI) / 3; return [Math.cos(a), 0, Math.sin(a)]; };
  const tip = (deg, lean) => { const a = (deg * Math.PI) / 180, l = (lean * Math.PI) / 180; return [Math.sin(l) * Math.cos(a), Math.cos(l), Math.sin(l) * Math.sin(a)]; };
  const A = 0.866;
  return [
    [[side(0), A], [side(1), A], [side(2), A], [tip(30, 38), 0.86], [tip(150, 41), 0.84], [tip(270, 36), 0.88]],
    [[side(0), A], [side(1), A * 0.92], [side(2), A], [tip(20, 52), 0.8], [tip(200, 30), 0.92], [tip(290, 47), 0.84]],
    [[side(0), A * 0.9], [side(1), A], [side(2), A], [tip(75, 24), 0.95], [tip(180, 44), 0.86], [tip(310, 44), 0.86]],
  ].map((slabs) => {
    let faces = boxFaces(3);
    slabs.forEach(([n, d]) => { faces = clip(faces, n, d, 0); faces = clip(faces, v3.scale(n, -1), d, 0); });
    const verts = [];
    emitFaces(faces, [0, 0, 0], (f, nb, p0, p1, p2, h) => {
      for (const [p, e] of [[p0, h], [p1, 0], [p2, 0]]) verts.push(...p, e, ...f.n, ...nb.n);
    });
    return { slabs: new Float32Array(slabs.flatMap(([n, d]) => [...n, d])), data: new Float32Array(verts), vertexCount: verts.length / 10 };
  });
}
