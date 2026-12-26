"""The rooms of skystone.co. Each function builds one piece of the wall; `python rooms.py name hall ...` bakes it."""
import sys, os, math, time
import numpy as np
from shapely.affinity import translate, scale as grow, affine_transform
from kit import *

FONT = os.environ.get('NAME_FONT', os.path.join(HERE, 'geist600.ttf'))   # Geist at weight 600; docs/BUILDING.md says how to make it
OUT = os.path.join(HERE, '..', '..', 'public', 'light')
rings = lambda s: [[int(round(v * 10)) for xy in list(r.coords)[:-1] for v in xy] for p in parts(s) for r in [p.exterior, *p.interiors]]


def feather(room, chart, x0, y0, x1, y1, d):
    """Let a wall chart settle into the open wall's light at its edges, so it meets the plain wall without a seam."""
    room.open = dict(chart=chart, rect=(x0, y0, x1, y1), d=d)


def sign(name, w, h, lines, size, H, T, left, track=-.035, dot=.066, gap=.034, density=.27):
    """The name. "Sky" is cut through the wall; "stone" and the sun dot stand out of it."""
    r = Room(name, w, h, density); cut, up = [], []; x = None
    for text, base, start in lines:
        g = letters(FONT, text, size, track); x0 = min(q.bounds[0] for q in g) if start is not None else 0
        ox = (start - x0) if start is not None else x
        for ch, q in zip(text, g): (cut if ch in 'Sky' and text[:3] == 'Sky' and text.index(ch) < 3 else up).append(translate(q, ox, base))
        end = ox + max(q.bounds[2] for q in g); last = base
    cut, up = unary_union(cut), unary_union(up); R = dot * size; sun_ = Point(end + gap * size + R, last - R).buffer(R, 40)
    wall = rect2(0, 0, w, h); r.poly(wall.difference(cut).difference(up).difference(sun_), 0, 1); feather(r, 0, 0, 0, w, h, .04 * w)
    r.sides(cut, 0, -T, out=-1)
    r.poly(up, H, 1, mat=FINE); r.sides(up, 0, H, out=1); r.poly(sun_, H, 1, mat=SUN); r.sides(sun_, 0, H, out=1, mat=SUN)
    far = rect2(-w, -h * .16, 2 * w, 3 * h)   # the wall goes on, and has a back
    r.ghost(far.difference(wall), 0); r.ghost(far.difference(cut), -T)
    return r, dict(cut=rings(cut), up=rings(unary_union([up, sun_])), H=H, T=T, dot=[round(v, 1) for v in (sun_.centroid.x, sun_.centroid.y, R)])


def name():
    return sign('name', 1440, 452, [('Skystone', 290, 62)], 291, H=92, T=104, left=62)


def name_tall():
    return sign('name-tall', 390, 330, [('Sky', 122, 20), ('stone', 250, 20)], 127, H=42, T=48, left=20, density=.7)


def ahead(r, x0, x1, y0, y1, top=-620, foot=1500, back=None):
    """The wall round an opening, front and back, so light meets a building and not a cardboard frame."""
    hole = rect2(x0, y0, x1, y1); big = rect2(-3000, top, 4500, foot); r.ghost(big.difference(hole), 0)
    if back is not None: r.ghost(rect2(-3000, top, 4500, y1).difference(hole), back)
    r.block((-3000, top, 0), (4500, top, 0), (4500, top, back or -100), (-3000, top, back or -100))


def hall():
    """The hall: a colonnade in the wall, a dark ceiling behind it, then a court open to the sky and a stair that climbs to it."""
    W, H, T, B, R0, R1 = 1440, 640, 130, -1900, -760, -50
    r = Room('hall', W, H, .10); X0, X1 = -580, 2020; pitch, half = 300, 36
    piers = [570 + k * pitch for k in range(-4, 6)]
    for c in piers:
        if -200 < c < 1640: r.box(c - half, c + half, 0, H, -T, 0, 'FLR', den=.16, hide='K')
        else: r.box(c - half, c + half, 0, H, -T, 0, '', hide='FLRK')
    # sill, soffit, ceiling, its bright back edge
    r.quad((X0, 0, -T), (X1 - X0, 0, 0), (0, 0, T), (0, 1, 0), den=.12)
    r.quad((X0, R1, R0), (X1 - X0, 0, 0), (0, 0, -T - R0), (0, 1, 0), den=.06); r.quad((X0, R1, -T), (X1 - X0, 0, 0), (0, -R1, 0), (0, 0, -1), den=.06)
    r.quad((X0, R1 - 34, R0), (X1 - X0, 0, 0), (0, 34, 0), (0, 0, -1), den=.06); r.block((X0, R1 - 34, R0), (X1, R1 - 34, R0), (X1, R1 - 34, -T), (X0, R1 - 34, -T))
    r.quad((X0, H, B), (X1 - X0, 0, 0), (0, 0, -B), (0, -1, 0), mat=FLOOR, den=.085)
    door = rect2(636, 2, 804, 332); back = rect2(X0, -620, X1, H)
    r.poly(back.difference(door), B, 1, den=.075); r.sides(door, B - 90, B, out=-1, den=.12)
    for x, n in ((X0, 1), (X1, -1)): r.quad((x, -620, B), (0, 0, -T - B), (0, H + 620, 0), (n, 0, 0), den=.055)
    n, rise, tread, sx0, sx1, z0 = 14, 22, 50, 470, 970, B + 90 + 13 * 50
    for k in range(n):
        y, z = H - (k + 1) * rise, z0 - k * tread; end = B if k == n - 1 else z - tread
        r.quad((sx0, y, z), (sx1 - sx0, 0, 0), (0, rise, 0), (0, 0, 1), den=.13); r.quad((sx0, y, end), (sx1 - sx0, 0, 0), (0, 0, z - end), (0, -1, 0), den=.13)
        for x, m in ((sx0, -1), (sx1, 1)): r.quad((x, y, end), (0, 0, z - end), (0, H - y, 0), (m, 0, 0), den=.10)
    ahead(r, X0, X1, 0, H, back=-T); r.ghost(back.difference(door), B - 90)
    return r, {}


# ---------------------------------------------------------------- five disciplines: five identical doorways, five ways to use the sun
PW, PH, PT = 240, 520, 60


def doorway(name, density=.22, jambs=True, back=True, top=-420):
    r = Room(name, PW, PH, density)
    if jambs:
        for x, n in ((0, 1), (PW, -1)): r.quad((x, 0, -PT), (0, 0, PT), (0, PH, 0), (n, 0, 0), den=.2)
        r.quad((0, 0, -PT), (PW, 0, 0), (0, 0, PT), (0, 1, 0), den=.2); r.quad((0, PH, -PT), (PW, 0, 0), (0, 0, PT), (0, -1, 0), mat=FLOOR, den=.2)
    hole = rect2(0, 0, PW, PH); big = rect2(-1500, top, 1900, 1300); r.ghost(big.difference(hole), 0)
    if back: r.ghost(big.difference(hole), -PT)
    return r


def disc():
    """Investment Advisory. A round room and a round opening in its roof: one disc of sun, travelling along the wall."""
    r = doorway('disc', jambs=False, top=-30); cx, cz, R, top = 150, -340, 280, -30
    ring = Point(cx, cz).buffer(R, 56); plan = ring.union(rect2(0, -200, PW, 0)); eye = Point(240, -330).buffer(60, 40)
    r.sides(plan, 0, PH, out=-1, axis='y', den=.16, skip=lambda p: p[1] > -.5); r.sides(ring, top, 0, out=-1, axis='y', den=.16)
    r.poly(plan, PH, -1, mat=FLOOR, axis='y', den=.16); r.poly(ring.difference(eye), top, 1, axis='y', den=.14); r.poly(rect2(0, -200, PW, 0).difference(ring), 0, 1, axis='y', den=.2)
    return r, {}


def order():
    """Management Consulting. A roof of even slats combs the sun into even lines."""
    r = doorway('order', top=-30); X0, X1, Z, top, n = -60, 700, -520, -30, 11
    r.quad((X0, top, Z), (560, 0, 0), (0, PH - top, 0), (0, 0, 1), den=.16); r.block((500, top, Z), (X1, top, Z), (X1, PH, Z), (500, PH, Z))
    r.quad((X0, top, Z), (0, 0, -PT - Z), (0, PH - top, 0), (1, 0, 0), den=.16); r.block((X1, top, Z), (X1, top, -PT), (X1, PH, -PT), (X1, PH, Z))
    r.quad((X0, PH, Z), (460, 0, 0), (0, 0, -PT - Z), (0, -1, 0), mat=FLOOR, den=.14); r.block((400, PH, Z), (X1, PH, Z), (X1, PH, -PT), (400, PH, -PT))
    for k in range(n + 1):
        z = Z + 40 * k - 6; a, b = max(z, Z), min(z + 12, -PT)
        r.quad((X0, top, a), (460, 0, 0), (0, 0, b - a), (0, 1, 0), den=.12); r.block((400, top, a), (X1, top, a), (X1, top, b), (400, top, b))
        for zz, m in ((a, -1), (b, 1)): r.quad((X0, top - 10, zz), (460, 0, 0), (0, 10, 0), (0, 0, m), den=.12)
        r.block((X0, top - 10, a), (X1, top - 10, a), (X1, top - 10, b), (X0, top - 10, b))
    return r, {}


def arches():
    """Programme Management. Four arched walls in line, each with its own strip of sky: many thresholds, one view."""
    r = doorway('arches', top=-60); z0, gap, th = -150, 360, 40; hole = Point(PW / 2, 214).buffer(88, 40).intersection(rect2(0, 0, PW, 214)).union(rect2(PW / 2 - 88, 213.9, PW / 2 + 88, PH))
    for k in range(4):
        z = z0 - k * (gap + th); wall = rect2(-260, -60, 500, PH)
        r.poly(wall.difference(hole), z, 1, den=.17); r.sides(hole, z - th, z, out=-1, den=.2, skip=lambda p: p[1] > PH - .5)
        r.ghost(wall.difference(hole), z - th); r.ghost(rect2(500, -60, 1900, PH), z); r.ghost(rect2(-1500, -60, -260, PH), z); r.block((-260, -60, z), (500, -60, z), (500, -60, z - th), (-260, -60, z - th))
    r.quad((-260, PH, z0 - 3 * (gap + th) - 700), (760, 0, 0), (0, 0, 700 - z0 + 3 * (gap + th) - PT), (0, -1, 0), mat=FLOOR, den=.11)
    return r, {}


def stair():
    """Implementation & Oversight. A stair that is climbed one step at a time, out into the open."""
    r = doorway('stair', top=-44); X0, X1, n, rise, tread, z0 = -24, 264, 19, 19, 34, -96
    r.quad((X0, PH, z0), (X1 - X0, 0, 0), (0, 0, -PT - z0), (0, -1, 0), mat=FLOOR)
    for k in range(n):
        y, z = PH - (k + 1) * rise, z0 - k * tread; end = z - (tread if k < n - 1 else 420)
        r.quad((X0, y, z), (X1 - X0, 0, 0), (0, rise, 0), (0, 0, 1), den=.24); r.quad((X0, y, end), (X1 - X0, 0, 0), (0, 0, z - end), (0, -1, 0), den=.24 if k < n - 1 else .1)
    zt = z0 - (n - 1) * tread - 420; r.quad((X0, -300, zt), (0, 0, -PT - zt), (0, PH + 300, 0), (1, 0, 0), den=.14); r.block((X0 - 60, -300, zt), (X0 - 60, -300, -PT), (X0 - 60, PH, -PT), (X0 - 60, PH, zt)); r.block((X0, -300, zt), (X0 - 60, -300, zt), (X0 - 60, -300, -PT), (X0, -300, -PT))
    # the low wall on the right rises with the steps
    zl, zh = -PT, z0 - (n - 1) * tread; yl, yh = PH - 130, PH - n * rise - 130; para = Polygon([(zt, yh), (zh, yh), (z0, yl), (zl, yl), (zl, PH), (zt, PH)])
    r.poly(para, X1, -1, axis='x', den=.14); r.block((X1, yh, zt), (X1 + 44, yh, zt), (X1 + 44, yh, zh), (X1, yh, zh)); r.block((X1, yh, zh), (X1 + 44, yh, zh), (X1 + 44, yl, z0), (X1, yl, z0)); r.block((X1, yl, z0), (X1 + 44, yl, z0), (X1 + 44, yl, zl), (X1, yl, zl))
    sl = (yl - yh) / (z0 - zh); return r, dict(slope=round(sl, 5))


def blade():
    """Strategic Insights. A dark room and one narrow cut in its side wall: a single upright line of light, and it moves."""
    r = doorway('blade', top=-30); X0, X1, Z, top, zs = -200, 300, -420, -30, -276; cut = rect2(zs - 6, top - 5, zs + 6, PH)
    r.quad((X0, top, Z), (X1 - X0, 0, 0), (0, PH - top, 0), (0, 0, 1), den=.17); r.quad((X0, top, Z), (0, 0, -PT - Z), (0, PH - top, 0), (1, 0, 0), den=.14)
    r.poly(rect2(Z, top, -PT, PH).difference(cut), X1, -1, axis='x', den=.15); r.sides(cut, X1, X1 + 50, out=-1, axis='x', den=.2, skip=lambda p: p[1] > PH - .5 or p[1] < top)
    for z0, z1 in ((Z, zs - 6), (zs + 6, -PT)): r.block((X1 + 50, top, z0), (X1 + 50, top, z1), (X1 + 50, PH, z1), (X1 + 50, PH, z0))
    r.quad((X0, PH, Z), (X1 + 50 - X0, 0, 0), (0, 0, -PT - Z), (0, -1, 0), mat=FLOOR, den=.15); r.quad((X0, top, Z), (X1 + 50 - X0, 0, 0), (0, 0, -PT - Z), (0, 1, 0), den=.12)
    return r, {}


# ---------------------------------------------------------------- clients: four standing stones on a terrace over the water
def stones():
    W, H, T = 1440, 540, 90; r = Room('stones', W, H, .2)
    r.quad((-300, 0, -T), (2040, 0, 0), (0, 0, T), (0, 1, 0), den=.06); r.quad((-300, H, -T), (2040, 0, 0), (0, 0, T), (0, -1, 0), mat=FLOOR, den=.1)
    beam = rect2(-3000, -70, 4500, 0); r.ghost(beam, 0); r.ghost(beam, -T); r.block((-3000, -70, 0), (4500, -70, 0), (4500, -70, -T), (-3000, -70, -T))
    slab = lambda cx, w, h, y=0: rect2(cx - w / 2, H - y - h, cx + w / 2, H - y)
    def stone(cx, shape, z, d):   # each is turned to the afternoon sun, so that one face is in light and one in shade
        with r.turned(-32, cx, z): r.poly(shape, z, 1); r.sides(shape, z - d, z, out=1, skip=lambda p: p[1] > H - .5); r.ghost(shape, z - d)
    a, b, c, d = 190, 545, 899, 1250
    stone(a, slab(a, 176, 410).difference(Point(a, H - 268).buffer(54, 40)), -230, 78)
    for cx, h, z in ((b - 70, 400, -250), (b, 330, -210), (b + 70, 368, -270)): stone(cx, slab(cx, 46, h), z, 62)
    stone(c, unary_union([slab(c, 190, 150), slab(c, 128, 285), slab(c, 66, 410)]), -230, 92)
    stone(d, slab(d, 188, 404).difference(rect2(d - 40, H - 312, d + 40, H + 1)), -230, 72)
    r.quad((-300, H, -760), (2040, 0, 0), (0, 0, 760 - T), (0, -1, 0), mat=FLOOR, den=.15)
    r.quad((-1500, H, -1150), (4440, 0, 0), (0, 0, 390), (0, -1, 0), mat=FLOOR, den=.03)
    for x0, x1 in ((-1500, -300), (1740, 2940)): r.quad((x0, H, -760), (x1 - x0, 0, 0), (0, 0, 760), (0, -1, 0), mat=FLOOR, den=.03)
    return r, {}


# ---------------------------------------------------------------- contact: a long court of still water, and a half circle that the water completes
def court():
    """A kerb runs round the pool at one height; the far wall stands in the water and opens in a half circle."""
    W, H, T, L = 1440, 640, 90, 654; r = Room('court', W, H, .1); X0, X1, B, top, R, K = 60, 1380, -2200, -150, 388, 150
    r.quad((-300, 0, -T), (2040, 0, 0), (0, 0, T), (0, 1, 0), den=.06)
    beam = rect2(-3000, -70, 4500, 0); r.ghost(beam, 0); r.ghost(beam, -T); r.block((-3000, -70, 0), (4500, -70, 0), (4500, -70, -T), (-3000, -70, -T))
    half = Point(W / 2, L).buffer(R, 64).intersection(rect2(-2000, -2000, 4000, L)); end = rect2(X0, top, X1, L + 24)
    r.poly(end.difference(half), B, 1, den=.13); r.sides(half, B - 120, B, out=-1, den=.12, skip=lambda p: p[1] > L - .5); r.ghost(end.difference(half), B - 120)
    for x, n, o in ((X0, 1, -80), (X1, -1, 80)):
        r.quad((x, top, B), (0, 0, -T - B), (0, H - top, 0), (n, 0, 0), den=.075); r.block((x + o, top, B), (x + o, top, -T), (x + o, H, -T), (x + o, H, B)); r.block((x, top, B), (x + o, top, B), (x + o, top, -T), (x, top, -T))
        r.quad((min(x, x + n * -400), 0, -T), (400, 0, 0), (0, H, 0), (0, 0, 1), den=.03)
    # the kerb: along both sides, and across the front as the sill of the opening
    for x0, x1, e, n in ((X0, X0 + K, X0 + K, 1), (X1 - K, X1, X1 - K, -1)):
        r.quad((x0, H, B), (x1 - x0, 0, 0), (0, 0, -T - B), (0, -1, 0), mat=FLOOR, den=.07); r.quad((e, H, B), (0, 0, -T - B), (0, L + 6 - H, 0), (n, 0, 0), den=.07)
    r.quad((-300, H, -T), (2040, 0, 0), (0, 0, T), (0, -1, 0), mat=FLOOR, den=.06)
    # the water, as far as the light is concerned: dark, and level
    r.tris += [((X0, -L, -T), (X1, -L, -T), (X1, -L, B - 120), (.10, .12, .13)), ((X0, -L, -T), (X1, -L, B - 120), (X0, -L, B - 120), (.10, .12, .13))]
    return r, dict(water=L, pool=[X0 + K, X1 - K, -T, B - 120])


ROOMS = dict(name=name, name_tall=name_tall, hall=hall, disc=disc, order=order, arches=arches, stair=stair, blade=blade, stones=stones, court=court)

if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('-')]; paths = next((int(a[2:]) for a in sys.argv if a.startswith('-n')), 400)
    for k in args or ROOMS:
        t = time.time(); room, extra = ROOMS[k](); room.bake(paths)
        o = getattr(room, 'open', None)
        if o:   # settle the wall into its open-air light near the border of the room
            c = room.charts[o['chart']]; x, y = c['at']; hh, ww = c['valid'].shape; x0, y0, x1, y1 = o['rect']; X, Y = np.meshgrid(np.linspace(x0, x1, ww), np.linspace(y0, y1, hh))
            e = np.minimum(np.minimum(X - x0, x1 - X), np.minimum(Y - y0, y1 - Y)) / o['d']; e = np.clip(e, 0, 1); e = (e * e * (3 - 2 * e))[..., None]
            for i in range(len(room.light)):
                q = .5763 if i == 0 else .5 if i == 1 else 0; a = room.light[i]; P_ = PAD
                full = np.pad(e, ((P_, P_), (P_, P_), (0, 0)), mode='edge'); s = np.s_[y - P_:y + hh + P_, x - P_:x + ww + P_]; a[s] = q + (a[s] - q) * full
        room.write(OUT, extra); print(f'  {time.time() - t:.0f} s')
