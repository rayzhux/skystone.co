#!/usr/bin/env python3
"""Bake the wordmark and the stage numerals into public/world/glyphs.js.

The world sets a few words as solid letters, so it needs their outlines, not a webfont. This flattens them from
Geist SemiBold (SIL Open Font License), triangulates the faces and applies the font's own kerning.

Usage: pip install fonttools skia-pathops mapbox-earcut numpy && python3 tools/glyphs.py path/to/Geist-SemiBold.ttf
"""
import json, math, pathlib, sys
import numpy as np
import mapbox_earcut as earcut
import pathops
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import RecordingPen

WORD, DIGITS = 'Skystone', '1234'
TRACKING = -40      # thousandths of an em, a little looser than the flat wordmark: solid letters need air
TOLERANCE = 0.9     # font units

font = TTFont(sys.argv[1])
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()


def curve(points, out):
    """flatten one quadratic or cubic segment, finely enough that no chord strays more than TOLERANCE"""
    n = len(points) - 1
    dev = max(math.dist(points[i], [points[0][k] + (points[n][k] - points[0][k]) * i / n for k in (0, 1)]) for i in range(1, n))
    steps = max(2, math.ceil(math.sqrt(dev / TOLERANCE) * 1.1))
    for s in range(1, steps + 1):
        t, p = s / steps, [list(q) for q in points]
        while len(p) > 1:
            p = [[a[k] + (b[k] - a[k]) * t for k in (0, 1)] for a, b in zip(p, p[1:])]
        out.append(p[0])


def outline(ch):
    # the font builds some letters from overlapping strokes (the bar of the t); a solid needs one clean outline
    path, pen = pathops.Path(), RecordingPen()
    glyphs[cmap[ord(ch)]].draw(path.getPen(glyphSet=glyphs))
    path.simplify(fix_winding=True)
    path.draw(pen)
    loops, loop = [], []
    for op, args in pen.value:
        if op == 'moveTo':
            loop = [list(args[0])]
        elif op == 'lineTo':
            loop.append(list(args[0]))
        elif op == 'curveTo':
            curve([loop[-1], *args], loop)
        elif op == 'qCurveTo':
            pts = list(args)
            for i in range(len(pts) - 1):
                end = pts[-1] if i == len(pts) - 2 else [(pts[i][k] + pts[i + 1][k]) / 2 for k in (0, 1)]
                curve([loop[-1], pts[i], end], loop)
        elif op in ('closePath', 'endPath'):
            clean = [p for i, p in enumerate(loop) if math.dist(p, loop[i - 1]) > 0.5]
            loops.append([[round(x), round(y)] for x, y in clean])
    return loops


def area(loop):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(loop, loop[1:] + loop[:1])) / 2


def bake(ch):
    loops = sorted(outline(ch), key=lambda l: -abs(area(l)))
    # outer loop anticlockwise, holes clockwise, so every wall's normal points out of the letter
    loops = [l if (area(l) > 0) == (i == 0) else l[::-1] for i, l in enumerate(loops)]
    verts = np.array([p for l in loops for p in l], dtype=np.float64)
    rings = np.cumsum([len(l) for l in loops]).astype(np.uint32)
    tris = earcut.triangulate_float64(verts, rings)
    return {'w': glyphs[cmap[ord(ch)]].width, 'loops': [[c for p in l for c in p] for l in loops], 'tris': [int(i) for i in tris]}


def kerning(a, b):
    a, b, total = cmap[ord(a)], cmap[ord(b)], 0
    for lookup in font['GPOS'].table.LookupList.Lookup if 'GPOS' in font else []:
        for st in lookup.SubTable:
            st = getattr(st, 'ExtSubTable', st)
            if st.LookupType != 2 or a not in st.Coverage.glyphs:
                continue
            if st.Format == 1:
                for rec in st.PairSet[st.Coverage.glyphs.index(a)].PairValueRecord:
                    if rec.SecondGlyph == b and rec.Value1:
                        return rec.Value1.XAdvance or 0
            else:
                rec = st.Class1Record[st.ClassDef1.classDefs.get(a, 0)].Class2Record[st.ClassDef2.classDefs.get(b, 0)]
                if rec.Value1 and getattr(rec.Value1, 'XAdvance', 0):
                    return rec.Value1.XAdvance
    return total


x, place = 0, []
for i, ch in enumerate(WORD):
    place.append(x)
    x += glyphs[cmap[ord(ch)]].width + (kerning(ch, WORD[i + 1]) + TRACKING if i + 1 < len(WORD) else 0)
data = {
    'upm': font['head'].unitsPerEm, 'cap': font['OS/2'].sCapHeight, 'word': WORD, 'x': place, 'width': x,
    'glyphs': {ch: bake(ch) for ch in dict.fromkeys(WORD + DIGITS)},
}
out = pathlib.Path(__file__).resolve().parent.parent / 'public/world/glyphs.js'
out.write_text('// Outlines of the wordmark and the stage numerals, baked from Geist SemiBold (SIL Open Font License) by tools/glyphs.py.\n'
               f'export default {json.dumps(data, separators=(",", ":"))};\n')
print(out, out.stat().st_size, 'bytes', 'positions', place, 'width', x)
