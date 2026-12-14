"""Turn a folder of film frames into the sets the site loads.

    python3 scripts/make_film_sets.py <frames_dir> <name> [--phone-width 960] [--tall] [--quality 64]

Reads every image in <frames_dir> in name order (300 frames at 1920x1080 expected) and writes
    public/media/<name>/desktop/0001.webp ...   every frame, 1920x1080 (laptops; tablets take every second)
    public/media/<name>/phone/0001.webp ...     every second frame, smaller (phones)
    public/media/<name>/tall/0001.webp ...      with --tall: every second frame, a 9:16 crop of the middle
    public/media/<name>/poster-*.webp           the first frame of each set, for the HTML
"""
import argparse
import glob
import os
import shutil

import cv2
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def save(img_bgr, path, q):
    Image.fromarray(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)).save(path, "WEBP", quality=q, method=4)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("frames")
    ap.add_argument("name")
    ap.add_argument("--phone-width", type=int, default=960)
    ap.add_argument("--tall", action="store_true")
    ap.add_argument("--quality", type=int, default=64)
    a = ap.parse_args()
    files = sorted(f for f in glob.glob(os.path.join(a.frames, "*")) if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp")))
    if not files:
        raise SystemExit(f"No .jpg/.png/.webp frames found in '{a.frames}'. Nothing was changed.")
    out = os.path.join(ROOT, "public", "media", a.name)
    if os.path.isdir(out):
        shutil.rmtree(out)
    sets = ["desktop", "phone"] + (["tall"] if a.tall else [])
    for s in sets:
        os.makedirs(os.path.join(out, s))
    total = {s: 0 for s in sets}
    for i, f in enumerate(files):
        img = cv2.imread(f)
        h, w = img.shape[:2]
        if (w, h) != (1920, 1080):
            img = cv2.resize(img, (1920, 1080), interpolation=cv2.INTER_AREA)
        p = os.path.join(out, "desktop", f"{i + 1:04d}.webp")
        save(img, p, a.quality)
        total["desktop"] += os.path.getsize(p)
        if i % 2 == 0:
            n = i // 2 + 1
            pw = a.phone_width
            small = cv2.resize(img, (pw, pw * 9 // 16), interpolation=cv2.INTER_AREA)
            p = os.path.join(out, "phone", f"{n:04d}.webp")
            save(small, p, a.quality - 4)
            total["phone"] += os.path.getsize(p)
            if a.tall:
                cw = 1080 * 9 // 16
                x0 = (1920 - cw) // 2
                tall = cv2.resize(img[:, x0:x0 + cw], (540, 960), interpolation=cv2.INTER_AREA)
                p = os.path.join(out, "tall", f"{n:04d}.webp")
                save(tall, p, a.quality - 4)
                total["tall"] += os.path.getsize(p)
    for s in sets:
        shutil.copy(os.path.join(out, s, "0001.webp"), os.path.join(out, f"poster-{s}.webp"))
    for s in sets:
        n = len(os.listdir(os.path.join(out, s)))
        print(f"{a.name}/{s}: {n} frames, {total[s] / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
