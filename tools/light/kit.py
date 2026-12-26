"""Geometry kit for the rooms: builds surfaces, lays their lightmap charts out in one atlas, runs the tracer
and writes what the page loads.

Everything is in design pixels: x to the right, y DOWN the page, z OUT of the wall towards the reader.
The page plane is z = 0. Inside, y is flipped so that up is positive, which is what the tracer and the page use.
"""
import contextlib, json, math, os, subprocess, tempfile
import numpy as np
import shapely
from shapely.geometry import Polygon, MultiPolygon, Point, box as rect2
from shapely.ops import unary_union
import mapbox_earcut as earcut
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
TRACE = os.environ.get('TRACE', os.path.join(HERE, 'trace'))   # trace.cpp, compiled
PAD = 2                                   # texels of margin round every chart, for smooth filtering
# ---------------------------------------------------------------- the sun: Dubai, 21 December
LAT, DEC = math.radians(25.2), math.radians(-23.44)
KEYS = [7.2, 7.9, 8.7, 9.8, 12.0, 14.2, 15.3, 16.1, 16.8]   # solar hours at which bounced light is traced


def sun(t):
    """Unit vector towards the sun at solar hour t, as seen from a wall that faces due south."""
    h = math.radians((t - 12) * 15)
    e = -math.cos(DEC) * math.sin(h)
    n = math.cos(LAT) * math.sin(DEC) - math.sin(LAT) * math.cos(DEC) * math.cos(h)
    u = math.sin(LAT) * math.sin(DEC) + math.cos(LAT) * math.cos(DEC) * math.cos(h)
    return (e, u, -n)


# ---------------------------------------------------------------- materials (linear albedo used for bounced light)
STONE, SUN, FLOOR, BRONZE, DARK, FINE = 0, 1, 2, 3, 4, 5
ALBEDO = {STONE: (.775, .735, .665), SUN: (.90, .34, .085), FLOOR: (.62, .585, .525), BRONZE: (.30, .19, .10), DARK: (.035, .037, .045), FINE: (.835, .80, .735)}


class Room:
    def __init__(self, name, w, h, density=.2):
        self.name, self.w, self.h, self.den = name, w, h, density
        self.pos, self.nor, self.uv, self.tex, self.mat, self.idx = [], [], [], [], [], []
        self.charts, self.hidden, self.tris = [], [], []
        self.spin = None

    @contextlib.contextmanager
    def turned(self, degrees, x, z):
        """Everything built inside this block is turned round an upright axis at (x, z). Above 0 a front turns to the right."""
        a = math.radians(degrees); self.spin = (math.cos(a), math.sin(a), x, z); yield; self.spin = None

    def _turn(self, v, place=True):
        if not self.spin: return v
        c, s, x, z = self.spin; v = np.asarray(v, float); X, Z = (v[..., 0] - x, v[..., 2] - z) if place else (v[..., 0], v[..., 2])
        return np.stack([X * c + Z * s + (x if place else 0), v[..., 1], Z * c - X * s + (z if place else 0)], -1)

    # -- low level -------------------------------------------------------------
    def _mesh(self, P, N, UV, TX, I, mat, chart):
        b = len(self.pos); P, N = [self._turn(p) for p in P], [self._turn(n, False) for n in N]
        for p, n, uv, tx in zip(P, N, UV, TX):
            self.pos.append((p[0], -p[1], p[2])); self.nor.append((n[0], -n[1], n[2])); self.uv.append((chart, uv[0], uv[1])); self.tex.append(tx); self.mat.append(mat)
        for a, c, d in I:
            pa, pc, pd = (np.array(self.pos[b + k]) for k in (a, c, d))
            if np.dot(np.cross(pc - pa, pd - pa), self.nor[b + a]) < 0: c, d = d, c
            self.idx += [b + a, b + c, b + d]
            self.tris.append((self.pos[b + a], self.pos[b + c], self.pos[b + d], ALBEDO[mat]))

    def _chart(self, S, N, valid):
        """S, N: (rows, cols, 3) sample positions and normals; valid: (rows, cols)."""
        self.charts.append(dict(S=self._turn(S), N=self._turn(N, False), valid=valid)); return len(self.charts) - 1

    # -- surfaces ----------------------------------------------------------------
    def quad(self, o, u, v, n, mat=STONE, den=None, seg=1):
        """A flat rectangle: corner o, edges u and v, normal n."""
        o, u, v, n = (np.array(q, float) for q in (o, u, v, n)); den = den or self.den
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        nu, nv = max(2, math.ceil(lu * den) + 1), max(2, math.ceil(lv * den) + 1)
        iu, iv = min(.35, .1 * lu) / lu, min(.35, .1 * lv) / lv
        a, b = np.meshgrid(np.clip(np.linspace(0, 1, nu), iu, 1 - iu), np.clip(np.linspace(0, 1, nv), iv, 1 - iv))
        S = o + a[..., None] * u + b[..., None] * v
        c = self._chart(S, np.broadcast_to(n, S.shape), np.ones((nv, nu), bool))
        P = [o, o + u, o + u + v, o + v]; UV = [(0, 0), (nu - 1, 0), (nu - 1, nv - 1), (0, nv - 1)]
        # keep the stone's grain continuous between neighbouring faces: texture space is the face's own plane
        self._mesh(P, [n] * 4, UV, [self._tx(p, n) for p in P], [(0, 1, 2), (0, 2, 3)], mat, c)

    @staticmethod
    def _tx(p, n):
        a = np.abs(n)
        if a[2] >= a[0] and a[2] >= a[1]: return (p[0], p[1])
        if a[0] >= a[1]: return (p[2], p[1])
        return (p[0], p[2])

    def poly(self, shape, z, n=1, mat=STONE, den=None, axis='z'):
        """A flat shape with holes. axis z: shape in (x, y) at depth z. axis x: shape in (z, y) at x = z. axis y: shape in (x, z) at y = z."""
        den = den or self.den
        to = {'z': lambda a, b: (a, b, z), 'x': lambda a, b: (z, b, a), 'y': lambda a, b: (a, z, b)}[axis]
        N = {'z': (0, 0, n), 'x': (n, 0, 0), 'y': (0, n, 0)}[axis]
        for p in parts(shape):
            x0, y0, x1, y1 = p.bounds; nu, nv = max(2, math.ceil((x1 - x0) * den) + 1), max(2, math.ceil((y1 - y0) * den) + 1)
            gx, gy = np.meshgrid(np.linspace(x0, x1, nu), np.linspace(y0, y1, nv)); cell = max((x1 - x0) / (nu - 1), (y1 - y0) / (nv - 1))
            inner = p.buffer(-.35, join_style=2); inner = p if inner.is_empty else inner
            pts = shapely.points(gx.ravel(), gy.ravel()); shapely.prepare(inner)
            inside = shapely.contains(inner, pts); d = shapely.distance(inner, pts); near = (~inside) & (d < 2.6 * cell)
            q = np.stack([gx.ravel(), gy.ravel()], -1)
            if near.any():
                ln = shapely.shortest_line(inner, pts[near]); q[near] = shapely.get_coordinates(ln)[::2]
            S = np.stack(np.broadcast_arrays(*to(q[:, 0], q[:, 1])), -1).reshape(nv, nu, 3).astype(float)
            c = self._chart(S, np.broadcast_to(np.array(N, float), S.shape), (inside | near).reshape(nv, nu))
            rings = [np.array(p.exterior.coords)[:-1]] + [np.array(r.coords)[:-1] for r in p.interiors]
            v = np.vstack(rings); I = earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype(np.uint32)).reshape(-1, 3)
            UV = [((a - x0) / (x1 - x0) * (nu - 1), (b - y0) / (y1 - y0) * (nv - 1)) for a, b in v]
            P = [to(a, b) for a, b in v]
            self._mesh(P, [N] * len(v), UV, [self._tx(q, N) for q in P], [tuple(map(int, t)) for t in I], mat, c)

    def sides(self, shape, z0, z1, out=1, mat=STONE, den=None, axis='z', corner=32, maxrun=460, skip=None):
        """Walls that follow a shape's outline between two depths. out = 1: normals point away from the shape."""
        den = den or self.den
        to = {'z': lambda a, b, z: (a, b, z), 'x': lambda a, b, z: (z, b, a), 'y': lambda a, b, z: (a, z, b)}[axis]
        for p in parts(shape):
            p = shapely.geometry.polygon.orient(p)
            for ring in [p.exterior] + list(p.interiors):
                c = np.array(ring.coords)[:-1]; keep = np.linalg.norm(c - np.roll(c, 1, 0), axis=1) > 1e-4; c = c[keep]; m = len(c)
                e = np.roll(c, -1, 0) - c; L = np.linalg.norm(e, axis=1); d = e / L[:, None]; en = np.stack([d[:, 1], -d[:, 0]], 1) * out   # outward normal of a ccw ring
                turn = np.degrees(np.arccos(np.clip((d * np.roll(d, 1, 0)).sum(1), -1, 1))); corners = [i for i in range(m) if turn[i] > corner]
                start = corners[0] if corners else 0; runs, cur = [], [start]
                gone = [bool(skip and skip((c[i] + c[(i + 1) % m]) / 2)) for i in range(m)]
                for k in range(1, m + 1):
                    if gone[(start + k - 1) % m]: runs.append(cur); cur = [(start + k) % m]; continue
                    i = (start + k) % m; cur.append(i)
                    if k == m or i in corners or sum(L[j] for j in cur[:-1]) * den > maxrun: runs.append(cur); cur = [i]
                for r in runs:
                    if len(r) < 2: continue
                    seg = r[:-1]; pts = c[r]; s = np.concatenate([[0], np.cumsum(L[seg])]); nn = []
                    for k, i in enumerate(r):
                        a = en[seg[k - 1]] if k > 0 else (en[(i - 1) % m] if i not in corners and not gone[(i - 1) % m] else en[seg[0]])
                        b = en[seg[k]] if k < len(seg) else (en[i] if i not in corners and not gone[i] else en[seg[-1]])
                        q = a + b; nn.append(q / np.linalg.norm(q))
                    nn = np.array(nn); nu, nv = max(2, math.ceil(s[-1] * den) + 1), max(2, math.ceil(abs(z1 - z0) * den) + 1)
                    q = np.clip(np.linspace(0, s[-1], nu), min(.3, .1 * s[-1]), s[-1] - min(.3, .1 * s[-1])); h = abs(z1 - z0); g = np.clip(np.linspace(0, h, nv), min(.35, .1 * h), h - min(.35, .1 * h))
                    px, py = np.interp(q, s, pts[:, 0]), np.interp(q, s, pts[:, 1]); nx, ny = np.interp(q, s, nn[:, 0]), np.interp(q, s, nn[:, 1]); l = np.hypot(nx, ny)
                    S = np.empty((nv, nu, 3)); N = np.empty((nv, nu, 3))
                    for j in range(nv):
                        z = z0 + (z1 - z0) * g[j] / h; S[j] = np.stack(np.broadcast_arrays(*to(px, py, z)), -1); N[j] = np.stack(np.broadcast_arrays(*to(nx / l, ny / l, 0.)), -1)
                    ch = self._chart(S, N, np.ones((nv, nu), bool)); P, NN, UV, TX, I = [], [], [], [], []
                    for k in range(len(r)):
                        for z, v in ((z0, 0), (z1, nv - 1)):
                            P.append(to(pts[k][0], pts[k][1], z)); NN.append(to(nn[k][0], nn[k][1], 0.)); UV.append((s[k] / s[-1] * (nu - 1), v)); TX.append((s[k], z))
                    for k in range(len(r) - 1): I += [(2 * k, 2 * k + 1, 2 * k + 3), (2 * k, 2 * k + 3, 2 * k + 2)]
                    self._mesh(P, NN, UV, TX, I, mat, ch)

    def box(self, x0, x1, y0, y1, z0, z1, faces='LRTBFK', mat=STONE, den=None, hide=''):
        """An axis-aligned block. Faces: Left, Right, Top, Bottom, Front, bacK. Faces in `hide` only block light."""
        X, Y, Z = x1 - x0, y1 - y0, z1 - z0
        F = {'L': ((x0, y0, z0), (0, 0, Z), (0, Y, 0), (-1, 0, 0)), 'R': ((x1, y0, z0), (0, 0, Z), (0, Y, 0), (1, 0, 0)),
             'T': ((x0, y0, z0), (X, 0, 0), (0, 0, Z), (0, -1, 0)), 'B': ((x0, y1, z0), (X, 0, 0), (0, 0, Z), (0, 1, 0)),
             'F': ((x0, y0, z1), (X, 0, 0), (0, Y, 0), (0, 0, 1)), 'K': ((x0, y0, z0), (X, 0, 0), (0, Y, 0), (0, 0, -1))}
        for k in faces: self.quad(*F[k], mat=mat, den=den)
        for k in hide:
            o, u, v, _ = (np.array(q, float) for q in F[k]); self.block(o, o + u, o + u + v, o + v, mat=mat)

    def block(self, *corners, mat=STONE):
        """Something the reader never sees that still blocks and bounces light."""
        q = [(c[0], -c[1], c[2]) for c in (self._turn(c) for c in corners)]
        for i in range(1, len(q) - 1): self.tris.append((q[0], q[i], q[i + 1], ALBEDO[mat]))

    def ghost(self, shape, z, mat=STONE):
        for p in parts(shape):
            rings = [np.array(p.exterior.coords)[:-1]] + [np.array(r.coords)[:-1] for r in p.interiors]; v = np.vstack(rings)
            for t in earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype(np.uint32)).reshape(-1, 3): self.block(*[(v[i][0], v[i][1], z) for i in t], mat=mat)

    # -- atlas, bake, write ------------------------------------------------------
    def pack(self):
        items = sorted(range(len(self.charts)), key=lambda i: -self.charts[i]['valid'].shape[0]); size = 64
        area = sum((c['valid'].shape[0] + 2 * PAD) * (c['valid'].shape[1] + 2 * PAD) for c in self.charts); widest = max(c['valid'].shape[1] for c in self.charts) + 2 * PAD
        W = max(int(math.ceil(max(widest, math.sqrt(area * 1.08)) / 16) * 16), 64)
        shelves, y = [], 0
        for i in items:
            h, w = (d + 2 * PAD for d in self.charts[i]['valid'].shape)
            for s in shelves:
                if s['x'] + w <= W and h <= s['h']: self.charts[i]['at'] = (s['x'] + PAD, s['y'] + PAD); s['x'] += w; break
            else:
                shelves.append(dict(x=w, y=y, h=h)); self.charts[i]['at'] = (PAD, y + PAD); y += h
        self.W, self.H = W, int(math.ceil(y / 16) * 16)

    def bake(self, paths=512, bounces=9, keys=KEYS):
        self.pack(); S, N = [], []
        for c in self.charts:
            v = c['valid']; S.append(c['S'][v]); N.append(c['N'][v])
        S, N = np.vstack(S).astype(np.float32), np.vstack(N).astype(np.float32); S = S * (1, -1, 1); N = N * (1, -1, 1)
        T = np.array([[*a, *b, *c, *rho, 0] for a, b, c, rho in self.tris], np.float32); D = np.array([sun(t) for t in keys], np.float32)
        with tempfile.TemporaryDirectory() as tmp:
            with open(f'{tmp}/s', 'wb') as f:
                np.array([len(T), len(S), len(D)], np.int32).tofile(f); T.tofile(f); np.hstack([S, N]).astype(np.float32).tofile(f); D.tofile(f)
            subprocess.run([TRACE, f'{tmp}/s', f'{tmp}/o', str(paths), str(bounces)], check=True)
            R = np.fromfile(f'{tmp}/o', np.float32).reshape(len(S), 2 + len(D), 3)
        A = np.zeros((2 + len(D), self.H, self.W, 3), np.float32); k = 0
        for c in self.charts:
            v = c['valid']; n = int(v.sum()); img = np.zeros((2 + len(D), *v.shape, 3), np.float32); img[:, v] = R[k:k + n].transpose(1, 0, 2); k += n
            img = settle(fill(img, v), v); img = np.pad(img, ((0, 0), (PAD, PAD), (PAD, PAD), (0, 0)), mode='edge'); x, y = c['at']
            A[:, y - PAD:y - PAD + img.shape[1], x - PAD:x - PAD + img.shape[2]] = img
        self.light = A; return self

    def write(self, out, extra=None, quality=92):
        """name.json: the mesh. name.webp: every light, stacked top to bottom, square-root encoded."""
        os.makedirs(out, exist_ok=True); A = self.light; scale = [float(np.quantile(a, .9995) * 1.02 + 1e-4) for a in A]
        Y = np.vstack([np.sqrt(np.clip(a / s, 0, 1)) for a, s in zip(A, scale)])
        rng = np.random.default_rng(7); img = (np.clip(Y * 255 + rng.random(Y.shape) * .6 + .2, 0, 255)).astype(np.uint8)
        Image.fromarray(img).save(f'{out}/{self.name}.webp', quality=quality, method=6)
        uv = [((self.charts[c]['at'][0] + u + .5) / self.W, (self.charts[c]['at'][1] + v + .5) / self.H) for c, u, v in self.uv]
        r = lambda a, k: [int(round(q * k)) for p in a for q in p]
        meta = dict(name=self.name, w=self.w, h=self.h, atlas=[self.W, self.H], range=[round(s, 5) for s in scale], keys=KEYS,
                    pos=r(self.pos, 10), nor=r(self.nor, 100), uv=r(uv, 65535), tex=r(self.tex, 1), mat=self.mat, idx=self.idx, **(extra or {}))
        json.dump(meta, open(f'{out}/{self.name}.json', 'w'), separators=(',', ':'))
        print(f'{self.name}: {len(self.pos)} vertices, {len(self.idx) // 3} triangles, atlas {self.W}x{self.H}, '
              f'{os.path.getsize(f"{out}/{self.name}.json") // 1024} KB mesh, {os.path.getsize(f"{out}/{self.name}.webp") // 1024} KB light')


def parts(s): return [s] if s.geom_type == 'Polygon' else [g for g in getattr(s, 'geoms', []) if g.geom_type == 'Polygon' and g.area > 1e-6]


def fill(img, v):
    """Grow known texels outwards until the chart is full."""
    v = v.copy()
    while not v.all():
        acc = np.zeros_like(img); n = np.zeros(v.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            vv = np.zeros_like(v); ys, yd = slice(max(0, -dy), v.shape[0] - max(0, dy)), slice(max(0, dy), v.shape[0] - max(0, -dy)); xs, xd = slice(max(0, -dx), v.shape[1] - max(0, dx)), slice(max(0, dx), v.shape[1] - max(0, -dx))
            vv[yd, xd] = v[ys, xs]; tmp = np.zeros_like(img); tmp[:, yd, xd] = img[:, ys, xs]; acc += tmp * vv[None, ..., None]; n += vv
        new = (~v) & (n > 0)
        if not new.any(): break
        img[:, new] = acc[:, new] / n[new][None, :, None]; v |= new
    return img


def settle(img, v):
    """Take the last of the sampling noise out: a small blur that keeps to the chart and backs off where light really changes."""
    if min(v.shape) < 4: return img
    lum = img.mean(-1, keepdims=True); out = np.zeros_like(img); wsum = np.zeros_like(lum); p = lambda a, dy, dx: np.pad(a, ((0, 0), (2, 2), (2, 2), (0, 0)), mode='edge')[:, 2 + dy:2 + dy + v.shape[0], 2 + dx:2 + dx + v.shape[1]]
    sig = .035 * lum + .004
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            q = p(img, dy, dx); l = q.mean(-1, keepdims=True); w = math.exp(-(dx * dx + dy * dy) / 3.2) * np.exp(-((l - lum) / (sig * 3)) ** 2); out += q * w; wsum += w
    return out / wsum


# ---------------------------------------------------------------- lettering
def letters(font, text, size, track=0.0, flat=9):
    """Outlines of each letter as shapes, y down, baseline at 0, starting at x = 0."""
    from fontTools.ttLib import TTFont
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    f = TTFont(font); gs = f.getGlyphSet(); cm = f.getBestCmap(); upm = f['head'].unitsPerEm; k = size / upm; x = 0; out = []
    for ch in text:
        g = cm[ord(ch)]; pen = DecomposingRecordingPen(gs); gs[g].draw(pen); cs, cur = [], []
        for op, a in pen.value:
            if op == 'moveTo': cur = [a[0]]
            elif op == 'lineTo': cur.append(a[0])
            elif op == 'qCurveTo':
                p0 = cur[-1]
                for i in range(len(a) - 1):
                    c = a[i]; e = a[i + 1] if i == len(a) - 2 else ((a[i][0] + a[i + 1][0]) / 2, (a[i][1] + a[i + 1][1]) / 2)
                    for t in np.linspace(0, 1, flat + 1)[1:]: cur.append(tuple((1 - t) ** 2 * p0[j] + 2 * (1 - t) * t * c[j] + t * t * e[j] for j in (0, 1)))
                    p0 = e
            elif op == 'curveTo':
                p0 = cur[-1]; b, c, e = a
                for t in np.linspace(0, 1, flat + 5)[1:]: cur.append(tuple((1 - t) ** 3 * p0[j] + 3 * (1 - t) ** 2 * t * b[j] + 3 * (1 - t) * t * t * c[j] + t ** 3 * e[j] for j in (0, 1)))
            elif op in ('closePath', 'endPath'): cs.append(cur)
        def area(c): c = np.array(c); return .5 * float(np.sum(c[:, 0] * np.roll(c[:, 1], -1) - np.roll(c[:, 0], -1) * c[:, 1]))
        cs = [c for c in cs if len(c) > 2 and abs(area(c)) > 1]; sgn = np.sign(area(max(cs, key=lambda c: abs(area(c)))))
        s = unary_union([Polygon(c).buffer(0) for c in cs if np.sign(area(c)) == sgn]); holes = [Polygon(c).buffer(0) for c in cs if np.sign(area(c)) != sgn]
        if holes: s = s.difference(unary_union(holes))
        out.append(shapely.affinity.affine_transform(s, [k, 0, 0, -k, x * k, 0])); x += f['hmtx'][g][0] + track * upm
    return out
