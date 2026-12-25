"""Builds public/type/skystone-elastic.woff2, a variable font with a weight and a width axis, from the outlines that
outlines.mjs writes. Needs fonttools and brotli: pip install fonttools brotli

Usage: node tools/font/outlines.mjs | python3 tools/font/build.py public/type/skystone-elastic.woff2
"""
import json
import sys

from fontTools import varLib
from fontTools.designspaceLib import AxisDescriptor, DesignSpaceDocument, SourceDescriptor
from fontTools.fontBuilder import FontBuilder
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphCoordinates
from fontTools.ttLib.tables import ttProgram

FAMILY = "Skystone Elastic"
DEFAULT = (900, 100)

data = json.load(sys.stdin)
names = {ch: ("uni%04X" % ord(ch)) for ch in data["masters"][0]["glyphs"]}
order = [".notdef", *names.values()]

cmap = {ord(ch): name for ch, name in names.items()}
cmap.update({ord(ch.lower()): name for ch, name in names.items() if ch.isalpha()})  # there is only one case
cmap[0xA0] = names[" "]


def area(points):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:] + points[:1]))


# strokes overlap, so all of them have to run the same way round; the heavy, normal width decides which way that is
ref = next(m for m in data["masters"] if (m["wght"], m["wdth"]) == DEFAULT)
flip = {ch: [area(c) > 0 for c in g["contours"]] for ch, g in ref["glyphs"].items()}


def outline(ch, glyph):
    g = Glyph()
    xy, flags, ends = [], [], []
    for contour, turn in zip(glyph["contours"], flip[ch]):
        pts = contour[::-1] if turn else contour
        xy += [(round(x), round(y)) for x, y, _ in pts]
        flags += [on for _, _, on in pts]
        ends.append(len(xy) - 1)
    g.numberOfContours = len(ends)
    if ends:
        g.coordinates = GlyphCoordinates(xy)
        g.flags = bytearray(f | (0x40 if i == 0 else 0) for i, f in enumerate(flags))  # 0x40: the contours overlap
        g.endPtsOfContours = ends
        g.program = ttProgram.Program()
        g.program.fromBytecode([])
    return g


def build(master):
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    glyphs = {".notdef": Glyph()}
    glyphs[".notdef"].numberOfContours = 0
    metrics = {".notdef": (300, 0)}
    for ch, g in master["glyphs"].items():
        glyphs[names[ch]] = outline(ch, g)
        xs = [p[0] for c in g["contours"] for p in c]
        metrics[names[ch]] = (round(g["advance"]), round(min(xs)) if xs else 0)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    cap = data["cap"]
    fb.setupHorizontalHeader(ascent=cap, descent=0)
    fb.setupNameTable({"familyName": FAMILY, "styleName": "Regular", "uniqueFontIdentifier": FAMILY, "fullName": FAMILY, "psName": "SkystoneElastic", "version": "Version 1.000"})
    fb.setupOS2(version=4, sTypoAscender=cap, sTypoDescender=0, sTypoLineGap=0, usWinAscent=cap + 40, usWinDescent=40, sCapHeight=cap, sxHeight=cap, fsSelection=0x80 | 0x40, usWeightClass=900)
    fb.setupPost(keepGlyphNames=False)
    return fb.font


ds = DesignSpaceDocument()
for tag, name, low, default, high in (("wght", "Weight", 100, DEFAULT[0], 900), ("wdth", "Width", 25, DEFAULT[1], 300)):
    ds.addAxis(AxisDescriptor(tag=tag, name=name, minimum=low, default=default, maximum=high))
for m in data["masters"]:
    ds.addSource(SourceDescriptor(font=build(m), location={"Weight": m["wght"], "Width": m["wdth"]}, familyName=FAMILY))
font, _, _ = varLib.build(ds)
font.flavor = "woff2"
font.recalcTimestamp = False  # the same letters give the same file
font["head"].created = font["head"].modified = 3881001600  # 25 December 2026, counted from 1904
font.save(sys.argv[1])
print(f"{sys.argv[1]}: {len(order)} glyphs")
