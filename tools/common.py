"""Shared helpers for the stand-in asset tools: cairo drawing in metres,
smooth paths, colours, and drawing Saira glyph outlines without a font server."""
import math
import os

import cairocffi as cairo
import numpy as np
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, "public")
MEDIA = os.path.join(PUBLIC, "media")
FONT_FILE = os.path.join(PUBLIC, "fonts", "saira-latin.woff2")
FONT_EXT_FILE = os.path.join(PUBLIC, "fonts", "saira-latin-ext.woff2")


# ---------------------------------------------------------------- colours
def hexrgb(h, a=1.0):
    h = h.lstrip("#")
    return (int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255, a)


def mix(c1, c2, t):
    return tuple(c1[i] + (c2[i] - c1[i]) * t for i in range(len(c1)))


def shade(c, k):
    """k > 0 lightens towards white, k < 0 darkens towards black."""
    if k >= 0:
        return mix(c, (1, 1, 1, c[3] if len(c) > 3 else 1), k)
    return mix(c, (0, 0, 0, c[3] if len(c) > 3 else 1), -k)


def surface(w, h):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, int(w), int(h))
    return s, cairo.Context(s)


def surface_to_rgba(s):
    """cairo ARGB32 (premultiplied BGRA) -> straight RGBA uint8 array."""
    s.flush()
    w, h = s.get_width(), s.get_height()
    buf = np.frombuffer(s.get_data(), np.uint8).reshape(h, s.get_stride() // 4, 4)[:, :w]
    bgra = buf.astype(np.float32)
    a = bgra[..., 3:4]
    rgb = np.where(a > 0, bgra[..., :3] * 255.0 / np.maximum(a, 1), 0)
    out = np.empty((h, w, 4), np.uint8)
    out[..., 0] = np.clip(rgb[..., 2], 0, 255)
    out[..., 1] = np.clip(rgb[..., 1], 0, 255)
    out[..., 2] = np.clip(rgb[..., 0], 0, 255)
    out[..., 3] = bgra[..., 3]
    return out


def surface_to_bgr(s):
    """Opaque surface -> BGR uint8 (for OpenCV and video)."""
    s.flush()
    w, h = s.get_width(), s.get_height()
    buf = np.frombuffer(s.get_data(), np.uint8).reshape(h, s.get_stride() // 4, 4)[:, :w]
    return np.ascontiguousarray(buf[..., :3])


def rgba_to_surface(arr):
    """straight RGBA uint8 -> premultiplied cairo surface."""
    h, w = arr.shape[:2]
    a = arr[..., 3:4].astype(np.float32) / 255.0
    pre = (arr[..., :3].astype(np.float32) * a).astype(np.uint8)
    bgra = np.empty((h, w, 4), np.uint8)
    bgra[..., 0] = pre[..., 2]
    bgra[..., 1] = pre[..., 1]
    bgra[..., 2] = pre[..., 0]
    bgra[..., 3] = arr[..., 3]
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    stride = s.get_stride()
    data = np.frombuffer(s.get_data(), np.uint8).reshape(h, stride // 4, 4)
    data[:, :w] = bgra
    s.mark_dirty()
    return s


# ---------------------------------------------------------------- paths
def catmull(ctx, pts, closed=True):
    """Smooth path through points. A point given as (x, y, 'c') is a corner."""
    n = len(pts)
    if n < 2:
        return
    P = [(p[0], p[1]) for p in pts]
    corner = [len(p) > 2 and p[2] == "c" for p in pts]
    ctx.move_to(*P[0])
    last = n if closed else n - 1
    for i in range(last):
        i0, i1, i2, i3 = (i - 1) % n, i, (i + 1) % n, (i + 2) % n
        p1, p2 = P[i1], P[i2]
        p0 = P[i0] if (closed or i > 0) and not corner[i1] else p1
        p3 = P[i3] if (closed or i + 2 < n) and not corner[i2] else p2
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        ctx.curve_to(c1[0], c1[1], c2[0], c2[1], p2[0], p2[1])
    if closed:
        ctx.close_path()


def poly(ctx, pts, closed=True):
    ctx.move_to(*pts[0][:2])
    for p in pts[1:]:
        ctx.line_to(*p[:2])
    if closed:
        ctx.close_path()


def bbox(pts):
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def lin(x0, y0, x1, y1, stops):
    g = cairo.LinearGradient(x0, y0, x1, y1)
    for t, c in stops:
        g.add_color_stop_rgba(t, *c)
    return g


def rad(cx, cy, r0, r1, stops, cx1=None, cy1=None):
    g = cairo.RadialGradient(cx, cy, r0, cx if cx1 is None else cx1, cy if cy1 is None else cy1, r1)
    for t, c in stops:
        g.add_color_stop_rgba(t, *c)
    return g


def ease_out(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def ease_io(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- glyphs
class CairoPen(BasePen):
    def __init__(self, glyphset, ctx, sx, sy, ox, oy):
        super().__init__(glyphset)
        self.ctx, self.sx, self.sy, self.ox, self.oy = ctx, sx, sy, ox, oy

    def _p(self, p):
        return self.ox + p[0] * self.sx, self.oy - p[1] * self.sy

    def _moveTo(self, p):
        self.ctx.move_to(*self._p(p))

    def _lineTo(self, p):
        self.ctx.line_to(*self._p(p))

    def _curveToOne(self, p1, p2, p3):
        a, b, c = self._p(p1), self._p(p2), self._p(p3)
        self.ctx.curve_to(a[0], a[1], b[0], b[1], c[0], c[1])

    def _closePath(self):
        self.ctx.close_path()


_font_cache = {}


def saira(wght=900, wdth=62, ext=False):
    key = (wght, wdth, ext)
    if key not in _font_cache:
        f = TTFont(FONT_EXT_FILE if ext else FONT_FILE)
        _font_cache[key] = instancer.instantiateVariableFont(f, {"wght": wght, "wdth": wdth})
    return _font_cache[key]


def text_width(font, text, size, tracking=0.0):
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    upm = font["head"].unitsPerEm
    w = 0.0
    for ch in text:
        g = cmap.get(ord(ch))
        if g:
            w += hmtx[g][0] * size / upm + tracking * size
    return w - tracking * size if text else 0


def draw_text(ctx, font, text, size, x, y, tracking=0.0, skew=0.0):
    """Adds glyph outlines to the current path. (x, y) is the left baseline point
    in device space with y pointing down. skew leans the letters (radians)."""
    cmap = font.getBestCmap()
    gs = font.getGlyphSet()
    hmtx = font["hmtx"]
    upm = font["head"].unitsPerEm
    s = size / upm
    cx = x
    for ch in text:
        g = cmap.get(ord(ch))
        if not g:
            continue
        ctx.save()
        if skew:
            ctx.translate(cx, y)
            m = cairo.Matrix(1, 0, -math.tan(skew), 1, 0, 0)
            ctx.transform(m)
            pen = CairoPen(gs, ctx, s, s, 0, 0)
        else:
            pen = CairoPen(gs, ctx, s, s, cx, y)
        gs[g].draw(pen)
        ctx.restore()
        cx += hmtx[g][0] * s + tracking * size
    return cx - x
