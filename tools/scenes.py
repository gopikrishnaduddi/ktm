"""Stand-in scenes: a drawn rider, simple painted backgrounds, the six rider photos and
the two trade photos. Everything is original vector drawing."""
import math
import os
import random
import sys

import cairocffi as cairo
import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from bikes import BIKES, Painter
from common import MEDIA, hexrgb, lin, mix, rad, shade, surface, surface_to_bgr

TAU = math.tau

# ------------------------------------------------------------------ rider
SUIT = {"suit": hexrgb("#17181b"), "panel": hexrgb("#ff6a00"), "helmet": hexrgb("#ff6a00"), "helmet2": hexrgb("#f1efea"),
        "visor": hexrgb("#1a222c"), "boot": hexrgb("#0f0f11"), "glove": hexrgb("#222327")}

POSES = {
    # joints in bike metres: hip, shoulder, head, elbow, hand, knee, foot (near side); far side offsets added
    "seated_sdr": dict(hip=(0.45, 1.0), sh=(0.74, 1.40), head=(0.86, 1.55), el=(0.88, 1.21), hand=(0.99, 1.09), knee=(0.82, 0.80), foot=(0.57, 0.46)),
    "tuck_rc": dict(hip=(0.46, 1.0), sh=(0.80, 1.20), head=(0.98, 1.24), el=(0.86, 1.02), hand=(0.99, 0.99), knee=(0.74, 0.74), foot=(0.50, 0.50)),
    "stand_dirt": dict(hip=(0.58, 1.34), sh=(0.80, 1.76), head=(0.93, 1.90), el=(1.02, 1.56), hand=(0.94, 1.39), knee=(0.80, 0.94), foot=(0.60, 0.53)),
    "seated_dirt": dict(hip=(0.52, 1.22), sh=(0.74, 1.66), head=(0.86, 1.81), el=(0.95, 1.50), hand=(0.94, 1.39), knee=(0.84, 0.98), foot=(0.60, 0.53)),
    "superman": dict(hip=(0.16, 1.78), sh=(0.70, 1.66), head=(0.88, 1.74), el=(0.84, 1.48), hand=(0.94, 1.39), knee=(-0.26, 1.86), foot=(-0.68, 1.96)),
    "wheelie_sdr": dict(hip=(0.43, 1.0), sh=(0.62, 1.42), head=(0.72, 1.58), el=(0.86, 1.20), hand=(0.99, 1.09), knee=(0.80, 0.80), foot=(0.57, 0.46)),
    "stoppie_sdr": dict(hip=(0.50, 1.18), sh=(0.62, 1.60), head=(0.66, 1.76), el=(0.80, 1.34), hand=(0.99, 1.09), knee=(0.74, 0.86), foot=(0.57, 0.46)),
    "handstand": dict(hip=(0.36, 1.62), sh=(0.40, 1.16), head=(0.36, 1.02), el=(0.30, 1.06), hand=(0.30, 0.96), knee=(0.30, 2.0), foot=(0.42, 2.36)),
}


def _limb(c, a, b, w, col):
    c.set_line_cap(cairo.LINE_CAP_ROUND)
    c.set_line_width(w)
    c.set_source_rgba(*col)
    c.move_to(*a)
    c.line_to(*b)
    c.stroke()


def draw_rider(c, pose, side="near", suit=None, far_off=(0.05, 0.015)):
    s = dict(SUIT)
    if suit:
        s.update(suit)
    P = POSES[pose] if isinstance(pose, str) else pose
    if side == "far":
        o = far_off
        dark = shade(s["suit"], -0.2)
        _limb(c, (P["hip"][0] + o[0], P["hip"][1] + o[1]), (P["knee"][0] + o[0], P["knee"][1] + o[1]), 0.15, dark)
        _limb(c, (P["knee"][0] + o[0], P["knee"][1] + o[1]), (P["foot"][0] + o[0], P["foot"][1] + o[1]), 0.115, dark)
        _limb(c, (P["sh"][0] + o[0], P["sh"][1] + o[1]), (P["el"][0] + o[0] + 0.02, P["el"][1] + o[1]), 0.095, dark)
        _limb(c, (P["el"][0] + o[0] + 0.02, P["el"][1] + o[1]), (P["hand"][0] + o[0], P["hand"][1] + o[1]), 0.085, dark)
        return
    # torso
    hx, hy = P["hip"]
    sx, sy = P["sh"]
    _limb(c, (hx, hy), (sx, sy), 0.27, s["suit"])
    # suit panel stripe down the side of the torso and leg
    _limb(c, (hx + (sx - hx) * 0.15, hy + (sy - hy) * 0.15), (hx + (sx - hx) * 0.85, hy + (sy - hy) * 0.85), 0.05, s["panel"])
    # leg
    _limb(c, P["hip"], P["knee"], 0.16, s["suit"])
    _limb(c, P["knee"], P["foot"], 0.12, s["suit"])
    _limb(c, (P["hip"][0] + (P["knee"][0] - P["hip"][0]) * 0.2, P["hip"][1] + (P["knee"][1] - P["hip"][1]) * 0.2), P["knee"], 0.035, s["panel"])
    fx, fy = P["foot"]
    c.set_source_rgba(*s["boot"])
    c.arc(fx + 0.03, fy - 0.01, 0.065, 0, TAU)
    c.fill()
    # knee slider
    c.set_source_rgba(*shade(s["suit"], 0.25))
    c.arc(*P["knee"], 0.05, 0, TAU)
    c.fill()
    # arm
    _limb(c, P["sh"], P["el"], 0.1, s["suit"])
    _limb(c, P["el"], P["hand"], 0.09, s["suit"])
    c.set_source_rgba(*s["glove"])
    c.arc(*P["hand"], 0.05, 0, TAU)
    c.fill()
    # helmet
    hx, hy = P["head"]
    ang = math.atan2(hy - sy, hx - sx) - math.pi / 2
    c.save()
    c.translate(hx, hy)
    c.rotate(ang * 0.4)
    c.new_path()
    c.arc(0, 0, 0.15, 0, TAU)
    c.set_source(rad(-0.05, 0.06, 0, 0.2, [(0, shade(s["helmet"], 0.35)), (0.7, s["helmet"]), (1, shade(s["helmet"], -0.4))]))
    c.fill()
    c.new_path()
    c.arc(0, 0, 0.15, math.radians(200), math.radians(260))
    c.arc_negative(0, 0, 0.1, math.radians(260), math.radians(200))
    c.close_path()
    c.set_source_rgba(*s["helmet2"])
    c.fill()
    # visor facing forward (+x)
    c.new_path()
    c.move_to(0.06, 0.07)
    c.curve_to(0.17, 0.05, 0.17, -0.04, 0.10, -0.06)
    c.line_to(0.04, -0.02)
    c.close_path()
    c.set_source_rgba(*s["visor"])
    c.fill()
    c.new_path()
    c.move_to(0.09, 0.05)
    c.line_to(0.14, 0.03)
    c.set_line_width(0.012)
    c.set_source_rgba(1, 1, 1, 0.35)
    c.stroke()
    c.restore()


def place_bike(c, bid, x, y, scale, rot=0.0, pivot="rear", wheel_spin=0.0):
    """Sets up bike metres at pixel (x, y) for the chosen pivot, rotated (radians, + = nose up)."""
    spec = BIKES[bid]
    wb = {"1290-super-adventure-s": 1.56, "1390-super-duke-r": 1.48, "350-exc-f": 1.48, "390-enduro-r": 1.47, "rc-390": 1.34}[bid]
    c.translate(x, y)
    c.scale(scale, -scale)
    if pivot == "front":
        c.translate(wb, 0)
        c.rotate(rot)
        c.translate(-wb, 0)
    else:
        c.rotate(rot)
    return spec, wb


def bike_with_rider(c, bid, pose, suit=None, far=True):
    spec = BIKES[bid]
    if far:
        draw_rider(c, pose, "far", suit)
    spec["fn"](Painter(c, spec["palette"], "color"))
    draw_rider(c, pose, "near", suit)


# ------------------------------------------------------------------ painting helpers
def sky(c, w, h, top, mid, bottom, horizon=0.62):
    c.set_source(lin(0, 0, 0, h * horizon, [(0, hexrgb(top)), (0.6, hexrgb(mid)), (1, hexrgb(bottom))]))
    c.paint()


def hills(c, w, h, base_y, amp, color, seed, step=40, jag=0.0):
    rnd = random.Random(seed)
    c.new_path()
    c.move_to(-10, h + 10)
    phase = rnd.random() * 10
    for x in range(-10, w + step + 10, step):
        y = base_y - amp * (0.5 + 0.5 * math.sin(x / w * 5 + phase)) * (0.7 + 0.3 * math.sin(x / w * 13 + phase * 2)) - rnd.random() * jag
        c.line_to(x, y)
    c.line_to(w + 10, h + 10)
    c.close_path()
    c.set_source_rgba(*hexrgb(color) if isinstance(color, str) else color)
    c.fill()


def pines(c, w, base_y, n, hmin, hmax, color, seed):
    rnd = random.Random(seed)
    for _ in range(n):
        x = rnd.random() * w
        hh = rnd.uniform(hmin, hmax)
        ww = hh * rnd.uniform(0.28, 0.36)
        c.new_path()
        for k in range(4):
            t0 = k / 4
            yb = base_y - hh * t0 * 0.85
            wb = ww * (1 - t0 * 0.7)
            c.move_to(x - wb / 2, yb)
            c.line_to(x, yb - hh * 0.38)
            c.line_to(x + wb / 2, yb)
            c.close_path()
        c.set_source_rgba(*hexrgb(color))
        c.fill()


def dust(c, cx, cy, n, spread, size, col, seed, alpha=0.25):
    rnd = random.Random(seed)
    for _ in range(n):
        x = cx + rnd.gauss(0, spread[0])
        y = cy + rnd.gauss(0, spread[1])
        r = size * rnd.uniform(0.5, 1.4)
        c.set_source(rad(x, y, 0, r, [(0, (*col[:3], alpha)), (1, (*col[:3], 0))]))
        c.arc(x, y, r, 0, TAU)
        c.fill()


def speed_lines(c, w, h, n, col, seed, y0=0, y1=None, alpha=0.25):
    rnd = random.Random(seed)
    y1 = h if y1 is None else y1
    for _ in range(n):
        y = rnd.uniform(y0, y1)
        x = rnd.uniform(-200, w)
        L = rnd.uniform(120, 420)
        c.set_source(lin(x, 0, x + L, 0, [(0, (*col[:3], 0)), (0.5, (*col[:3], alpha)), (1, (*col[:3], 0))]))
        c.rectangle(x, y, L, rnd.uniform(1.5, 4))
        c.fill()


def grain(img, amount=6, seed=1):
    rnd = np.random.default_rng(seed)
    noise = rnd.normal(0, amount, img.shape[:2]).astype(np.float32)
    out = img.astype(np.float32) + noise[..., None]
    return np.clip(out, 0, 255).astype(np.uint8)


def save_webp(bgr, path, q=82):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)).save(path, "WEBP", quality=q, method=6)


# ------------------------------------------------------------------ rider photos
def photo_superman():
    W, H = 1400, 980
    s, c = surface(W, H)
    sky(c, W, H, "#2a5fa8", "#79a9dc", "#f3d2a2", 0.95)
    c.set_source(rad(1080, 260, 0, 380, [(0, hexrgb("#fff4d6", 0.9)), (1, hexrgb("#fff4d6", 0))]))
    c.paint()
    hills(c, W, H, 820, 140, "#8aa2b8", 3, jag=6)
    hills(c, W, H, 900, 120, "#c9874e", 4, jag=12)
    # dirt ramp lip in the corner
    c.new_path()
    c.move_to(-20, H)
    c.line_to(-20, 760)
    c.curve_to(120, 770, 260, 860, 330, H)
    c.close_path()
    c.set_source(lin(0, 760, 0, H, [(0, hexrgb("#8b5a33")), (1, hexrgb("#4a2c17"))]))
    c.fill()
    dust(c, 230, 830, 60, (90, 30), 38, hexrgb("#d9a774"), 5, 0.22)
    c.save()
    place_bike(c, "350-exc-f", 540, 740, 300, rot=math.radians(12))
    bike_with_rider(c, "350-exc-f", "superman")
    c.restore()
    return s


def photo_pine():
    W, H = 1000, 1250
    s, c = surface(W, H)
    sky(c, W, H, "#b7c6c9", "#d8d6c6", "#e8d9b8", 0.6)
    c.set_source(rad(700, 300, 0, 600, [(0, hexrgb("#fff3d0", 0.7)), (1, hexrgb("#fff3d0", 0))]))
    c.paint()
    pines(c, W, 720, 26, 260, 420, "#5f7468", 11)
    pines(c, W, 760, 20, 360, 560, "#3c4d43", 12)
    hills(c, W, H, 860, 60, "#7b5a3c", 13, jag=10)
    c.set_source(lin(0, 860, 0, H, [(0, hexrgb("#8d6a47")), (1, hexrgb("#4d3622"))]))
    c.rectangle(0, 860, W, H)
    c.fill()
    pines(c, W, 1250, 4, 700, 900, "#1f2a24", 14)
    dust(c, 260, 940, 70, (110, 40), 48, hexrgb("#c49a6c"), 15, 0.25)
    c.save()
    place_bike(c, "390-enduro-r", 230, 1010, 360, rot=math.radians(-4))
    bike_with_rider(c, "390-enduro-r", "stand_dirt", suit={"helmet": hexrgb("#f1efea"), "helmet2": hexrgb("#ff6a00")})
    c.restore()
    return s


def track_bg(c, W, H, horizon):
    sky(c, W, H, "#5d6670", "#9aa3aa", "#c8cbcb", horizon / H)
    hills(c, W, H, horizon, 40, "#6d776f", 21)
    c.set_source(lin(0, horizon, 0, H, [(0, hexrgb("#3b3d41")), (1, hexrgb("#1d1e21"))]))
    c.rectangle(0, horizon, W, H)
    c.fill()
    # kerb stripes
    for i in range(-2, 40):
        x = i * 70
        c.new_path()
        c.move_to(x, horizon + 60)
        c.line_to(x + 70, horizon + 60)
        c.line_to(x + 50, horizon + 96)
        c.line_to(x - 20, horizon + 96)
        c.close_path()
        c.set_source_rgba(*(hexrgb("#d4231c") if i % 2 else hexrgb("#f1efea")))
        c.fill()


def photo_flat_out():
    W, H = 1400, 980
    s, c = surface(W, H)
    track_bg(c, W, H, 520)
    speed_lines(c, W, H, 70, (1, 1, 1), 31, 120, 900, 0.18)
    dust(c, 420, 760, 140, (220, 60), 70, hexrgb("#e9e6e0"), 32, 0.32)
    c.save()
    place_bike(c, "rc-390", 520, 860, 360)
    bike_with_rider(c, "rc-390", "tuck_rc", suit={"helmet": hexrgb("#1e56c4"), "helmet2": hexrgb("#f1efea")})
    c.restore()
    dust(c, 300, 720, 90, (180, 70), 80, hexrgb("#f2f0ec"), 33, 0.22)
    return s


def photo_full_tuck():
    W, H = 1000, 1250
    s, c = surface(W, H)
    track_bg(c, W, H, 560)
    speed_lines(c, W, H, 90, (1, 1, 1), 41, 0, H, 0.22)
    c.save()
    place_bike(c, "rc-390", -260, 1060, 720)
    bike_with_rider(c, "rc-390", "tuck_rc", suit={"helmet": hexrgb("#ff6a00")})
    c.restore()
    return s


def road_bg(c, W, H, horizon, sky_cols=("#7f9bb7", "#c7d3db", "#e9e3d3")):
    sky(c, W, H, *sky_cols, horizon / H)
    hills(c, W, H, horizon - 10, 70, "#8c9e8a", 51, jag=4)
    hills(c, W, H, horizon + 30, 40, "#6f8a5a", 52, jag=4)
    c.set_source(lin(0, horizon + 30, 0, H, [(0, hexrgb("#a9b26c")), (1, hexrgb("#6a7a3a"))]))
    c.rectangle(0, horizon + 30, W, H)
    c.fill()
    road_y = horizon + 140
    c.set_source(lin(0, road_y, 0, H, [(0, hexrgb("#45474b")), (1, hexrgb("#26272a"))]))
    c.rectangle(0, road_y, W, H)
    c.fill()
    c.set_source_rgba(0.95, 0.95, 0.9, 0.85)
    for i in range(0, W, 160):
        c.rectangle(i, road_y + (H - road_y) * 0.55, 80, 8)
    c.fill()


def photo_wheelie():
    W, H = 1400, 980
    s, c = surface(W, H)
    road_bg(c, W, H, 520)
    c.save()
    place_bike(c, "1390-super-duke-r", 420, 900, 340, rot=math.radians(26))
    bike_with_rider(c, "1390-super-duke-r", "wheelie_sdr", suit={"helmet": hexrgb("#16171a"), "helmet2": hexrgb("#ff6a00")})
    c.restore()
    speed_lines(c, W, H, 30, (1, 1, 1), 61, 600, 960, 0.15)
    return s


def photo_stoppie():
    W, H = 1000, 1250
    s, c = surface(W, H)
    sky(c, W, H, "#e08a3c", "#f3b46a", "#f8dcb0", 0.68)
    c.set_source(rad(500, 820, 0, 420, [(0, hexrgb("#fff1cc", 0.95)), (1, hexrgb("#fff1cc", 0))]))
    c.paint()
    # city skyline
    rnd = random.Random(71)
    x = 0
    while x < W:
        bw = rnd.randint(50, 120)
        bh = rnd.randint(120, 380)
        c.rectangle(x, 860 - bh, bw, bh)
        c.set_source_rgba(*hexrgb("#5a3a2a"))
        c.fill()
        for wy in range(860 - bh + 14, 850, 26):
            for wx in range(x + 10, x + bw - 10, 18):
                if rnd.random() < 0.35:
                    c.rectangle(wx, wy, 8, 12)
                    c.set_source_rgba(1, 0.8, 0.45, 0.9)
                    c.fill()
        x += bw + rnd.randint(4, 16)
    c.set_source(lin(0, 860, 0, H, [(0, hexrgb("#2e2a2a")), (1, hexrgb("#151313"))]))
    c.rectangle(0, 860, W, H)
    c.fill()
    c.save()
    place_bike(c, "1390-super-duke-r", 90, 1110, 380, rot=math.radians(-24), pivot="front")
    bike_with_rider(c, "1390-super-duke-r", "stoppie_sdr")
    c.restore()
    return s


def trade_sell():
    W, H = 1600, 1000
    s, c = surface(W, H)
    c.set_source(lin(0, 0, 0, H, [(0, hexrgb("#2b2621")), (0.7, hexrgb("#1c1916")), (1, hexrgb("#0f0e0d"))]))
    c.paint()
    # pegboard and bench
    for y in range(120, 520, 34):
        for x in range(80, 760, 34):
            c.arc(x, y, 3, 0, TAU)
    c.set_source_rgba(0, 0, 0, 0.35)
    c.fill()
    for (x, y, w_, h_) in [(140, 200, 14, 120), (190, 180, 60, 14), (300, 220, 10, 150), (420, 190, 90, 26), (560, 240, 16, 110)]:
        c.rectangle(x, y, w_, h_)
        c.set_source_rgba(*hexrgb("#4a4440"))
        c.fill()
    c.rectangle(60, 560, 720, 40)
    c.set_source_rgba(*hexrgb("#3a2a1c"))
    c.fill()
    c.rectangle(80, 600, 30, 240)
    c.rectangle(720, 600, 30, 240)
    c.fill()
    # floor
    c.set_source(lin(0, 760, 0, H, [(0, hexrgb("#3a3631")), (1, hexrgb("#1a1816"))]))
    c.rectangle(0, 760, W, H)
    c.fill()
    # lamp cone
    c.set_source(rad(1060, 60, 0, 760, [(0, hexrgb("#ffd9a0", 0.55)), (0.6, hexrgb("#ffb060", 0.12)), (1, hexrgb("#ffb060", 0))]))
    c.paint()
    c.rectangle(1030, 0, 60, 70)
    c.set_source_rgba(*hexrgb("#111111"))
    c.fill()
    c.save()
    c.translate(1060, 880)
    c.scale(1, 0.12)
    c.set_source(rad(0, 0, 0, 520, [(0, (0, 0, 0, 0.6)), (1, (0, 0, 0, 0))]))
    c.paint()
    c.restore()
    c.save()
    spec, wb = place_bike(c, "390-enduro-r", 760, 900, 360)
    spec["fn"](Painter(c, spec["palette"], "color"))
    c.restore()
    return s


def trade_buy():
    W, H = 1600, 1000
    s, c = surface(W, H)
    c.set_source(lin(0, 0, 0, H, [(0, hexrgb("#e9e6e0")), (0.62, hexrgb("#d9d5ce")), (1, hexrgb("#bdb7ae"))]))
    c.paint()
    c.rectangle(980, 120, 520, 440)
    c.set_source_rgba(*hexrgb("#ff6a00"))
    c.fill()
    c.set_source(lin(0, 640, 0, H, [(0, hexrgb("#cfcac2")), (1, hexrgb("#a49d93"))]))
    c.rectangle(0, 640, W, H)
    c.fill()
    for (bid, x, y, sc) in [("1290-super-adventure-s", 980, 760, 210), ("1390-super-duke-r", 120, 830, 260), ("rc-390", 620, 930, 300)]:
        c.save()
        c.translate(x + sc * 0.7, y + 6)
        c.scale(1, 0.1)
        c.set_source(rad(0, 0, 0, sc * 1.3, [(0, (0, 0, 0, 0.35)), (1, (0, 0, 0, 0))]))
        c.paint()
        c.restore()
        c.save()
        spec, wb = place_bike(c, bid, x, y, sc)
        spec["fn"](Painter(c, spec["palette"], "color"))
        c.restore()
    return s


def main():
    out = os.path.join(MEDIA, "riders")
    for name, fn in [("superman", photo_superman), ("pine-run", photo_pine), ("flat-out", photo_flat_out),
                     ("full-tuck", photo_full_tuck), ("wheelie", photo_wheelie), ("stoppie", photo_stoppie)]:
        img = grain(surface_to_bgr(fn()), 5)
        save_webp(img, os.path.join(out, f"{name}.webp"), 80)
        print(name, img.shape)
    for name, fn in [("sell", trade_sell), ("buy", trade_buy)]:
        img = grain(surface_to_bgr(fn()), 4)
        save_webp(img, os.path.join(MEDIA, "trade", f"{name}.webp"), 80)
        print(name, img.shape)


if __name__ == "__main__":
    main()
