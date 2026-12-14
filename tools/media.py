"""Stand-in reels (vertical videos with a synthesised engine) and the logo film.

    python3 tools/media.py reels     -> public/media/reels/<id>.mp4, <id>-loop.mp4, <id>-poster.webp
    python3 tools/media.py logo      -> public/media/logo/logo.mp4, logo.webm, logo-poster.webp
"""
import json
import math
import os
import random
import shutil
import subprocess
import sys
import tempfile
import wave

import cairocffi as cairo
import cv2
import numpy as np
from scipy.signal import butter, lfilter

sys.path.insert(0, os.path.dirname(__file__))
from bikes import BIKES, Painter
from common import MEDIA, ROOT, draw_text, ease_io, ease_out, hexrgb, lin, rad, saira, surface, surface_to_bgr, text_width
from scenes import bike_with_rider, dust, hills, place_bike, sky

TAU = math.tau
W, H, FPS = 540, 960, 24


# ------------------------------------------------------------------ audio
def engine(duration, rpm, per_rev, lope=0.15, squeal=None, sr=44100, seed=1):
    n = int(duration * sr)
    t = np.arange(n) / sr
    r = rpm(t)
    f = r / 60.0 * per_rev
    ph = TAU * np.cumsum(f) / sr
    x = 0.62 * np.sin(ph) + 0.34 * np.sin(2 * ph + 0.7) + 0.2 * np.sin(3 * ph + 1.3) + 0.1 * np.sin(5 * ph + 0.4)
    x *= 1 - lope + lope * np.sin(ph / 2)
    x = np.tanh(2.4 * x)
    rng = np.random.default_rng(seed)
    noise = rng.normal(0, 1, n)
    b, a = butter(2, 1800 / (sr / 2))
    noise = lfilter(b, a, noise) * (0.06 + 0.22 * np.clip(r / 10000, 0, 1))
    y = 0.75 * x + noise
    if squeal is not None:
        b2, a2 = butter(2, [1400 / (sr / 2), 3600 / (sr / 2)], btype="band")
        sq = lfilter(b2, a2, rng.normal(0, 1, n)) * squeal(t)
        y += sq * 0.9
    # wind and road
    b3, a3 = butter(1, 600 / (sr / 2))
    y += lfilter(b3, a3, rng.normal(0, 1, n)) * 0.08
    b4, a4 = butter(2, 2600 / (sr / 2))
    y = lfilter(b4, a4, y)
    fade = np.clip(t / 0.4, 0, 1) * np.clip((duration - t) / 0.6, 0, 1)
    y = y * fade
    y = y / max(1e-6, np.abs(y).max()) * 0.8
    return (y * 32767).astype(np.int16), sr


def write_wav(path, data, sr):
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(data.tobytes())


def ramp(points):
    """piecewise-linear rpm curve from [(t, rpm), ...] plus a little wobble"""
    ts = np.array([p[0] for p in points])
    rs = np.array([p[1] for p in points])
    return lambda t: np.interp(t, ts, rs) * (1 + 0.01 * np.sin(t * 7.3))


# ------------------------------------------------------------------ reels
def vignette(c, strength=0.65):
    c.set_source(rad(W / 2, H * 0.5, H * 0.25, H * 0.75, [(0, (0, 0, 0, 0)), (1, (0, 0, 0, strength))]))
    c.paint()


def reel_up_close(t, dur):
    s, c = surface(W, H)
    c.set_source(lin(0, 0, 0, H, [(0, hexrgb("#0d0d0f")), (1, hexrgb("#1c1714"))]))
    c.paint()
    c.set_source(rad(W / 2, H * 0.45, 0, 560, [(0, hexrgb("#4d2c16", 0.8)), (1, (0, 0, 0, 0))]))
    c.paint()
    path = [(0.0, (0.05, 0.36), 820), (0.2, (0.62, 0.40), 760), (0.42, (0.92, 0.95), 700), (0.62, (1.30, 0.88), 820),
            (0.8, (1.46, 0.36), 700), (1.0, (0.74, 0.62), 245)]
    u = t / dur
    for i in range(len(path) - 1):
        if path[i][0] <= u <= path[i + 1][0]:
            k = ease_io((u - path[i][0]) / (path[i + 1][0] - path[i][0]))
            (x0, y0), s0 = path[i][1], path[i][2]
            (x1, y1), s1 = path[i + 1][1], path[i + 1][2]
            fx, fy, sc = x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, s0 + (s1 - s0) * k
            break
    layer = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    lc = cairo.Context(layer)
    lc.translate(W / 2 - fx * sc, H * 0.52 + fy * sc)
    lc.scale(sc, -sc)
    spec = BIKES["1390-super-duke-r"]
    spec["fn"](Painter(lc, spec["palette"], "color"))
    c.set_source_surface(layer, 0, 0)
    c.paint()
    x = -400 + ((t * 0.55) % 1.6) * (W + 800) / 1.6
    c.set_source(lin(x - 160, 0, x + 160, H * 0.4, [(0, (1, 1, 1, 0)), (0.5, (1, 0.95, 0.88, 0.32)), (1, (1, 1, 1, 0))]))
    c.mask_surface(layer, 0, 0)
    vignette(c)
    return s


def lane_bg(c, t, speed, horizon=560):
    sky(c, W, H, "#8aa5bf", "#cdd8de", "#ebe5d4", horizon / H)
    c.save()
    c.translate(-(t * speed * 0.04) % 400, 0)
    for k in range(3):
        c.save()
        c.translate(k * 400 - 400, 0)
        hills(c, 400, H, horizon - 6, 60, "#93a492", 61, step=40)
        c.restore()
    c.restore()
    c.set_source(lin(0, horizon, 0, H, [(0, hexrgb("#b9b56f")), (1, hexrgb("#7c8a3e"))]))
    c.rectangle(0, horizon, W, H)
    c.fill()
    # crop rows rushing by
    off = (t * speed * 0.5) % 60
    c.set_source_rgba(0.55, 0.52, 0.25, 0.45)
    for i in range(-1, 12):
        c.rectangle(i * 60 - off, horizon + 14, 4, 140)
    c.fill()
    road = horizon + 190
    c.set_source(lin(0, road, 0, H, [(0, hexrgb("#4a4c50")), (1, hexrgb("#242528"))]))
    c.rectangle(0, road, W, H)
    c.fill()
    off = (t * speed) % 180
    c.set_source_rgba(0.95, 0.95, 0.9, 0.9)
    for i in range(-1, 5):
        c.rectangle(i * 180 - off, road + 120, 90, 7)
    c.fill()
    return road


def reel_wheelie(t, dur):
    s, c = surface(W, H)
    speed = 620
    road = lane_bg(c, t, speed)
    a = ease_out((t - 2.0) / 1.1) * 28 * (1 - ease_io((t - 9.4) / 1.0))
    a += math.sin(t * 2.1) * 2.0 * (1 if 3.2 < t < 9.4 else 0)
    dust(c, 150, road + 70, 20, (50, 14), 24, hexrgb("#d8cdb4"), int(t * 24), 0.2)
    c.save()
    place_bike(c, "350-exc-f", 100, road + 80, 205, rot=math.radians(a))
    bike_with_rider(c, "350-exc-f", "seated_dirt", suit={"helmet": hexrgb("#f1efea"), "helmet2": hexrgb("#1c4fb4")})
    c.restore()
    vignette(c, 0.35)
    return s


class Smoke:
    def __init__(self, seed=3):
        self.rnd = random.Random(seed)
        self.p = []

    def step(self, t, dt, origin, rate, on):
        if on:
            for _ in range(int(rate * dt + self.rnd.random())):
                self.p.append([origin[0] + self.rnd.gauss(0, 6), origin[1], self.rnd.uniform(-90, -40), self.rnd.uniform(-60, -20), 14, 0.0])
        for q in self.p:
            q[0] += q[2] * dt
            q[1] += q[3] * dt
            q[2] *= 0.985
            q[3] -= 6 * dt
            q[4] += 34 * dt
            q[5] += dt
        self.p = [q for q in self.p if q[5] < 6.5]

    def draw(self, c):
        for x, y, vx, vy, r, age in self.p:
            a = 0.16 * min(1, age * 3) * max(0, 1 - age / 6.5)
            c.set_source(rad(x, y, 0, r, [(0, (0.92, 0.92, 0.92, a)), (1, (0.92, 0.92, 0.92, 0))]))
            c.arc(x, y, r, 0, TAU)
            c.fill()


def reel_burnout_factory():
    smoke = Smoke()
    state = {"t": 0.0}

    def frame(t, dur):
        dt = t - state["t"]
        state["t"] = t
        s, c = surface(W, H)
        sky(c, W, H, "#9aa1a8", "#c3c6c7", "#d9d7d1", 0.45)
        c.rectangle(0, 250, W, 350)
        c.set_source_rgba(*hexrgb("#6d6f73"))
        c.fill()
        for i in range(3):
            c.rectangle(40 + i * 170, 330, 140, 270)
            c.set_source_rgba(*hexrgb("#8b8e93"))
            c.fill()
            for k in range(14):
                c.rectangle(40 + i * 170, 334 + k * 19, 140, 2)
            c.set_source_rgba(0, 0, 0, 0.25)
            c.fill()
        c.set_source(lin(0, 600, 0, H, [(0, hexrgb("#8f8c86")), (1, hexrgb("#545149"))]))
        c.rectangle(0, 600, W, H)
        c.fill()
        ground = 790
        shake = math.sin(t * 61) * 1.2
        rear = (130 + shake, ground - 8)
        on = 1.0 < t < dur - 1.4
        smoke.step(t, dt if dt > 0 else 1 / FPS, rear, 34, on)
        smoke.draw(c)
        c.save()
        place_bike(c, "390-enduro-r", 130 + shake, ground, 200)
        bike_with_rider(c, "390-enduro-r", "handstand", suit={"helmet": hexrgb("#d01818"), "helmet2": hexrgb("#f1efea")}, far=False)
        c.restore()
        # black rubber mark
        c.save()
        c.translate(120, ground + 4)
        c.scale(1, 0.12)
        c.set_source(rad(0, 0, 0, 120, [(0, (0, 0, 0, 0.35 * min(1, t / 4))), (1, (0, 0, 0, 0))]))
        c.paint()
        c.restore()
        vignette(c, 0.4)
        return s
    return frame


def reel_open_road(t, dur):
    s, c = surface(W, H)
    horizon = 520
    sky(c, W, H, "#6f767d", "#a3a9ad", "#c1c3c2", horizon / H)
    c.save()
    c.translate(-(t * 18) % 400, 0)
    for k in range(3):
        c.save()
        c.translate(k * 400 - 400, 0)
        hills(c, 400, H, horizon, 50, "#7d8582", 81, step=40)
        c.restore()
    c.restore()
    c.set_source(lin(0, horizon, 0, H, [(0, hexrgb("#3c3f44")), (1, hexrgb("#1b1c1f"))]))
    c.rectangle(0, horizon, W, H)
    c.fill()
    # guard rail
    off = (t * 900) % 120
    c.set_source_rgba(0.8, 0.82, 0.84, 0.9)
    c.rectangle(0, horizon + 70, W, 10)
    c.fill()
    for i in range(-1, 7):
        c.rectangle(i * 120 - off, horizon + 70, 8, 46)
    c.set_source_rgba(0.45, 0.47, 0.5, 1)
    c.fill()
    # wet sheen and lane marks
    c.set_source(lin(0, horizon + 140, 0, H, [(0, (1, 1, 1, 0.06)), (1, (1, 1, 1, 0))]))
    c.rectangle(0, horizon + 140, W, H)
    c.fill()
    off = (t * 1100) % 200
    c.set_source_rgba(0.95, 0.95, 0.92, 0.85)
    for i in range(-1, 5):
        c.rectangle(i * 200 - off, horizon + 330, 110, 6)
    c.fill()
    ground = horizon + 300
    bob = math.sin(t * 9) * 1.4
    dust(c, 140, ground - 20, 28, (60, 16), 26, hexrgb("#c9ccd0"), int(t * 24), 0.18)
    c.save()
    place_bike(c, "1390-super-duke-r", 105, ground + bob, 200, rot=math.radians(math.sin(t * 2.3) * 0.6))
    bike_with_rider(c, "1390-super-duke-r", "seated_sdr", suit={"helmet": hexrgb("#d01818"), "helmet2": hexrgb("#f1efea")})
    c.restore()
    vignette(c, 0.45)
    return s


REELS = {
    "up-close": dict(dur=14.0, frame=reel_up_close, audio=lambda d: engine(d, ramp([(0, 1300), (5, 1400), (7, 3800), (8, 1500), (11, 1300), (12, 4200), (13, 1500)]), 1.0, 0.25)),
    "wheelie": dict(dur=12.0, frame=reel_wheelie, audio=lambda d: engine(d, ramp([(0, 4000), (1.8, 6500), (2.2, 9000), (5, 8200), (6, 9200), (9.5, 8600), (10.5, 5000), (12, 4600)]), 0.5, 0.0)),
    "burnout": dict(dur=12.0, frame=None, audio=lambda d: engine(d, ramp([(0, 1800), (0.8, 2000), (1.2, 8800), (10.5, 9200), (11, 3000), (12, 1600)]), 0.5, 0.0, squeal=lambda t: np.clip((t - 1.1) * 2, 0, 1) * np.clip((10.6 - t) * 2, 0, 1))),
    "open-road": dict(dur=14.0, frame=reel_open_road, audio=lambda d: engine(d, ramp([(0, 5200), (2.5, 8800), (2.7, 6200), (5.5, 9000), (5.7, 6800), (9, 8800), (9.2, 7000), (14, 7400)]), 1.0, 0.18)),
}


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True)


def make_reels():
    out = os.path.join(MEDIA, "reels")
    os.makedirs(out, exist_ok=True)
    meta = {}
    for rid, spec in REELS.items():
        frame_fn = spec["frame"] or reel_burnout_factory()
        dur = spec["dur"]
        tmp = tempfile.mkdtemp()
        n = int(dur * FPS)
        for i in range(n):
            s = frame_fn(i / FPS, dur)
            cv2.imwrite(os.path.join(tmp, f"{i:04d}.jpg"), surface_to_bgr(s), [cv2.IMWRITE_JPEG_QUALITY, 92])
        data, sr = spec["audio"](dur)
        wav = os.path.join(tmp, "a.wav")
        write_wav(wav, data, sr)
        src = os.path.join(tmp, "%04d.jpg")
        ffmpeg("-framerate", str(FPS), "-i", src, "-i", wav, "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-pix_fmt", "yuv420p",
               "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-shortest", os.path.join(out, f"{rid}.mp4"))
        ffmpeg("-framerate", str(FPS), "-i", src, "-vf", "scale=270:480", "-c:v", "libx264", "-preset", "veryfast", "-crf", "31", "-pix_fmt", "yuv420p",
               "-an", "-movflags", "+faststart", os.path.join(out, f"{rid}-loop.mp4"))
        first = cv2.imread(os.path.join(tmp, f"{int(FPS * 0.5):04d}.jpg"))
        cv2.imwrite(os.path.join(out, f"{rid}-poster.webp"), first, [cv2.IMWRITE_WEBP_QUALITY, 78])
        cv2.imwrite(os.path.join(out, f"{rid}-poster-sm.webp"), cv2.resize(first, (270, 480), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 74])
        shutil.rmtree(tmp)
        meta[rid] = {"duration": dur}
        print(rid, dur, "s", os.path.getsize(os.path.join(out, f"{rid}.mp4")) // 1024, "KB,", os.path.getsize(os.path.join(out, f"{rid}-loop.mp4")) // 1024, "KB loop", flush=True)
    with open(os.path.join(ROOT, "data", "reel-durations.json"), "w") as fh:
        json.dump(meta, fh, indent=2)


# ------------------------------------------------------------------ logo film
def make_logo():
    out = os.path.join(MEDIA, "logo")
    os.makedirs(out, exist_ok=True)
    LW, LH, LFPS, DUR = 960, 540, 30, 1.9
    fonts = {w: saira(900, w) for w in (50, 56, 62, 70, 80)}
    block_font = saira(900, 88)
    tmp = tempfile.mkdtemp()
    word = "BIKEVILLE"
    size = 92
    total_w = 210 + 26 + text_width(fonts[62], word, size, 0.01)
    x0 = (LW - total_w) / 2
    cy = LH / 2
    n = int(DUR * LFPS)
    for i in range(n):
        t = i / LFPS
        s, c = surface(LW, LH)
        zoom = 1 + 0.03 * ease_io((t - 1.2) / 0.7)
        c.translate(LW / 2, cy)
        c.scale(zoom, zoom)
        c.translate(-LW / 2, -cy)
        # orange block slides in, leaning
        k = ease_out(t / 0.5)
        bx = x0 - 260 * (1 - k)
        skew = math.tan(math.radians(-14))
        bw, bh = 210, 104
        c.save()
        c.translate(bx, cy - bh / 2)
        c.transform(cairo.Matrix(1, 0, skew, 1, -skew * bh, 0))
        for j in range(5):
            a = (1 - k) * 0.45 * (1 - j / 5)
            if a > 0.01:
                c.rectangle(-40 - j * 60, 18 + j * 12, 46, 5)
                c.set_source_rgba(1, 0.42, 0, a)
                c.fill()
        c.rectangle(0, 0, bw, bh)
        c.set_source(lin(0, 0, 0, bh, [(0, hexrgb("#ff7a14")), (1, hexrgb("#e85800"))]))
        c.fill()
        c.restore()
        ka = ease_out((t - 0.22) / 0.35)
        if ka > 0:
            c.new_path()
            tw = text_width(block_font, "KTM", 74, 0.0)
            draw_text(c, block_font, "KTM", 74, bx + (bw - tw) / 2 + 6 - 20 * (1 - ka), cy + 27, skew=math.radians(14))
            c.set_source_rgba(0.08, 0.06, 0.05, ka)
            c.fill()
        # BIKEVILLE: letters arrive one by one, narrow to their final width
        x = x0 + bw + 26
        for j, ch in enumerate(word):
            lt = ease_out((t - 0.42 - j * 0.055) / 0.32)
            if lt <= 0:
                x += text_width(fonts[62], ch, size, 0.01) + 0.01 * size
                continue
            wdt = [50, 56, 62, 70, 80][min(4, int((1 - lt) * 3.99 + 0.0))] if lt < 1 else 62
            wdt = 62 if lt > 0.85 else (50 if lt < 0.3 else 56)
            f = fonts[wdt]
            c.new_path()
            draw_text(c, f, ch, size, x, cy + 33 + 26 * (1 - lt))
            c.set_source_rgba(1, 0.97 - 0.5 * (1 - lt), 0.93 - 0.9 * (1 - lt), lt)
            c.fill()
            x += text_width(fonts[62], ch, size, 0.01) + 0.01 * size
        # glint, masked by the logo itself
        final, fc = surface(LW, LH)
        fc.set_source_rgb(0, 0, 0)
        fc.paint()
        fc.set_source_surface(s, 0, 0)
        fc.paint()
        if 1.05 < t < 1.6:
            gx = x0 - 200 + (t - 1.05) / 0.55 * (total_w + 400)
            fc.set_source(lin(gx - 70, 0, gx + 70, 30, [(0, (1, 1, 1, 0)), (0.5, (1, 1, 1, 0.55)), (1, (1, 1, 1, 0))]))
            fc.mask_surface(s, 0, 0)
        cv2.imwrite(os.path.join(tmp, f"{i:04d}.png"), surface_to_bgr(final))
    src = os.path.join(tmp, "%04d.png")
    ffmpeg("-framerate", str(LFPS), "-i", src, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", os.path.join(out, "logo.mp4"))
    ffmpeg("-framerate", str(LFPS), "-i", src, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "34", "-an", os.path.join(out, "logo.webm"))
    last = cv2.imread(os.path.join(tmp, f"{n - 1:04d}.png"))
    cv2.imwrite(os.path.join(out, "logo-poster.webp"), last, [cv2.IMWRITE_WEBP_QUALITY, 85])
    cv2.imwrite(os.path.join(ROOT, "tools", "out", "logo_mid.png"), cv2.imread(os.path.join(tmp, f"{int(n * 0.6):04d}.png")))
    shutil.rmtree(tmp)
    print("logo", os.path.getsize(os.path.join(out, "logo.mp4")) // 1024, "KB")


if __name__ == "__main__":
    what = sys.argv[1:] or ["logo", "reels"]
    if "logo" in what:
        make_logo()
    if "reels" in what:
        make_reels()
