"""Stand-in bike 'photos': five original side-on bikes drawn in metres with cairo.

Every drawing call carries a part group (for the engineering film) and a material
(for colours and for the paint mask). The same function draws:
  mode='color'  -> the cut-out photo
  mode='mask'   -> red = body panels, blue = trim (green, the shading, is added later)
Real photos replace these; scripts/make_bike_maps.py works on either.
"""
import json
import math
import os
import sys

import cairocffi as cairo
import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from common import (MEDIA, ROOT, catmull, hexrgb, lin, mix, poly, rad, shade, surface,
                    surface_to_rgba)

TAU = math.pi * 2

BASE = {
    "orange": hexrgb("#ff6a00"),
    "frame": hexrgb("#f25f05"),
    "black": hexrgb("#1c1d21"),
    "plastic": hexrgb("#24262b"),
    "engine": hexrgb("#2c2e33"),
    "metal": hexrgb("#c9ccd1"),
    "chrome": hexrgb("#e2e4e7"),
    "tyre": hexrgb("#17171a"),
    "seat": hexrgb("#1a1b1e"),
    "glass": hexrgb("#2a3038", 0.55),
    "light": hexrgb("#f4f8ff"),
    "spring": hexrgb("#ff6a00"),
    "gold": hexrgb("#c9a04a"),
    "red": hexrgb("#d01818"),
    "white": hexrgb("#f1efea"),
    "blue": hexrgb("#1d4fb0"),
}


class Painter:
    def __init__(self, ctx, palette, mode="color", only=None):
        self.c = ctx
        self.pal = dict(BASE)
        self.pal.update(palette)
        self.mode = mode
        self.only = only

    # ------------------------------------------------------------ helpers
    def skip(self, group):
        return self.only is not None and group not in self.only

    def col(self, mat):
        if self.mode == "mask":
            if mat == "paint":
                return (1, 0, 0, 1)
            if mat == "trim":
                return (0, 0, 1, 1)
            return (0, 0, 0, 1)
        return self.pal[mat] if isinstance(mat, str) else mat

    def shape(self, group, mat, pts, smooth=True, hl=(), edge=0.004, grad=0.22, alpha=1.0, stripes=()):
        if self.skip(group):
            return
        c = self.c
        base = self.col(mat)
        c.new_path()
        (catmull if smooth else poly)(c, pts)
        if self.mode == "mask":
            c.set_source_rgba(*base[:3], 1)
            c.fill()
            for s in stripes:
                self.shape(group, s[0], s[1], smooth=s[2] if len(s) > 2 else False)
            return
        x0, y0, x1, y1 = c.fill_extents()
        a = base[3] * alpha if len(base) > 3 else alpha
        top, bot = shade(base, grad), shade(base, -grad * 1.6)
        c.set_source(lin(0, y1, 0, y0, [(0, (*top[:3], a)), (0.45, (*base[:3], a)), (1, (*bot[:3], a))]))
        c.fill_preserve()
        c.save()
        c.clip_preserve()
        for s in stripes:
            c.save()
            c.new_path()
            (catmull if (len(s) > 2 and s[2]) else poly)(c, s[1])
            sc = self.col(s[0])
            c.set_source(lin(0, y1, 0, y0, [(0, (*shade(sc, grad)[:3], a)), (1, (*shade(sc, -grad * 1.6)[:3], a))]))
            c.fill()
            c.restore()
        for (hx, hy, rx, ry, k) in hl:
            c.save()
            c.translate(hx, hy)
            c.scale(rx, ry)
            c.set_source(rad(0, 0, 0, 1, [(0, (1, 1, 1, 0.55 * k * a)), (0.5, (1, 1, 1, 0.18 * k * a)), (1, (1, 1, 1, 0))]))
            c.paint()
            c.restore()
        c.restore()
        if edge:
            c.set_line_width(edge)
            c.set_line_join(cairo.LINE_JOIN_ROUND)
            c.set_source_rgba(*shade(base, -0.55)[:3], 0.75 * a)
            c.stroke()
        else:
            c.new_path()

    def tube(self, group, mat, pts, w, smooth=False, cap=cairo.LINE_CAP_ROUND, hl=0.35):
        if self.skip(group):
            return
        c = self.c
        base = self.col(mat)
        c.set_line_cap(cap)
        c.set_line_join(cairo.LINE_JOIN_ROUND)
        c.new_path()
        (catmull if smooth else poly)(c, pts, closed=False)
        if self.mode == "mask":
            c.set_source_rgba(*base[:3], 1)
            c.set_line_width(w)
            c.stroke()
            return
        path = c.copy_path()
        c.set_source_rgba(*shade(base, -0.45)[:3], base[3] if len(base) > 3 else 1)
        c.set_line_width(w)
        c.stroke()
        c.append_path(path)
        c.set_source_rgba(*base[:3], 1)
        c.set_line_width(w * 0.72)
        c.stroke()
        if hl:
            c.save()
            c.translate(-w * 0.12, w * 0.16)
            c.append_path(path)
            c.set_source_rgba(*shade(base, 0.55)[:3], hl)
            c.set_line_width(w * 0.28)
            c.stroke()
            c.restore()

    def circle(self, group, mat, cx, cy, r, edge=0.003, hl=0.4):
        if self.skip(group):
            return
        c = self.c
        base = self.col(mat)
        c.new_path()
        c.arc(cx, cy, r, 0, TAU)
        if self.mode == "mask":
            c.set_source_rgba(*base[:3], 1)
            c.fill()
            return
        c.set_source(rad(cx - r * 0.3, cy + r * 0.35, 0, r * 1.2,
                         [(0, shade(base, hl)), (0.6, base), (1, shade(base, -0.4))]))
        c.fill_preserve()
        c.set_source_rgba(*shade(base, -0.6)[:3], 0.8)
        c.set_line_width(edge)
        c.stroke()

    def spring(self, group, a, b, w, coils=9, mat="spring"):
        if self.skip(group):
            return
        ax, ay = a
        bx, by = b
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy)
        ux, uy = dx / L, dy / L
        px, py = -uy, ux
        self.tube(group, "black", [a, b], w * 0.45)
        for i in range(coils):
            t0 = (i + 0.15) / coils
            t1 = (i + 0.75) / coils
            p0 = (ax + dx * t0 - px * w / 2, ay + dy * t0 - py * w / 2)
            p1 = (ax + dx * t1 + px * w / 2, ay + dy * t1 + py * w / 2)
            self.tube(group, mat, [p0, p1], w * 0.28, hl=0.5)

    def wheel(self, group, cx, cy, R, rim_r, kind="cast", rim="black", tread="road", disc=0.16,
              caliper=140, caliper_mat="gold", sq=0.9, hub="metal", spokes=6, twin=False):
        if self.skip(group):
            return
        c = self.c
        m = self.mode == "mask"
        c.save()
        c.translate(cx, cy)
        c.scale(sq, 1)
        tyre = self.col("tyre")
        # tyre
        c.new_path()
        c.arc(0, 0, R, 0, TAU)
        c.new_sub_path()
        c.arc_negative(0, 0, rim_r + 0.006, TAU, 0)
        if m:
            c.set_source_rgba(0, 0, 0, 1)
        else:
            c.set_source(rad(-R * 0.25, R * 0.3, rim_r * 0.6, R * 1.15,
                             [(0, shade(tyre, 0.16)), (0.55, tyre), (1, shade(tyre, -0.5))]))
        c.fill()
        if not m:
            # sidewall sheen
            c.new_path()
            c.arc(0, 0, rim_r + (R - rim_r) * 0.42, math.radians(95), math.radians(215))
            c.set_line_width((R - rim_r) * 0.35)
            c.set_source_rgba(1, 1, 1, 0.07)
            c.stroke()
        if tread == "knobby":
            n = 46
            for i in range(n):
                a = TAU * i / n
                off = 0.008 if i % 2 else -0.004
                c.save()
                c.rotate(a)
                c.new_path()
                c.rectangle(R - 0.03 + off, -0.016, 0.036, 0.032)
                c.set_source_rgba(*(self.col("tyre")[:3] if not m else (0, 0, 0)), 1)
                c.fill_preserve()
                if not m:
                    c.set_source_rgba(1, 1, 1, 0.06)
                    c.set_line_width(0.003)
                    c.stroke()
                else:
                    c.new_path()
                c.restore()
        elif not m:
            for rr in (R - 0.012, R - 0.024):
                c.new_path()
                c.arc(0, 0, rr, 0, TAU)
                c.set_line_width(0.0025)
                c.set_source_rgba(0, 0, 0, 0.35)
                c.stroke()
        # rim
        rc = self.col(rim)
        c.new_path()
        c.arc(0, 0, rim_r + 0.008, 0, TAU)
        c.new_sub_path()
        c.arc_negative(0, 0, rim_r - 0.018, TAU, 0)
        if m:
            c.set_source_rgba(*rc[:3], 1)
        else:
            c.set_source(rad(-0.05, 0.06, rim_r * 0.7, rim_r * 1.05,
                             [(0, shade(rc, 0.35)), (0.7, rc), (1, shade(rc, -0.4))]))
        c.fill()
        if not m:
            c.new_path()
            c.arc(0, 0, rim_r - 0.004, math.radians(100), math.radians(200))
            c.set_line_width(0.004)
            c.set_source_rgba(1, 1, 1, 0.35)
            c.stroke()
        # spokes
        if kind == "spoked":
            n = 36
            c.set_line_width(0.0042)
            for i in range(n):
                ar = TAU * i / n
                ah = ar + (0.42 if i % 2 else -0.42)
                c.new_path()
                c.move_to(0.05 * math.cos(ah), 0.05 * math.sin(ah))
                c.line_to((rim_r - 0.016) * math.cos(ar), (rim_r - 0.016) * math.sin(ar))
                c.set_source_rgba(*((0.78, 0.8, 0.83) if not m else (0, 0, 0)), 0.95 if not m else 1)
                c.stroke()
            self.circle(group, hub, 0, 0, 0.068)
            self.circle(group, "metal", 0, 0, 0.026)
        else:
            for i in range(spokes):
                a = TAU * i / spokes + 0.3
                for side in (-1, 1):
                    a2 = a + side * 0.13
                    ca, sa = math.cos(a), math.sin(a)
                    cb, sb = math.cos(a2), math.sin(a2)
                    pts = [(0.06 * ca - 0.02 * sa, 0.06 * sa + 0.02 * ca),
                           ((rim_r - 0.012) * cb - 0.011 * sb, (rim_r - 0.012) * sb + 0.011 * cb),
                           ((rim_r - 0.012) * cb + 0.011 * sb, (rim_r - 0.012) * sb - 0.011 * cb),
                           (0.06 * ca + 0.02 * sa, 0.06 * sa - 0.02 * ca)]
                    c.new_path()
                    poly(c, pts)
                    if m:
                        c.set_source_rgba(*rc[:3], 1)
                        c.fill()
                    else:
                        c.set_source_rgba(*shade(rc, 0.08)[:3], 1)
                        c.fill_preserve()
                        c.set_source_rgba(*shade(rc, -0.5)[:3], 0.8)
                        c.set_line_width(0.003)
                        c.stroke()
            self.circle(group, rim, 0, 0, 0.075)
        # brake disc
        if disc:
            dc = self.col("metal")
            c.new_path()
            c.arc(0, 0, disc, 0, TAU)
            c.new_sub_path()
            c.arc_negative(0, 0, disc - 0.036, TAU, 0)
            if m:
                c.set_source_rgba(0, 0, 0, 1)
                c.fill()
            else:
                c.set_source(rad(-0.04, 0.05, disc * 0.6, disc * 1.1,
                                 [(0, shade(dc, 0.5)), (0.7, dc), (1, shade(dc, -0.35))]))
                c.fill()
                for i in range(28):
                    a = TAU * i / 28
                    c.new_path()
                    c.arc((disc - 0.018) * math.cos(a), (disc - 0.018) * math.sin(a), 0.0042, 0, TAU)
                    c.set_source_rgba(0.18, 0.18, 0.2, 0.9)
                    c.fill()
                for i in range(6):
                    a = TAU * i / 6
                    c.new_path()
                    c.move_to(0.045 * math.cos(a), 0.045 * math.sin(a))
                    c.line_to((disc - 0.034) * math.cos(a + 0.2), (disc - 0.034) * math.sin(a + 0.2))
                    c.set_line_width(0.012)
                    c.set_source_rgba(0.35, 0.36, 0.38, 1)
                    c.stroke()
            self.circle(group, "metal", 0, 0, 0.032)
        c.restore()
        if disc and caliper is not None:
            a = math.radians(caliper)
            px, py = cx + (disc - 0.012) * sq * math.cos(a), cy + (disc - 0.012) * math.sin(a)
            c.save()
            c.translate(px, py)
            c.rotate(a + math.pi / 2)
            c.new_path()
            w, h, r = 0.1, 0.05, 0.014
            c.move_to(-w / 2 + r, -h / 2)
            c.arc(w / 2 - r, -h / 2 + r, r, -math.pi / 2, 0)
            c.arc(w / 2 - r, h / 2 - r, r, 0, math.pi / 2)
            c.arc(-w / 2 + r, h / 2 - r, r, math.pi / 2, math.pi)
            c.arc(-w / 2 + r, -h / 2 + r, r, math.pi, 1.5 * math.pi)
            cc = self.col(caliper_mat)
            if m:
                c.set_source_rgba(*cc[:3], 1)
                c.fill()
            else:
                c.set_source(lin(0, -h / 2, 0, h / 2, [(0, shade(cc, 0.3)), (1, shade(cc, -0.35))]))
                c.fill()
            c.restore()

    def chain(self, group, rear, r1, front, r2):
        if self.skip(group):
            return
        self.circle(group, "black", rear[0], rear[1], r1, hl=0.2)
        self.circle(group, "black", front[0], front[1], r2, hl=0.2)
        for s in (1, -1):
            self.tube(group, "black", [(rear[0], rear[1] + s * r1), (front[0], front[1] + s * r2)], 0.014, hl=0.15)

    def rim_light(self, group, pts, smooth=True):
        """A soft light line along a panel's upper edge (colour mode only)."""
        if self.skip(group) or self.mode != "color":
            return
        c = self.c
        c.new_path()
        (catmull if smooth else poly)(c, pts, closed=False)
        c.set_line_cap(cairo.LINE_CAP_ROUND)
        c.set_line_width(0.012)
        c.set_source_rgba(1, 1, 1, 0.22)
        c.stroke()


def fork_points(axle, rake_deg, length):
    u = (-math.sin(math.radians(rake_deg)), math.cos(math.radians(rake_deg)))
    def at(t):
        return (axle[0] + u[0] * t, axle[1] + u[1] * t)
    return u, at


# ===================================================================== bikes
def bike_1390(p: Painter):
    """Naked hyper bike, orange."""
    wb, Rr, Rf = 1.48, 0.315, 0.30
    Ar, Af = (0, Rr), (wb, Rf)
    u, at = fork_points(Af, 24.5, 0.78)
    far = (0.045, 0.012)
    # far side
    p.tube("bars_far", "black", [(1.13 + far[0], 1.03 + far[1]), (0.99 + far[0], 1.085 + far[1])], 0.03)
    p.tube("bars_far", "black", [(1.06 + far[0], 1.06), (1.03 + far[0], 1.22)], 0.012)
    p.shape("bars_far", "black", [(0.96 + far[0], 1.25), (1.04 + far[0], 1.275), (1.10 + far[0], 1.255), (1.03 + far[0], 1.225)], edge=0.003)
    fa, fb = at(0.02), at(0.76)
    p.tube("fork_far", "black", [(fa[0] + far[0], fa[1] + far[1]), (fb[0] + far[0], fb[1] + far[1])], 0.05)
    # wheels
    p.wheel("rear_wheel", *Ar, Rr, 0.216, kind="cast", rim="black", disc=0.12, caliper=-25, caliper_mat="black")
    p.wheel("front_wheel", *Af, Rf, 0.216, kind="cast", rim="black", disc=0.165, caliper=152, caliper_mat="gold")
    # swingarm, chain, shock
    p.chain("swingarm", (0, Rr), 0.105, (0.66, 0.42), 0.04)
    p.shape("swingarm", "engine", [(0.62, 0.56, "c"), (0.30, 0.47), (0.05, 0.37, "c"), (-0.02, 0.29, "c"), (0.30, 0.37), (0.62, 0.44, "c")], hl=[(0.35, 0.47, 0.18, 0.03, 0.8)])
    p.spring("swingarm", (0.42, 0.47), (0.55, 0.76), 0.06)
    # engine
    p.shape("engine", "engine", [(0.56, 0.52, "c"), (0.60, 0.32), (0.76, 0.22, "c"), (1.00, 0.23, "c"), (1.09, 0.34), (1.07, 0.50, "c"), (0.90, 0.57), (0.70, 0.59, "c")], hl=[(0.78, 0.45, 0.15, 0.08, 0.6)])
    p.shape("engine", "black", [(0.886, 0.548, "c"), (1.014, 0.452, "c"), (1.16, 0.62, "c"), (1.01, 0.735, "c")], smooth=False, hl=[(1.04, 0.66, 0.06, 0.04, 0.7)])
    p.shape("engine", "engine", [(0.70, 0.56, "c"), (0.82, 0.58, "c"), (0.74, 0.76, "c"), (0.60, 0.72, "c")], smooth=False)
    p.circle("engine", "metal", 0.80, 0.37, 0.09, hl=0.5)
    p.circle("engine", "engine", 0.80, 0.37, 0.06, hl=0.3)
    p.circle("engine", "metal", 0.97, 0.30, 0.04)
    p.shape("engine", "plastic", [(1.06, 0.48, "c"), (1.16, 0.50, "c"), (1.19, 0.81, "c"), (1.08, 0.80, "c")], smooth=False, edge=0.003)
    # exhaust
    p.tube("exhaust", "chrome", [(1.10, 0.53), (1.13, 0.38), (1.03, 0.21), (0.80, 0.155), (0.56, 0.17)], 0.045, smooth=True)
    p.tube("exhaust", "metal", [(1.05, 0.50), (1.07, 0.36), (0.98, 0.25), (0.80, 0.20), (0.58, 0.20)], 0.038, smooth=True)
    p.shape("exhaust", "chrome", [(0.34, 0.22, "c"), (0.40, 0.14), (0.62, 0.125, "c"), (0.645, 0.215, "c"), (0.44, 0.275)], hl=[(0.50, 0.20, 0.12, 0.03, 1)])
    p.shape("exhaust", "black", [(0.34, 0.22, "c"), (0.40, 0.14, "c"), (0.43, 0.15, "c"), (0.38, 0.235, "c")], smooth=False)
    # frame (trellis)
    F = 0.022
    for seg in [[(1.15, 0.90), (0.70, 0.84)], [(1.20, 0.82), (0.80, 0.58), (0.62, 0.52)],
                [(1.05, 0.89), (1.05, 0.72)], [(1.05, 0.89), (0.98, 0.665)], [(0.93, 0.865), (0.98, 0.665)],
                [(0.93, 0.865), (0.86, 0.615)], [(0.80, 0.85), (0.86, 0.615)], [(0.70, 0.84), (0.62, 0.52)],
                [(0.66, 0.86), (0.22, 0.915)], [(0.58, 0.62), (0.30, 0.875)], [(0.44, 0.89), (0.42, 0.72)]]:
        p.tube("frame", "frame", seg, F)
    # tail + seat
    p.shape("seat", "black", [(0.36, 0.905, "c"), (0.14, 0.975), (-0.02, 1.025, "c"), (0.06, 0.955), (0.20, 0.87), (0.34, 0.83, "c")], hl=[(0.12, 0.97, 0.08, 0.02, 0.5)])
    p.shape("seat", "paint", [(0.30, 0.925, "c"), (0.12, 0.99), (-0.015, 1.03, "c"), (0.10, 0.985), (0.28, 0.905, "c")], edge=0.002)
    p.shape("seat", "seat", [(0.71, 0.92, "c"), (0.48, 0.915), (0.33, 0.93, "c"), (0.31, 0.89, "c"), (0.66, 0.875, "c")], hl=[(0.50, 0.915, 0.12, 0.012, 0.5)])
    p.shape("seat", "seat", [(0.33, 0.945, "c"), (0.12, 1.015), (0.10, 0.99, "c"), (0.30, 0.915, "c")])
    p.shape("seat", "black", [(0.05, 0.96, "c"), (-0.05, 0.86), (-0.13, 0.72, "c"), (-0.10, 0.71, "c"), (0.0, 0.85), (0.09, 0.93, "c")], smooth=False)
    p.shape("seat", "black", [(-0.21, 0.73, "c"), (-0.05, 0.73, "c"), (-0.05, 0.62, "c"), (-0.21, 0.62, "c")], smooth=False, edge=0.003)
    p.circle("seat", "orange", -0.10, 0.80, 0.014)
    # rear hugger + front fender
    rr = Rr + 0.025
    harc = [(rr * math.cos(math.radians(a)) * 0.9, Rr + rr * math.sin(math.radians(a))) for a in range(58, 150, 12)]
    hin = [((rr - 0.026) * math.cos(math.radians(a)) * 0.9, Rr + (rr - 0.026) * math.sin(math.radians(a))) for a in range(148, 56, -12)]
    p.shape("rear_wheel", "black", harc + hin)
    fr = Rf + 0.03
    arc = [(Af[0] + fr * math.cos(math.radians(a)) * 0.9, Af[1] + fr * math.sin(math.radians(a))) for a in range(30, 125, 12)]
    inner = [(Af[0] + (fr - 0.03) * math.cos(math.radians(a)) * 0.9, Af[1] + (fr - 0.03) * math.sin(math.radians(a))) for a in range(122, 28, -12)]
    p.shape("front_wheel", "paint", arc + inner, hl=[(Af[0] + 0.05, Af[1] + fr, 0.12, 0.02, 0.8)])
    # tank + shroud
    p.shape("tank", "paint", [(1.13, 0.99), (0.98, 1.04), (0.80, 1.035), (0.68, 0.965), (0.655, 0.885, "c"), (0.82, 0.845), (1.05, 0.86), (1.14, 0.92)],
            hl=[(0.92, 1.0, 0.13, 0.035, 1.0), (0.78, 0.97, 0.06, 0.03, 0.5)])
    p.rim_light("tank", [(1.10, 1.0), (0.98, 1.035), (0.82, 1.03)])
    p.shape("tank", "paint", [(1.18, 0.935, "c"), (1.06, 0.905), (0.86, 0.865), (0.755, 0.80, "c"), (0.90, 0.745), (1.01, 0.625), (1.12, 0.575, "c"), (1.20, 0.70), (1.225, 0.845)],
            hl=[(1.10, 0.84, 0.08, 0.05, 1.0), (0.92, 0.80, 0.07, 0.03, 0.6)],
            stripes=[("black", [(1.00, 0.80), (1.12, 0.655), (1.15, 0.80)]),
                     ("black", [(0.80, 0.815), (0.90, 0.78), (0.96, 0.835), (0.86, 0.85)])])
    # fork (near)
    p.tube("fork", "gold", [at(0.03), at(0.40)], 0.038)
    p.tube("fork", "black", [at(0.33), at(0.76)], 0.058)
    p.circle("fork", "orange", *at(0.765), 0.022)
    p.shape("fork", "black", [(at(0.0)[0] - 0.035, at(0.0)[1] + 0.03, "c"), (at(0.0)[0] + 0.035, at(0.0)[1] + 0.02, "c"), (at(0.08)[0] + 0.03, at(0.08)[1], "c"), (at(0.08)[0] - 0.03, at(0.08)[1] + 0.01, "c")], smooth=False)
    # headlight
    p.shape("headlight", "black", [(1.235, 0.99, "c"), (1.33, 0.94), (1.37, 0.85, "c"), (1.31, 0.77, "c"), (1.225, 0.83)], hl=[(1.30, 0.92, 0.04, 0.03, 0.6)])
    p.shape("headlight", "light", [(1.30, 0.93, "c"), (1.35, 0.88), (1.345, 0.84, "c"), (1.30, 0.86, "c")], edge=0.002)
    p.shape("headlight", "light", [(1.255, 0.95, "c"), (1.29, 0.93, "c"), (1.29, 0.85, "c"), (1.255, 0.87, "c")], smooth=False, edge=0.002)
    # bars + mirrors (near)
    p.tube("bars", "black", [(1.13, 1.03), (0.98, 1.085)], 0.03)
    p.tube("bars", "black", [(1.00, 1.08), (0.97, 1.09)], 0.04)
    p.tube("bars", "black", [(1.06, 1.06), (1.02, 1.22)], 0.012)
    p.shape("bars", "black", [(0.93, 1.245), (1.0, 1.272), (1.07, 1.255), (1.0, 1.222)], edge=0.003, hl=[(0.99, 1.255, 0.04, 0.01, 0.6)])
    p.tube("frame", "metal", [(0.50, 0.42), (0.60, 0.42)], 0.02)
    p.shape("frame", "metal", [(0.50, 0.40, "c"), (0.60, 0.40, "c"), (0.62, 0.56, "c"), (0.55, 0.57, "c")], smooth=False, edge=0.002)
    return {"wb": wb, "headlight": (1.33, 0.885), "front_axle": Af, "rear_axle": Ar, "Rf": Rf, "Rr": Rr}


def bike_1290(p: Painter):
    """Adventure tourer, orange and black."""
    wb, Rr, Rf = 1.56, 0.33, 0.345
    Ar, Af = (0, Rr), (wb, Rf)
    u, at = fork_points(Af, 26, 0.92)
    far = (0.045, 0.012)
    p.tube("bars", "black", [(1.15 + far[0], 1.22 + far[1]), (1.02 + far[0], 1.275 + far[1])], 0.03)
    p.shape("bars", "black", [(1.06 + far[0], 1.31), (1.14 + far[0], 1.33), (1.15 + far[0], 1.27), (1.08 + far[0], 1.26)], edge=0.003)
    p.shape("bars", "black", [(1.0 + far[0], 1.43), (1.09 + far[0], 1.455), (1.14 + far[0], 1.43), (1.07 + far[0], 1.40)], edge=0.003)
    fa, fb = at(0.02), at(0.9)
    p.tube("fork", "black", [(fa[0] + far[0], fa[1] + far[1]), (fb[0] + far[0], fb[1] + far[1])], 0.052)
    p.wheel("rear_wheel", *Ar, Rr, 0.216, kind="cast", rim="black", disc=0.125, caliper=-30, caliper_mat="black")
    p.wheel("front_wheel", *Af, Rf, 0.241, kind="cast", rim="black", disc=0.16, caliper=150, caliper_mat="gold", spokes=5)
    p.chain("swingarm", (0, Rr), 0.11, (0.70, 0.48), 0.04)
    p.shape("swingarm", "black", [(0.66, 0.62, "c"), (0.32, 0.50), (0.05, 0.39, "c"), (-0.02, 0.30, "c"), (0.30, 0.41), (0.66, 0.50, "c")], hl=[(0.35, 0.49, 0.18, 0.03, 0.7)])
    p.spring("swingarm", (0.45, 0.50), (0.58, 0.82), 0.065)
    # engine
    p.shape("engine", "engine", [(0.60, 0.60, "c"), (0.64, 0.42), (0.80, 0.34, "c"), (1.04, 0.35, "c"), (1.12, 0.46), (1.10, 0.62, "c"), (0.92, 0.69), (0.72, 0.71, "c")], hl=[(0.82, 0.55, 0.14, 0.07, 0.6)])
    p.shape("engine", "black", [(0.92, 0.67, "c"), (1.04, 0.58, "c"), (1.17, 0.74, "c"), (1.03, 0.85, "c")], smooth=False)
    p.circle("engine", "metal", 0.84, 0.49, 0.085, hl=0.5)
    p.circle("engine", "engine", 0.84, 0.49, 0.055)
    p.shape("engine", "metal", [(0.62, 0.38, "c"), (0.72, 0.30, "c"), (1.06, 0.30, "c"), (1.16, 0.41, "c"), (1.12, 0.44, "c"), (1.02, 0.36, "c"), (0.74, 0.37, "c")], smooth=False, hl=[(0.9, 0.33, 0.15, 0.02, 1)])
    # exhaust
    p.tube("exhaust", "chrome", [(1.14, 0.62), (1.16, 0.45), (1.03, 0.33), (0.72, 0.34), (0.50, 0.42), (0.40, 0.48)], 0.042, smooth=True)
    p.shape("exhaust", "chrome", [(0.10, 0.56, "c"), (0.44, 0.45), (0.50, 0.55, "c"), (0.16, 0.665, "c")], hl=[(0.30, 0.57, 0.16, 0.03, 1)])
    p.shape("exhaust", "black", [(0.08, 0.55, "c"), (0.14, 0.53, "c"), (0.18, 0.66, "c"), (0.12, 0.68, "c")], smooth=False)
    # frame
    for seg in [[(1.18, 1.02), (0.74, 0.96)], [(1.22, 0.92), (0.84, 0.66), (0.66, 0.58)],
                [(1.06, 1.0), (1.0, 0.76)], [(0.92, 0.98), (1.0, 0.76)], [(0.92, 0.98), (0.86, 0.70)],
                [(0.74, 0.96), (0.66, 0.58)], [(0.70, 0.98), (0.12, 1.03)], [(0.62, 0.70), (0.30, 0.98)]]:
        p.tube("frame", "frame", seg, 0.022)
    # tail + rack + seat
    p.shape("seat", "black", [(0.44, 1.03, "c"), (0.18, 1.07), (-0.08, 1.075, "c"), (-0.10, 1.03, "c"), (0.10, 0.97), (0.38, 0.91, "c")], hl=[(0.15, 1.03, 0.1, 0.02, 0.4)])
    p.shape("seat", "paint", [(0.40, 1.01, "c"), (0.18, 1.045), (0.0, 1.05, "c"), (0.02, 1.02, "c"), (0.2, 1.0), (0.36, 0.97, "c")], edge=0.002)
    p.shape("seat", "black", [(0.20, 1.115, "c"), (-0.09, 1.13, "c"), (-0.11, 1.09, "c"), (0.18, 1.075, "c")], smooth=False, hl=[(0.0, 1.12, 0.12, 0.01, 0.6)])
    p.shape("seat", "seat", [(0.80, 1.075, "c"), (0.56, 1.065), (0.40, 1.08, "c"), (0.42, 1.02, "c"), (0.78, 1.02, "c")], hl=[(0.58, 1.06, 0.12, 0.012, 0.5)])
    p.shape("seat", "seat", [(0.41, 1.095, "c"), (0.19, 1.105), (0.17, 1.065, "c"), (0.40, 1.045, "c")], hl=[(0.3, 1.095, 0.08, 0.01, 0.4)])
    p.shape("seat", "black", [(0.72, 1.02, "c"), (0.42, 1.0, "c"), (0.38, 0.88, "c"), (0.64, 0.84, "c")], smooth=False, hl=[(0.55, 0.97, 0.08, 0.04, 0.4)])
    p.circle("seat", "red", -0.14, 1.06, 0.016)
    # fenders
    fr = Rf + 0.03
    arc = [(Af[0] + fr * math.cos(math.radians(a)) * 0.9, Af[1] + fr * math.sin(math.radians(a))) for a in range(36, 120, 12)]
    inner = [(Af[0] + (fr - 0.028) * math.cos(math.radians(a)) * 0.9, Af[1] + (fr - 0.028) * math.sin(math.radians(a))) for a in range(116, 32, -12)]
    p.shape("front_wheel", "black", arc + inner)
    # tank + side panels
    p.shape("tank", "black", [(1.19, 1.245), (0.98, 1.26), (0.79, 1.195), (0.76, 1.13, "c"), (0.94, 1.15), (1.16, 1.19)], hl=[(0.98, 1.24, 0.12, 0.02, 0.8)])
    p.shape("tank", "paint", [(1.23, 1.215), (1.10, 1.20), (0.88, 1.165), (0.745, 1.10, "c"), (0.765, 0.96), (0.85, 0.86), (0.99, 0.77), (1.15, 0.745, "c"), (1.255, 0.87), (1.275, 1.05)],
            hl=[(1.05, 1.10, 0.14, 0.06, 1.0), (0.85, 1.07, 0.06, 0.03, 0.5)],
            stripes=[("black", [(1.25, 0.92), (1.14, 0.78), (0.98, 0.80), (0.88, 0.89), (1.05, 0.93)], True),
                     ("black", [(0.80, 1.11), (0.98, 1.155), (1.0, 1.13), (0.82, 1.08)])])
    p.rim_light("tank", [(1.22, 1.21), (1.06, 1.195), (0.9, 1.165)])
    # beak + fairing + headlight
    p.shape("headlight", "paint", [(1.30, 1.06, "c"), (1.44, 1.003), (1.55, 0.948, "c"), (1.43, 0.952), (1.31, 0.99, "c")], hl=[(1.42, 0.98, 0.06, 0.015, 0.8)])
    p.tube("fork", "metal", [at(0.03), at(0.42)], 0.04)
    p.tube("fork", "black", [at(0.36), at(0.92)], 0.06)
    p.circle("fork", "orange", *at(0.925), 0.022)
    p.shape("headlight", "black", [(1.245, 1.31, "c"), (1.36, 1.225), (1.405, 1.085), (1.345, 0.995, "c"), (1.235, 1.02), (1.20, 1.21)], hl=[(1.33, 1.2, 0.05, 0.04, 0.5)])
    p.shape("headlight", "engine", [(1.315, 1.215, "c"), (1.375, 1.17), (1.392, 1.08, "c"), (1.33, 1.05, "c")], edge=0.002)
    p.shape("headlight", "light", [(1.352, 1.195, "c"), (1.372, 1.175, "c"), (1.386, 1.085, "c"), (1.366, 1.078, "c")], smooth=False, edge=0.0015)
    p.shape("headlight", "light", [(1.326, 1.19, "c"), (1.342, 1.182, "c"), (1.352, 1.07, "c"), (1.337, 1.066, "c")], smooth=False, edge=0.0015)
    p.shape("headlight", "glass", [(1.265, 1.30, "c"), (1.22, 1.42), (1.135, 1.555, "c"), (1.095, 1.545, "c"), (1.17, 1.37), (1.205, 1.285, "c")], hl=[(1.17, 1.44, 0.03, 0.08, 0.5)], edge=0.003)
    # bars, guards, mirrors (near)
    p.tube("bars", "black", [(1.15, 1.22), (1.02, 1.275)], 0.03)
    p.shape("bars", "paint", [(1.05, 1.31, "c"), (1.13, 1.33), (1.15, 1.27, "c"), (1.07, 1.255)], hl=[(1.1, 1.31, 0.03, 0.01, 0.6)])
    p.tube("bars", "black", [(1.10, 1.25), (1.07, 1.40)], 0.012)
    p.shape("bars", "black", [(0.99, 1.425), (1.07, 1.45), (1.13, 1.43), (1.06, 1.395)], edge=0.003, hl=[(1.05, 1.43, 0.04, 0.01, 0.6)])
    p.shape("frame", "metal", [(0.54, 0.47, "c"), (0.64, 0.47, "c"), (0.66, 0.62, "c"), (0.59, 0.63, "c")], smooth=False, edge=0.002)
    return {"wb": wb, "headlight": (1.355, 1.125), "front_axle": Af, "rear_axle": Ar, "Rf": Rf, "Rr": Rr}


def _dirt_common(p, wb, Rr, Rf, rake, flen, swing_mat="metal"):
    Ar, Af = (0, Rr), (wb, Rf)
    u, at = fork_points(Af, rake, flen)
    return Ar, Af, u, at


def bike_350(p: Painter):
    """Enduro, photographed in white with blue graphics and an orange frame."""
    wb, Rr, Rf = 1.48, 0.345, 0.365
    Ar, Af, u, at = _dirt_common(p, wb, Rr, Rf, 26.5, 0.98)
    far = (0.045, 0.012)
    p.tube("bars", "black", [(1.04 + far[0], 1.30 + far[1]), (0.93 + far[0], 1.38 + far[1])], 0.026)
    p.shape("bars", "paint", [(0.97 + far[0], 1.41), (1.06 + far[0], 1.43), (1.09 + far[0], 1.37), (1.0 + far[0], 1.355)], edge=0.003)
    fa, fb = at(0.02), at(0.97)
    p.tube("fork", "black", [(fa[0] + far[0], fa[1] + far[1]), (fb[0] + far[0], fb[1] + far[1])], 0.052)
    p.wheel("rear_wheel", *Ar, Rr, 0.229, kind="spoked", rim="black", tread="knobby", disc=0.11, caliper=-30, caliper_mat="black", hub="orange")
    p.wheel("front_wheel", *Af, Rf, 0.267, kind="spoked", rim="black", tread="knobby", disc=0.13, caliper=150, caliper_mat="black", hub="orange")
    p.chain("swingarm", (0, Rr), 0.12, (0.66, 0.46), 0.035)
    p.shape("swingarm", "metal", [(0.62, 0.62, "c"), (0.30, 0.50), (0.05, 0.40, "c"), (-0.02, 0.31, "c"), (0.30, 0.40), (0.62, 0.51, "c")], hl=[(0.32, 0.47, 0.16, 0.025, 0.8)])
    p.spring("swingarm", (0.42, 0.56), (0.56, 0.90), 0.06, mat="spring")
    # engine
    p.shape("engine", "engine", [(0.62, 0.62, "c"), (0.66, 0.40), (0.80, 0.34, "c"), (0.95, 0.38), (0.99, 0.52), (0.93, 0.70, "c"), (0.76, 0.74, "c")], hl=[(0.80, 0.60, 0.1, 0.06, 0.6)])
    p.shape("engine", "black", [(0.80, 0.72, "c"), (0.95, 0.70, "c"), (0.98, 0.86, "c"), (0.82, 0.89, "c")], smooth=False, hl=[(0.9, 0.82, 0.05, 0.03, 0.6)])
    p.shape("engine", "orange", [(0.80, 0.885, "c"), (0.98, 0.858, "c"), (0.985, 0.885, "c"), (0.81, 0.912, "c")], smooth=False)
    p.circle("engine", "engine", 0.78, 0.52, 0.065, hl=0.5)
    p.circle("engine", "orange", 0.78, 0.52, 0.02)
    p.shape("engine", "black", [(0.64, 0.42, "c"), (0.72, 0.33, "c"), (0.96, 0.35, "c"), (1.01, 0.46, "c"), (0.94, 0.44, "c"), (0.74, 0.40, "c")], smooth=False)
    # exhaust
    p.tube("exhaust", "metal", [(0.97, 0.80), (1.03, 0.72), (1.0, 0.58), (0.86, 0.56), (0.62, 0.62), (0.47, 0.83)], 0.036, smooth=True)
    p.shape("exhaust", "metal", [(0.12, 0.87, "c"), (0.46, 0.80), (0.50, 0.905, "c"), (0.15, 0.975, "c")], hl=[(0.30, 0.90, 0.15, 0.03, 1)])
    p.shape("exhaust", "black", [(0.10, 0.87, "c"), (0.155, 0.86, "c"), (0.175, 0.975, "c"), (0.12, 0.985, "c")], smooth=False)
    # frame
    for seg in [[(1.06, 1.17), (0.99, 0.80), (0.97, 0.40)], [(1.05, 1.19), (0.66, 1.04), (0.60, 0.56)],
                [(0.62, 1.0), (0.10, 1.08)], [(0.58, 0.70), (0.20, 1.04)]]:
        p.tube("frame", "frame", seg, 0.026)
    # side panel, rear fender, seat
    p.shape("seat", "paint", [(0.18, 1.12, "c"), (-0.10, 1.12), (-0.40, 1.08), (-0.47, 1.04, "c"), (-0.40, 1.025, "c"), (-0.10, 1.06), (0.16, 1.06, "c")], hl=[(-0.1, 1.1, 0.14, 0.015, 0.8)])
    p.circle("seat", "red", -0.12, 1.085, 0.014)
    p.shape("seat", "paint", [(0.56, 1.105, "c"), (0.14, 1.105), (0.09, 1.02, "c"), (0.30, 0.91), (0.52, 0.89, "c")], hl=[(0.32, 1.04, 0.12, 0.04, 0.8)],
            stripes=[("trim", [(0.50, 1.0), (0.20, 1.06), (0.14, 1.03), (0.40, 0.95)]),
                     ("orange", [(0.52, 0.94), (0.30, 1.0), (0.26, 0.98), (0.46, 0.92)])])
    p.shape("seat", "trim", [(0.87, 1.185, "c"), (0.60, 1.16), (0.30, 1.152), (0.03, 1.155, "c"), (0.03, 1.105, "c"), (0.40, 1.098), (0.85, 1.12, "c")], hl=[(0.45, 1.15, 0.2, 0.01, 0.5)])
    # tank + shrouds
    p.shape("tank", "orange", [(1.04, 1.245, "c"), (0.86, 1.235), (0.78, 1.18, "c"), (1.0, 1.17, "c")], alpha=0.85)
    p.shape("tank", "paint", [(1.09, 1.23), (0.92, 1.205), (0.76, 1.145), (0.70, 1.06, "c"), (0.74, 0.96), (0.88, 0.86), (1.02, 0.84, "c"), (1.10, 0.93), (1.115, 1.11)],
            hl=[(0.95, 1.12, 0.1, 0.05, 1.0)],
            stripes=[("trim", [(1.04, 1.10), (0.88, 1.05), (0.78, 0.96), (0.92, 0.93), (1.07, 0.99)], True),
                     ("orange", [(1.08, 0.96), (0.96, 0.90), (0.92, 0.88), (1.04, 0.88)])])
    p.rim_light("tank", [(1.08, 1.225), (0.92, 1.2), (0.78, 1.14)])
    # fork + front fender + number plate
    p.tube("fork", "gold", [at(0.04), at(0.44)], 0.036)
    p.shape("fork", "black", [(at(0.02)[0] - 0.03, at(0.02)[1], "c"), (at(0.02)[0] + 0.03, at(0.02)[1] - 0.01, "c"), (at(0.32)[0] + 0.035, at(0.32)[1], "c"), (at(0.32)[0] - 0.03, at(0.32)[1] + 0.01, "c")], smooth=False)
    p.tube("fork", "black", [at(0.40), at(0.97)], 0.062)
    p.circle("fork", "orange", *at(0.975), 0.024)
    p.shape("front_wheel", "paint", [(1.07, 1.045, "c"), (1.22, 1.03), (1.42, 0.995), (1.60, 0.955, "c"), (1.575, 0.935, "c"), (1.40, 0.965), (1.20, 0.985), (1.06, 1.0, "c")], hl=[(1.35, 0.99, 0.15, 0.012, 0.8)],
            stripes=[("orange", [(1.45, 0.985), (1.58, 0.955), (1.57, 0.94), (1.45, 0.965)])])
    p.shape("headlight", "paint", [(1.095, 1.31, "c"), (1.175, 1.245), (1.205, 1.10), (1.185, 0.99, "c"), (1.12, 0.975, "c"), (1.07, 1.12)], hl=[(1.15, 1.2, 0.04, 0.05, 0.8)],
            stripes=[("trim", [(1.18, 1.0), (1.205, 1.07), (1.10, 1.03), (1.11, 0.98)])])
    p.shape("headlight", "light", [(1.155, 1.115, "c"), (1.19, 1.10, "c"), (1.19, 1.055, "c"), (1.155, 1.065, "c")], smooth=False, edge=0.002)
    # bars + guards (near)
    p.tube("bars", "black", [(1.04, 1.30), (0.93, 1.38)], 0.026)
    p.tube("bars", "black", [(0.955, 1.37), (0.92, 1.39)], 0.036)
    p.shape("bars", "paint", [(0.96, 1.405, "c"), (1.05, 1.43), (1.085, 1.37, "c"), (0.99, 1.35)], hl=[(1.02, 1.4, 0.03, 0.01, 0.6)],
            stripes=[("orange", [(1.05, 1.43), (1.085, 1.37), (1.07, 1.37), (1.035, 1.425)])])
    p.shape("frame", "black", [(0.56, 0.48, "c"), (0.66, 0.48, "c"), (0.66, 0.53, "c"), (0.56, 0.53, "c")], smooth=False, edge=0.002)
    return {"wb": wb, "headlight": (1.175, 1.09), "front_axle": Af, "rear_axle": Ar, "Rf": Rf, "Rr": Rr}


def bike_390e(p: Painter):
    """Dual sport, orange with white panels."""
    wb, Rr, Rf = 1.47, 0.34, 0.36
    Ar, Af, u, at = _dirt_common(p, wb, Rr, Rf, 27, 0.96)
    far = (0.045, 0.012)
    p.tube("bars", "black", [(1.04 + far[0], 1.29 + far[1]), (0.92 + far[0], 1.36 + far[1])], 0.026)
    p.shape("bars", "black", [(0.90 + far[0], 1.50), (0.98 + far[0], 1.52), (1.03 + far[0], 1.5), (0.96 + far[0], 1.475)], edge=0.003)
    fa, fb = at(0.02), at(0.95)
    p.tube("fork", "black", [(fa[0] + far[0], fa[1] + far[1]), (fb[0] + far[0], fb[1] + far[1])], 0.05)
    p.wheel("rear_wheel", *Ar, Rr, 0.229, kind="spoked", rim="black", tread="knobby", disc=0.115, caliper=-30, caliper_mat="black", hub="metal")
    p.wheel("front_wheel", *Af, Rf, 0.267, kind="spoked", rim="black", tread="knobby", disc=0.14, caliper=150, caliper_mat="black", hub="metal")
    p.chain("swingarm", (0, Rr), 0.115, (0.66, 0.46), 0.035)
    p.shape("swingarm", "orange", [(0.62, 0.62, "c"), (0.30, 0.50), (0.05, 0.39, "c"), (-0.02, 0.30, "c"), (0.30, 0.40), (0.62, 0.51, "c")], hl=[(0.32, 0.47, 0.16, 0.025, 0.8)])
    p.spring("swingarm", (0.42, 0.55), (0.56, 0.86), 0.06, mat="spring")
    p.shape("engine", "engine", [(0.60, 0.62, "c"), (0.64, 0.38), (0.80, 0.32, "c"), (0.96, 0.36), (1.0, 0.52), (0.94, 0.70, "c"), (0.76, 0.74, "c")], hl=[(0.8, 0.6, 0.1, 0.06, 0.6)])
    p.shape("engine", "black", [(0.80, 0.72, "c"), (0.96, 0.70, "c"), (0.99, 0.86, "c"), (0.82, 0.88, "c")], smooth=False)
    p.circle("engine", "orange", 0.78, 0.50, 0.07, hl=0.5)
    p.circle("engine", "engine", 0.78, 0.50, 0.04)
    p.shape("engine", "plastic", [(0.62, 0.40, "c"), (0.72, 0.31, "c"), (0.97, 0.33, "c"), (1.02, 0.44, "c"), (0.95, 0.42, "c"), (0.74, 0.38, "c")], smooth=False)
    p.tube("exhaust", "metal", [(0.97, 0.78), (1.03, 0.70), (1.0, 0.56), (0.80, 0.52), (0.58, 0.56), (0.46, 0.64)], 0.036, smooth=True)
    p.shape("exhaust", "plastic", [(0.10, 0.66, "c"), (0.46, 0.585), (0.50, 0.69, "c"), (0.14, 0.77, "c")], hl=[(0.3, 0.69, 0.15, 0.03, 0.7)])
    p.shape("exhaust", "metal", [(0.08, 0.66, "c"), (0.14, 0.645, "c"), (0.165, 0.77, "c"), (0.10, 0.785, "c")], smooth=False)
    for seg in [[(1.06, 1.15), (0.99, 0.80), (0.97, 0.40)], [(1.05, 1.17), (0.66, 1.02), (0.60, 0.56)],
                [(0.62, 0.98), (0.06, 1.06)], [(0.58, 0.68), (0.20, 1.02)], [(0.80, 1.08), (0.84, 0.76)]]:
        p.tube("frame", "frame", seg, 0.026)
    # tail, plate, seat
    p.shape("seat", "black", [(0.02, 1.04, "c"), (-0.14, 0.96), (-0.24, 0.84, "c"), (-0.21, 0.83, "c"), (-0.10, 0.94), (0.04, 1.0, "c")], smooth=False)
    p.shape("seat", "black", [(-0.31, 0.86, "c"), (-0.15, 0.86, "c"), (-0.15, 0.75, "c"), (-0.31, 0.75, "c")], smooth=False, edge=0.003)
    p.circle("seat", "orange", -0.20, 0.90, 0.013)
    p.shape("seat", "orange", [(0.20, 1.11, "c"), (-0.06, 1.12), (-0.30, 1.085), (-0.36, 1.05, "c"), (-0.30, 1.04, "c"), (-0.06, 1.06), (0.18, 1.05, "c")], hl=[(-0.08, 1.1, 0.14, 0.015, 0.8)])
    p.circle("seat", "red", -0.1, 1.085, 0.014)
    p.shape("seat", "white", [(0.56, 1.09, "c"), (0.14, 1.10), (0.09, 1.0, "c"), (0.30, 0.90), (0.52, 0.88, "c")], hl=[(0.32, 1.03, 0.12, 0.04, 0.8)],
            stripes=[("orange", [(0.52, 0.98), (0.18, 1.06), (0.14, 1.03), (0.46, 0.93)])])
    p.shape("seat", "seat", [(0.84, 1.18, "c"), (0.58, 1.16), (0.30, 1.145), (0.02, 1.15, "c"), (0.02, 1.09, "c"), (0.40, 1.085), (0.82, 1.11, "c")], hl=[(0.45, 1.145, 0.2, 0.012, 0.5)])
    # tank + shroud
    p.shape("tank", "paint", [(1.07, 1.26), (0.88, 1.275), (0.74, 1.20), (0.70, 1.09, "c"), (0.86, 1.03), (1.05, 1.07, "c")], hl=[(0.9, 1.22, 0.12, 0.04, 1.0)])
    p.rim_light("tank", [(1.06, 1.255), (0.9, 1.27), (0.76, 1.2)])
    p.shape("tank", "white", [(1.13, 1.20), (0.98, 1.165), (0.82, 1.05), (0.82, 0.93, "c"), (0.96, 0.86), (1.11, 0.92, "c"), (1.145, 1.06)], hl=[(1.0, 1.08, 0.08, 0.06, 0.9)],
            stripes=[("paint", [(1.12, 1.03), (0.98, 0.98), (0.86, 0.90), (0.95, 0.88), (1.12, 0.94)], True),
                     ("black", [(1.0, 1.12), (0.9, 1.06), (0.92, 1.04), (1.02, 1.1)])])
    # fork + front fender + headlight mask
    p.tube("fork", "gold", [at(0.04), at(0.42)], 0.036)
    p.shape("fork", "black", [(at(0.02)[0] - 0.03, at(0.02)[1], "c"), (at(0.02)[0] + 0.03, at(0.02)[1] - 0.01, "c"), (at(0.30)[0] + 0.035, at(0.30)[1], "c"), (at(0.30)[0] - 0.03, at(0.30)[1] + 0.01, "c")], smooth=False)
    p.tube("fork", "orange", [at(0.38), at(0.95)], 0.06)
    p.circle("fork", "black", *at(0.955), 0.022)
    p.shape("front_wheel", "white", [(1.07, 1.03, "c"), (1.22, 1.02), (1.42, 0.985), (1.58, 0.95, "c"), (1.555, 0.93, "c"), (1.40, 0.955), (1.20, 0.975), (1.06, 0.99, "c")], hl=[(1.35, 0.98, 0.15, 0.012, 0.8)],
            stripes=[("paint", [(1.40, 0.98), (1.56, 0.948), (1.55, 0.935), (1.40, 0.958)])])
    p.shape("headlight", "paint", [(1.08, 1.33, "c"), (1.17, 1.29), (1.21, 1.12), (1.19, 1.01, "c"), (1.12, 0.99, "c"), (1.06, 1.12)], hl=[(1.15, 1.22, 0.04, 0.06, 0.9)])
    p.shape("headlight", "black", [(1.135, 1.25, "c"), (1.19, 1.215, "c"), (1.20, 1.04, "c"), (1.14, 1.05, "c")], smooth=False)
    p.shape("headlight", "light", [(1.15, 1.20, "c"), (1.185, 1.185, "c"), (1.19, 1.13, "c"), (1.155, 1.14, "c")], smooth=False, edge=0.002)
    p.shape("headlight", "light", [(1.155, 1.115, "c"), (1.19, 1.105, "c"), (1.19, 1.06, "c"), (1.158, 1.07, "c")], smooth=False, edge=0.002)
    p.shape("headlight", "glass", [(1.09, 1.33, "c"), (1.14, 1.31, "c"), (1.11, 1.39, "c"), (1.07, 1.38, "c")], smooth=False)
    p.tube("bars", "black", [(1.04, 1.29), (0.92, 1.36)], 0.026)
    p.tube("bars", "black", [(0.945, 1.35), (0.91, 1.37)], 0.036)
    p.tube("bars", "black", [(0.98, 1.33), (0.95, 1.48)], 0.012)
    p.shape("bars", "black", [(0.87, 1.495), (0.95, 1.52), (1.0, 1.5), (0.94, 1.47)], edge=0.003)
    p.shape("frame", "black", [(0.56, 0.48, "c"), (0.66, 0.48, "c"), (0.66, 0.53, "c"), (0.56, 0.53, "c")], smooth=False, edge=0.002)
    return {"wb": wb, "headlight": (1.175, 1.16), "front_axle": Af, "rear_axle": Ar, "Rf": Rf, "Rr": Rr}


def bike_rc(p: Painter):
    """Faired sport bike, photographed in blue with white trim and orange wheels."""
    wb, Rr, Rf = 1.34, 0.31, 0.30
    Ar, Af = (0, Rr), (wb, Rf)
    u, at = fork_points(Af, 23.5, 0.72)
    far = (0.045, 0.012)
    p.tube("bars", "black", [(1.06 + far[0], 0.965 + far[1]), (0.97 + far[0], 0.99 + far[1])], 0.026)
    fa, fb = at(0.02), at(0.70)
    p.tube("fork", "black", [(fa[0] + far[0], fa[1] + far[1]), (fb[0] + far[0], fb[1] + far[1])], 0.048)
    p.wheel("rear_wheel", *Ar, Rr, 0.216, kind="cast", rim="orange", disc=0.115, caliper=-30, caliper_mat="black", spokes=5)
    p.wheel("front_wheel", *Af, Rf, 0.216, kind="cast", rim="orange", disc=0.16, caliper=150, caliper_mat="black", spokes=5)
    p.chain("swingarm", (0, Rr), 0.10, (0.60, 0.40), 0.035)
    p.shape("swingarm", "metal", [(0.58, 0.52, "c"), (0.28, 0.44), (0.05, 0.36, "c"), (-0.02, 0.28, "c"), (0.28, 0.35), (0.58, 0.41, "c")], hl=[(0.3, 0.42, 0.15, 0.025, 0.8)])
    p.spring("swingarm", (0.40, 0.44), (0.52, 0.72), 0.055)
    p.shape("engine", "engine", [(0.54, 0.52, "c"), (0.58, 0.33), (0.72, 0.28, "c"), (0.86, 0.32), (0.88, 0.50, "c"), (0.70, 0.58, "c")], hl=[(0.7, 0.45, 0.08, 0.05, 0.5)])
    p.circle("engine", "orange", 0.70, 0.42, 0.06, hl=0.5)
    p.shape("exhaust", "chrome", [(0.10, 0.44, "c"), (0.42, 0.37), (0.47, 0.465, "c"), (0.16, 0.545, "c")], hl=[(0.3, 0.46, 0.14, 0.025, 1)])
    p.shape("exhaust", "black", [(0.08, 0.44, "c"), (0.14, 0.425, "c"), (0.17, 0.545, "c"), (0.11, 0.56, "c")], smooth=False)
    p.tube("exhaust", "metal", [(0.62, 0.30), (0.46, 0.40)], 0.034)
    for seg in [[(1.04, 0.90), (0.66, 0.86), (0.56, 0.56)], [(0.86, 0.90), (0.62, 0.62)],
                [(0.64, 0.87), (0.18, 0.95)], [(0.56, 0.62), (0.30, 0.90)]]:
        p.tube("frame", "frame", seg, 0.022)
    # tail
    p.shape("seat", "black", [(0.03, 0.97, "c"), (-0.10, 0.84), (-0.17, 0.70, "c"), (-0.14, 0.69, "c"), (-0.05, 0.83), (0.06, 0.93, "c")], smooth=False)
    p.shape("seat", "black", [(-0.25, 0.71, "c"), (-0.09, 0.71, "c"), (-0.09, 0.60, "c"), (-0.25, 0.60, "c")], smooth=False, edge=0.003)
    p.shape("seat", "paint", [(0.42, 0.905, "c"), (0.30, 0.975), (0.12, 1.025), (-0.07, 1.055, "c"), (-0.05, 1.02, "c"), (0.10, 0.94), (0.30, 0.855, "c")], hl=[(0.15, 1.0, 0.1, 0.02, 0.9)],
            stripes=[("trim", [(0.30, 0.94), (0.05, 1.03), (0.04, 1.015), (0.28, 0.92)])])
    p.shape("seat", "seat", [(0.68, 0.935, "c"), (0.44, 0.925), (0.34, 0.94, "c"), (0.36, 0.895, "c"), (0.66, 0.885, "c")], hl=[(0.5, 0.925, 0.1, 0.01, 0.5)])
    p.shape("seat", "seat", [(0.35, 0.965, "c"), (0.15, 1.015), (0.13, 0.99, "c"), (0.33, 0.935, "c")])
    # front fender
    fr = Rf + 0.025
    arc = [(Af[0] + fr * math.cos(math.radians(a)) * 0.9, Af[1] + fr * math.sin(math.radians(a))) for a in range(30, 125, 12)]
    inner = [(Af[0] + (fr - 0.026) * math.cos(math.radians(a)) * 0.9, Af[1] + (fr - 0.026) * math.sin(math.radians(a))) for a in range(122, 28, -12)]
    p.shape("front_wheel", "paint", arc + inner, hl=[(Af[0] + 0.04, Af[1] + fr, 0.1, 0.015, 0.8)])
    p.tube("fork", "gold", [at(0.03), at(0.36)], 0.036)
    p.tube("fork", "black", [at(0.30), at(0.70)], 0.054)
    # tank
    p.shape("tank", "paint", [(1.07, 1.03), (0.88, 1.055), (0.72, 0.99), (0.67, 0.92, "c"), (0.82, 0.895), (1.02, 0.935)], hl=[(0.88, 1.02, 0.1, 0.025, 1.0)])
    p.rim_light("tank", [(1.05, 1.03), (0.88, 1.05), (0.74, 0.99)])
    # fairing
    p.shape("tank", "paint", [(1.335, 0.925), (1.31, 0.80), (1.23, 0.70), (1.17, 0.52), (1.09, 0.355, "c"), (0.80, 0.30), (0.61, 0.335, "c"), (0.635, 0.46), (0.74, 0.60), (0.80, 0.80), (0.96, 0.905), (1.13, 1.015), (1.25, 1.035, "c")],
            hl=[(1.12, 0.86, 0.12, 0.07, 1.0), (0.95, 0.45, 0.16, 0.05, 0.5)],
            stripes=[("trim", [(1.21, 0.88), (1.02, 0.73), (1.05, 0.69), (1.24, 0.835)]),
                     ("black", [(0.86, 0.60), (1.02, 0.56), (0.98, 0.47), (0.85, 0.51)]),
                     ("orange", [(0.66, 0.36), (1.06, 0.36), (1.075, 0.39), (0.66, 0.40)])])
    p.rim_light("tank", [(1.32, 0.9), (1.26, 1.02), (1.14, 1.01)])
    p.shape("headlight", "black", [(1.245, 0.975, "c"), (1.335, 0.935, "c"), (1.32, 0.865, "c"), (1.23, 0.905, "c")], smooth=False)
    p.shape("headlight", "light", [(1.255, 0.955, "c"), (1.315, 0.93, "c"), (1.305, 0.89, "c"), (1.245, 0.915, "c")], smooth=False, edge=0.002)
    p.shape("headlight", "glass", [(1.25, 1.035, "c"), (1.19, 1.115), (1.08, 1.13, "c"), (1.10, 1.09), (1.17, 1.055, "c")], hl=[(1.17, 1.09, 0.04, 0.02, 0.5)], edge=0.003)
    p.tube("bars", "black", [(1.06, 0.965), (0.97, 0.99)], 0.026)
    p.tube("bars", "black", [(1.16, 1.04), (1.15, 1.10)], 0.012)
    p.shape("bars", "black", [(1.09, 1.11), (1.14, 1.13), (1.19, 1.115), (1.14, 1.095)], edge=0.003)
    p.shape("frame", "metal", [(0.47, 0.42, "c"), (0.56, 0.42, "c"), (0.57, 0.53, "c"), (0.50, 0.535, "c")], smooth=False, edge=0.002)
    return {"wb": wb, "headlight": (1.29, 0.925), "front_axle": Af, "rear_axle": Ar, "Rf": Rf, "Rr": Rr}


BIKES = {
    "1290-super-adventure-s": dict(fn=bike_1290, palette={"paint": hexrgb("#ff6a00")}, finish="factory-orange", mask=False),
    "1390-super-duke-r": dict(fn=bike_1390, palette={"paint": hexrgb("#ff6a00")}, finish="factory-orange", mask=False),
    "350-exc-f": dict(fn=bike_350, palette={"paint": hexrgb("#f2f0eb"), "trim": hexrgb("#1c4fb4"), "seat": hexrgb("#1c3d96")}, finish="podium-white", mask=True),
    "390-enduro-r": dict(fn=bike_390e, palette={"paint": hexrgb("#ff6a00"), "white": hexrgb("#f1efea")}, finish="factory-orange", mask=False),
    "rc-390": dict(fn=bike_rc, palette={"paint": hexrgb("#1e56c4"), "trim": hexrgb("#f1efea")}, finish="factory-blue", mask=True),
}


def measure(fn, palette):
    """Bounding box of a bike in metres, from a coarse render."""
    S = 200
    s, c = surface(900, 500)
    c.translate(150, 450)
    c.scale(S, -S)
    geo = fn(Painter(c, palette, "mask"))
    rgba = surface_to_rgba(s)
    ys, xs = np.nonzero(rgba[..., 3] > 8)
    x0, x1 = (xs.min() - 150) / S, (xs.max() - 150) / S
    y0, y1 = (450 - ys.max()) / S, (450 - ys.min()) / S
    return (x0, y0, x1, y1), geo


def render(bid, width=1000, margin=14, mode="color", only=None, scale=None, size=None, origin=None):
    spec = BIKES[bid]
    (x0, y0, x1, y1), geo = measure(spec["fn"], spec["palette"])
    if scale is None:
        S = (width - 2 * margin) / (x1 - x0)
        W = width
        H = int(math.ceil((y1 - y0) * S + 2 * margin))
        ox = margin - x0 * S
        oy = H - margin + y0 * S
    else:
        S = scale
        W, H = size
        ox, oy = origin
    s, c = surface(W, H)
    c.translate(ox, oy)
    c.scale(S, -S)
    spec["fn"](Painter(c, spec["palette"], mode, only))
    info = dict(geo)
    info.update(S=S, W=W, H=H, ox=ox, oy=oy)
    return s, info


def to_uv(info, x, y):
    return ((info["ox"] + x * info["S"]) / info["W"], (info["oy"] - y * info["S"]) / info["H"])


def bleed(rgba):
    """Give transparent pixels the colour of the nearest opaque one, so texture filtering
    never pulls in black at the edges."""
    a = rgba[..., 3]
    hole = (a < 250).astype(np.uint8)
    if hole.sum() == 0:
        return rgba
    _, labels = cv2.distanceTransformWithLabels(hole, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(hole == 0)
    lut = np.zeros((labels.max() + 1, 3), np.uint8)
    lut[labels[ys, xs]] = rgba[ys, xs, :3]
    out = rgba.copy()
    sel = hole.astype(bool)
    out[sel, :3] = lut[labels[sel]]
    return out


def main():
    sys.path.insert(0, os.path.join(ROOT, "scripts"))
    from make_bike_maps import make_map, paint_mask_from_render

    out_dir = os.path.join(MEDIA, "bikes")
    os.makedirs(out_dir, exist_ok=True)
    points = {}
    for bid, spec in BIKES.items():
        s, info = render(bid)
        rgba = surface_to_rgba(s)
        rgba = bleed(rgba)
        Image.fromarray(rgba, "RGBA").save(os.path.join(out_dir, f"{bid}.webp"), "WEBP", quality=88, alpha_quality=92, method=6, exact=True)
        # small version for menus, cart and doors
        small = cv2.resize(rgba, (420, int(rgba.shape[0] * 420 / rgba.shape[1])), interpolation=cv2.INTER_AREA)
        Image.fromarray(small, "RGBA").save(os.path.join(out_dir, f"{bid}-sm.webp"), "WEBP", quality=86, alpha_quality=90, method=6)
        Image.fromarray(rgba, "RGBA").save(os.path.join(ROOT, "tools", "out", f"{bid}.png")) if os.path.isdir(os.path.join(ROOT, "tools", "out")) else None
        nm = make_map(rgba)
        Image.fromarray(nm, "RGB").save(os.path.join(out_dir, f"{bid}-map.webp"), "WEBP", quality=90, method=6)
        if spec["mask"]:
            ms, _ = render(bid, mode="mask")
            m = surface_to_rgba(ms)
            mask = paint_mask_from_render(rgba, m)
            Image.fromarray(mask, "RGB").save(os.path.join(out_dir, f"{bid}-mask.webp"), "WEBP", quality=90, method=6)
        rear = to_uv(info, 0.0, 0.0)
        front = to_uv(info, info["wb"], 0.0)
        head = to_uv(info, *info["headlight"])
        points[bid] = {
            "size": [info["W"], info["H"]],
            "rear": [round(rear[0], 4), round(rear[1], 4)],
            "front": [round(front[0], 4), round(front[1], 4)],
            "headlight": [round(head[0], 4), round(head[1], 4)],
            "photoFinish": spec["finish"],
            "mask": spec["mask"],
        }
        print(bid, info["W"], "x", info["H"], points[bid])
    with open(os.path.join(ROOT, "data", "bike-points.json"), "w") as f:
        json.dump(points, f, indent=2)


if __name__ == "__main__":
    main()
