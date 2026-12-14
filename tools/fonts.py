"""Static Saira instances for canvas text, and glyph outlines for 3D lettering."""
import json
import os
import sys

from fontTools import subset
from fontTools.pens.basePen import BasePen

sys.path.insert(0, os.path.dirname(__file__))
from common import PUBLIC, ROOT, saira


class Rec(BasePen):
    def __init__(self, gs):
        super().__init__(gs)
        self.cmds = []

    def _moveTo(self, p):
        self.cmds.append(["M", round(p[0], 1), round(p[1], 1)])

    def _lineTo(self, p):
        self.cmds.append(["L", round(p[0], 1), round(p[1], 1)])

    def _qCurveToOne(self, p1, p2):
        self.cmds.append(["Q", round(p1[0], 1), round(p1[1], 1), round(p2[0], 1), round(p2[1], 1)])

    def _curveToOne(self, p1, p2, p3):
        self.cmds.append(["C", *[round(v, 1) for v in (*p1, *p2, *p3)]])

    def _closePath(self):
        self.cmds.append(["Z"])


def glyphs(wght, wdth, chars):
    f = saira(wght, wdth)
    cmap, gs, hmtx = f.getBestCmap(), f.getGlyphSet(), f["hmtx"]
    out = {"upm": f["head"].unitsPerEm, "glyphs": {}}
    for ch in chars:
        g = cmap.get(ord(ch))
        if not g:
            continue
        pen = Rec(gs)
        gs[g].draw(pen)
        out["glyphs"][ch] = {"adv": hmtx[g][0], "cmds": pen.cmds}
    return out


def static(wght, wdth, name):
    f = saira(wght, wdth)
    path = os.path.join(PUBLIC, "fonts", name)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga"]
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=list(range(0x20, 0x7F)) + [0x2013, 0x2014, 0x2019, 0x201C, 0x201D, 0x2022, 0xB7, 0xD7])
    sub.subset(f)
    f.flavor = "woff2"
    f.save(path)
    print(name, os.path.getsize(path))


if __name__ == "__main__":
    static(900, 62, "saira-canvas-narrow.woff2")
    static(700, 100, "saira-canvas.woff2")
    data = {
        "numerals": glyphs(900, 112, "0123456789RC"),
        "letters": glyphs(900, 100, "ABCDEFGHIJKLMNOPQRSTUVWXYZ"),
    }
    with open(os.path.join(PUBLIC, "media", "glyphs.json"), "w") as fh:
        json.dump(data, fh, separators=(",", ":"))
    print("glyphs.json", os.path.getsize(os.path.join(PUBLIC, "media", "glyphs.json")))
