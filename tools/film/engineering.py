"""Stand-in engineering film: the 1390 comes apart, its parts are named, it goes back
together. 300 frames at 1920x1080, written as JPEG to the output folder.

    python3 tools/film/engineering.py tools/out/eng_raw [--only 0,120,299]
"""
import math
import os
import sys

import cairocffi as cairo
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import cv2
from bikes import BIKES, Painter
from common import draw_text, ease_io, hexrgb, lin, rad, saira, surface, surface_to_bgr, surface_to_rgba, text_width

W, H = 1920, 1080
N = 300
S = 500.0                    # px per metre
GROUND = 900.0
CX_M = 0.74                  # metre x that sits in the middle of the frame
OX = W / 2 - CX_M * S

ORDER = ["bars_far", "fork_far", "rear_wheel", "front_wheel", "swingarm", "engine", "exhaust",
         "frame", "seat", "tank", "fork", "headlight", "bars"]
# where each part flies to (metres) and how much it turns (radians)
OFFSET = {
    "rear_wheel": (-0.56, -0.02, 0.0), "front_wheel": (0.58, -0.02, 0.0),
    "fork": (0.36, 0.16, 0.05), "fork_far": (0.36, 0.16, 0.05),
    "headlight": (0.66, 0.26, 0.04), "bars": (0.22, 0.44, -0.05), "bars_far": (0.22, 0.44, -0.05),
    "tank": (0.04, 0.46, -0.03), "seat": (-0.36, 0.38, 0.04), "frame": (0.0, 0.16, 0.0),
    "engine": (0.02, -0.10, 0.0), "exhaust": (0.10, -0.26, 0.02), "swingarm": (-0.32, -0.12, -0.03),
}
DELAY = {"rear_wheel": 0, "front_wheel": 2, "tank": 5, "seat": 8, "headlight": 10, "fork": 12, "fork_far": 12,
         "bars": 14, "bars_far": 14, "exhaust": 16, "swingarm": 18, "frame": 20, "engine": 22}
# name, part, anchor on the part (metres), label box position (px, top-left)
LABELS = [
    ("FUEL TANK", "17.5 L", "tank", (0.90, 1.00), (640, 80)),
    ("TRELLIS FRAME", "CHROMOLY STEEL", "frame", (0.93, 0.86), (250, 450)),
    ("WP APEX FORKS", "FULLY ADJUSTABLE", "fork", (1.25, 0.62), (1360, 150)),
    ("LED HEADLIGHT", "SPLIT LENS", "headlight", (1.33, 0.90), (1600, 420)),
    ("LC8 V-TWIN", "1350 CC  190 HP", "engine", (0.82, 0.38), (450, 975)),
    ("SWINGARM", "SINGLE-SIDED", "swingarm", (0.30, 0.43), (60, 950)),
    ("EXHAUST", "UNDERSLUNG", "exhaust", (0.50, 0.18), (1180, 975)),
    ("CAST WHEELS", "17 IN, TWIN DISCS", "front_wheel", (1.48, 0.46), (1590, 965)),
]


def to_px(x, y):
    return OX + x * S, GROUND - y * S


def render_parts():
    spec = BIKES["1390-super-duke-r"]
    parts = {}
    for g in ORDER:
        s, c = surface(W, H)
        c.translate(OX, GROUND)
        c.scale(S, -S)
        spec["fn"](Painter(c, spec["palette"], "color", only={g}))
        rgba = surface_to_rgba(s)
        ys, xs = np.nonzero(rgba[..., 3] > 0)
        if len(xs) == 0:
            continue
        x0, x1, y0, y1 = xs.min() - 2, xs.max() + 3, ys.min() - 2, ys.max() + 3
        sub = cairo.ImageSurface(cairo.FORMAT_ARGB32, int(x1 - x0), int(y1 - y0))
        sc = cairo.Context(sub)
        sc.set_source_surface(s, -x0, -y0)
        sc.paint()
        parts[g] = (sub, x0, y0, (x0 + x1) / 2, (y0 + y1) / 2)
    return parts


def background():
    s, c = surface(W, H)
    c.set_source(lin(0, 0, 0, H, [(0, hexrgb("#0b0b0d")), (0.6, hexrgb("#141113")), (1, hexrgb("#1a1614"))]))
    c.paint()
    c.set_source(rad(W * 0.5, 480, 0, 980, [(0, hexrgb("#5a3218", 0.85)), (0.45, hexrgb("#2a1a12", 0.5)), (1, (0, 0, 0, 0))]))
    c.paint()
    # floor
    c.rectangle(0, GROUND, W, H - GROUND)
    c.set_source(lin(0, GROUND, 0, H, [(0, hexrgb("#24201d")), (1, hexrgb("#0e0d0c"))]))
    c.fill()
    c.save()
    c.translate(W / 2, GROUND + 20)
    c.scale(1, 0.16)
    c.set_source(rad(0, 0, 0, 900, [(0, hexrgb("#6a4024", 0.7)), (1, (0, 0, 0, 0))]))
    c.paint()
    c.restore()
    # neon tubes
    for (x0, y0, x1, y1) in [(1520, 70, 1900, -30), (40, 40, 330, -20)]:
        for wdt, a in [(44, 0.04), (24, 0.08), (10, 0.22), (4, 0.95)]:
            c.set_line_width(wdt)
            c.set_line_cap(cairo.LINE_CAP_ROUND)
            c.set_source_rgba(1, 0.97, 0.92, a)
            c.move_to(x0, y0)
            c.line_to(x1, y1)
            c.stroke()
    # vignette
    c.set_source(rad(W / 2, H / 2, H * 0.4, W * 0.75, [(0, (0, 0, 0, 0)), (1, (0, 0, 0, 0.7))]))
    c.paint()
    return s


def explode_amount(f, part):
    d = DELAY.get(part, 0)
    out = ease_io((f - 45 - d) / 62.0)
    back = ease_io((f - 205 - (22 - d) * 0.6) / 52.0)
    return out * (1 - back)


def label_amount(f, i):
    a = ease_io((f - 108 - i * 5) / 18.0)
    b = 1 - ease_io((f - 196 + i * 2) / 14.0)
    return max(0.0, min(a, b))


def draw_label(c, f, i, lab, pos_of):
    name, sub, part, anchor, (bx, by) = lab
    t = label_amount(f, i)
    if t <= 0:
        return
    ax, ay = pos_of(part, anchor)
    font = saira(800, 80)
    small = saira(600, 90)
    size = 30
    tw = text_width(font, name, size, 0.04)
    bw, bh = tw + 44, 74
    # leader: from the anchor dot to the nearest corner of the box
    corner = (bx if ax < bx else bx + bw, by + bh if ay > by + bh else by)
    if bx < ax < bx + bw:
        corner = (ax, by + bh if ay > by else by)
    grow = min(1.0, t * 1.6)
    ex, ey = ax + (corner[0] - ax) * grow, ay + (corner[1] - ay) * grow
    c.set_source_rgba(1.0, 0.55, 0.12, 0.9 * t)
    c.set_line_width(2.2)
    c.move_to(ax, ay)
    c.line_to(ex, ey)
    c.stroke()
    for r, a in [(18, 0.12), (10, 0.3), (5.5, 1.0)]:
        c.arc(ax, ay, r, 0, math.tau)
        c.set_source_rgba(1.0, 0.62, 0.2, a * t)
        c.fill()
    bt = max(0.0, (t - 0.35) / 0.65)
    if bt <= 0:
        return
    # corner brackets
    c.set_source_rgba(0.95, 0.93, 0.9, 0.55 * bt)
    c.set_line_width(2)
    L = 14
    for (x, y, dx, dy) in [(bx, by, 1, 1), (bx + bw, by, -1, 1), (bx, by + bh, 1, -1), (bx + bw, by + bh, -1, -1)]:
        c.move_to(x + dx * L, y)
        c.line_to(x, y)
        c.line_to(x, y + dy * L)
        c.stroke()
    c.new_path()
    draw_text(c, font, name, size, bx + 22, by + 38, tracking=0.04)
    c.set_source_rgba(0.97, 0.95, 0.92, bt)
    c.fill()
    draw_text(c, small, sub, 17, bx + 22, by + 62, tracking=0.12)
    c.set_source_rgba(1.0, 0.6, 0.2, 0.85 * bt)
    c.fill()


def frame(f, parts, bg):
    s, c = surface(W, H)
    c.set_source_surface(bg, 0, 0)
    c.paint()
    zoom = 1.0 + 0.035 * ease_io(f / 60.0) - 0.035 * ease_io((f - 250) / 50.0)
    drift = math.sin(f / 300 * math.tau) * 6
    layer = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    lc = cairo.Context(layer)
    lc.translate(W / 2, GROUND)
    lc.scale(zoom, zoom)
    lc.translate(-W / 2 + drift, -GROUND)
    placed = {}
    for g in ORDER:
        if g not in parts:
            continue
        sub, x0, y0, cx, cy = parts[g]
        e = explode_amount(f, g)
        ox, oy, rot = OFFSET.get(g, (0, 0, 0))
        bob = math.sin(f * 0.07 + len(g)) * 0.012 * e
        dx, dy = ox * S * e, -(oy + bob) * S * e
        placed[g] = (dx, dy, rot * e, cx, cy)
        lc.save()
        lc.translate(cx + dx, cy + dy)
        lc.rotate(rot * e)
        lc.translate(-cx, -cy)
        lc.set_source_surface(sub, x0, y0)
        lc.get_source().set_filter(cairo.FILTER_GOOD)
        lc.paint()
        lc.restore()
    # reflection on the floor
    c.save()
    c.translate(0, GROUND * 2)
    c.scale(1, -1)
    c.set_source_surface(layer, 0, 0)
    c.mask(lin(0, GROUND, 0, GROUND - 260, [(0, (0, 0, 0, 0.22)), (1, (0, 0, 0, 0))]))
    c.restore()
    c.set_source_surface(layer, 0, 0)
    c.paint()
    # a light that sweeps over the bike near the end and at the start
    for (f0, f1) in [(4, 44), (262, 300)]:
        if f0 <= f <= f1:
            t = (f - f0) / (f1 - f0)
            x = -300 + t * (W + 600)
            band = lin(x - 220, 0, x + 220, H, [(0, (1, 1, 1, 0)), (0.5, (1, 0.95, 0.88, 0.28)), (1, (1, 1, 1, 0))])
            c.set_source(band)
            c.mask_surface(layer, 0, 0)

    def pos_of(part, anchor):
        dx, dy, rot, cx, cy = placed.get(part, (0, 0, 0, 0, 0))
        px, py = to_px(*anchor)
        px, py = px - cx, py - cy
        cr, sr = math.cos(rot), math.sin(rot)
        px, py = px * cr - py * sr + cx + dx, px * sr + py * cr + cy + dy
        # zoom and drift as applied to the layer
        px = (px + drift - W / 2) * zoom + W / 2
        py = (py - GROUND) * zoom + GROUND
        return px, py

    for i, lab in enumerate(LABELS):
        draw_label(c, f, i, lab, pos_of)
    return s


def main():
    out = sys.argv[1]
    only = None
    if "--only" in sys.argv:
        only = [int(v) for v in sys.argv[sys.argv.index("--only") + 1].split(",")]
    os.makedirs(out, exist_ok=True)
    parts = render_parts()
    bg = background()
    for f in (only or range(N)):
        s = frame(f, parts, bg)
        cv2.imwrite(os.path.join(out, f"{f:04d}.jpg"), surface_to_bgr(s), [cv2.IMWRITE_JPEG_QUALITY, 93])
        if f % 50 == 0:
            print("eng frame", f, flush=True)


if __name__ == "__main__":
    main()
