"""Make the 'map' picture for a cut-out bike photo, and optionally a paint mask.

    python3 scripts/make_bike_maps.py public/media/bikes/my-bike.png --id my-bike
    python3 scripts/make_bike_maps.py photo.png --id rc-390 --panel "#1e56c4" --trim "#f1efea"

Writes next to the photo:
    <id>.webp        the photo, transparent background, edges bled for clean filtering
    <id>-map.webp    surface direction in red + green, depth in blue
    <id>-mask.webp   (only with --panel) red = body panels, green = their shading, blue = trim
    <id>-sheet.png   photo, map and measured points side by side, to check before use
and prints the measured tyre contacts and headlight as shares of width and height.
Correct the points by hand with --rear x,y --front x,y --headlight x,y (pixels) if needed.
"""
import argparse
import json
import os

import cv2
import numpy as np
from PIL import Image


def _lum(rgb):
    return (0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]).astype(np.float32) / 255.0


def make_map(rgba, k=None):
    """Normal (RG) and depth (B) from a cut-out photo.

    depth = silhouette dome (smooth inside, falling off at the edge)
          + a dome per colour region (so tank, fairing and tyres bulge on their own)
          + a little luminance detail (bolts, tread, panel lines)
    """
    h, w = rgba.shape[:2]
    a = rgba[..., 3].astype(np.float32) / 255.0
    inside = (a > 0.5).astype(np.uint8)
    rgb = rgba[..., :3]

    d = cv2.distanceTransform(inside, cv2.DIST_L2, 5)
    dome = 1.0 - np.exp(-d / (0.045 * w))
    dome = cv2.GaussianBlur(dome, (0, 0), max(1.0, w * 0.006))

    # colour regions
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    ys, xs = np.nonzero(inside)
    samp = np.random.default_rng(1).choice(len(ys), size=min(40000, len(ys)), replace=False)
    data = lab[ys[samp], xs[samp]]
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5)
    _, _, centers = cv2.kmeans(data, 8, None, crit, 2, cv2.KMEANS_PP_CENTERS)
    dist = ((lab[:, :, None, :] - centers[None, None]) ** 2).sum(-1)
    labels = dist.argmin(-1).astype(np.int32)
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    edges = cv2.dilate(cv2.Canny(gray, 50, 140), np.ones((2, 2), np.uint8)) > 0
    parts = np.zeros((h, w), np.float32)
    min_area = 0.0003 * w * h
    for kk in range(len(centers)):
        m = ((labels == kk) & ~edges & (inside > 0)).astype(np.uint8)
        n, comp, stats, _ = cv2.connectedComponentsWithStats(m, 8)
        for i in range(1, n):
            area = stats[i, cv2.CC_STAT_AREA]
            if area < min_area:
                continue
            x, y, bw, bh = stats[i, :4]
            sub = (comp[y:y + bh, x:x + bw] == i).astype(np.uint8)
            dt = cv2.distanceTransform(np.pad(sub, 1), cv2.DIST_L2, 3)[1:-1, 1:-1]
            if dt.max() <= 0:
                continue
            amp = min(1.0, np.sqrt(area) / (0.16 * w))
            bump = np.sqrt(dt / dt.max()) * amp
            view = parts[y:y + bh, x:x + bw]
            np.maximum(view, bump, out=view)
    parts = cv2.GaussianBlur(parts, (0, 0), 1.6)

    L = _lum(rgb)
    detail = np.clip((L - cv2.GaussianBlur(L, (0, 0), max(2.0, w * 0.006))) * 2.0, -1, 1)

    H = (0.58 * dome + 0.34 * parts + 0.08 * detail) * inside
    H = cv2.GaussianBlur(H, (0, 0), 0.8)
    H = np.clip(H / max(1e-3, np.percentile(H[inside > 0], 99.5)), 0, 1)

    k = k or 0.085 * w
    gx = cv2.Sobel(H, cv2.CV_32F, 1, 0, ksize=3) / 8.0
    gy = cv2.Sobel(H, cv2.CV_32F, 0, 1, ksize=3) / 8.0
    nx, ny, nz = -gx * k, gy * k, np.ones_like(H)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny = nx / ln, ny / ln
    out = np.zeros((h, w, 3), np.uint8)
    out[..., 0] = np.clip((nx * 0.5 + 0.5) * 255, 0, 255)
    out[..., 1] = np.clip((ny * 0.5 + 0.5) * 255, 0, 255)
    out[..., 2] = np.clip(H * 255, 0, 255)
    out[inside == 0] = (128, 128, 0)
    return out


def _shading(L, sel):
    if sel.sum() < 10:
        return np.zeros_like(L)
    top = np.percentile(L[sel], 97)
    return np.clip(L / max(top, 1e-3), 0, 1) * sel


def paint_mask_from_render(rgba, mask_render):
    """mask_render: red = panels, blue = trim (as drawn); green becomes the shading."""
    L = _lum(rgba[..., :3])
    a = rgba[..., 3].astype(np.float32) / 255.0
    panel = mask_render[..., 0].astype(np.float32) / 255.0 * a
    trim = mask_render[..., 2].astype(np.float32) / 255.0 * a
    g = _shading(L, panel > 0.5) + _shading(L, trim > 0.5)
    out = np.zeros(rgba.shape[:2] + (3,), np.uint8)
    out[..., 0] = np.clip(panel * 255, 0, 255)
    out[..., 1] = np.clip(g * 255, 0, 255)
    out[..., 2] = np.clip(trim * 255, 0, 255)
    return out


def mask_by_colours(rgba, panel_hex, trim_hex=None, tol=26.0):
    """For a real photo: panels and trim found by their colour, with a soft edge."""
    def lab_of(hexs):
        c = np.array([[[int(hexs[1:3], 16), int(hexs[3:5], 16), int(hexs[5:7], 16)]]], np.uint8)
        return cv2.cvtColor(c, cv2.COLOR_RGB2LAB).astype(np.float32)[0, 0]
    lab = cv2.cvtColor(rgba[..., :3], cv2.COLOR_RGB2LAB).astype(np.float32)
    def soft(hexs):
        dist = np.sqrt(((lab[..., 1:] - lab_of(hexs)[1:]) ** 2).sum(-1) + 0.25 * (lab[..., 0] - lab_of(hexs)[0]) ** 2)
        return np.clip(1.5 - dist / tol, 0, 1)
    m = np.zeros(rgba.shape[:2] + (3,), np.uint8)
    m[..., 0] = (soft(panel_hex) * 255).astype(np.uint8)
    if trim_hex:
        m[..., 2] = (soft(trim_hex) * 255).astype(np.uint8)
    m[..., :] = cv2.medianBlur(m, 3)
    return paint_mask_from_render(rgba, m)


def measure_points(rgba):
    """Tyre contacts: lowest opaque pixels in the rear and front 40%. Headlight: the
    brightest small spot in the front third, above the front tyre."""
    a = rgba[..., 3] > 128
    h, w = a.shape
    def contact(x0, x1):
        cols = a[:, x0:x1]
        rows = np.nonzero(cols.any(1))[0]
        y = rows.max()
        xs = np.nonzero(cols[max(0, y - 2):y + 1].any(0))[0] + x0
        return float(np.median(xs)), float(y + 1)
    rear = contact(0, int(w * 0.4))
    front = contact(int(w * 0.6), w)
    hsv = cv2.cvtColor(rgba[..., :3], cv2.COLOR_RGB2HSV).astype(np.float32)
    score = hsv[..., 2] * (1 - hsv[..., 1] / 255.0) * a
    score[:, : int(w * 0.66)] = 0
    score[int(h * 0.62):] = 0
    score = cv2.GaussianBlur(score, (0, 0), 3)
    y, x = np.unravel_index(np.argmax(score), score.shape)
    return {"rear": rear, "front": front, "headlight": (float(x), float(y))}


def sheet(rgba, nmap, pts, path):
    h, w = rgba.shape[:2]
    bg = np.full((h, w * 2 + 20, 3), 40, np.uint8)
    a = rgba[..., 3:4].astype(np.float32) / 255
    bg[:, :w] = (rgba[..., :3] * a + 40 * (1 - a)).astype(np.uint8)
    bg[:, w + 20:] = nmap
    for name, (x, y) in pts.items():
        col = {"rear": (0, 255, 120), "front": (0, 200, 255), "headlight": (255, 220, 0)}[name]
        for ox in (0, w + 20):
            cv2.circle(bg, (int(x) + ox, int(y)), 7, col, 2, cv2.LINE_AA)
    Image.fromarray(bg).save(path)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("photo")
    ap.add_argument("--id", required=True)
    ap.add_argument("--panel")
    ap.add_argument("--trim")
    for n in ("rear", "front", "headlight"):
        ap.add_argument(f"--{n}")
    args = ap.parse_args()
    img = np.array(Image.open(args.photo).convert("RGBA"))
    if img.shape[1] > 1100:
        s = 1000 / img.shape[1]
        img = cv2.resize(img, (1000, int(img.shape[0] * s)), interpolation=cv2.INTER_AREA)
    out_dir = os.path.dirname(os.path.abspath(args.photo))
    nmap = make_map(img)
    Image.fromarray(nmap).save(os.path.join(out_dir, f"{args.id}-map.webp"), "WEBP", quality=90, method=6)
    if args.panel:
        Image.fromarray(mask_by_colours(img, args.panel, args.trim)).save(os.path.join(out_dir, f"{args.id}-mask.webp"), "WEBP", quality=90, method=6)
    Image.fromarray(img, "RGBA").save(os.path.join(out_dir, f"{args.id}.webp"), "WEBP", quality=88, alpha_quality=92, method=6, exact=True)
    pts = measure_points(img)
    for n in ("rear", "front", "headlight"):
        v = getattr(args, n)
        if v:
            x, y = (float(t) for t in v.split(","))
            pts[n] = (x, y)
    sheet(img, nmap, pts, os.path.join(out_dir, f"{args.id}-sheet.png"))
    h, w = img.shape[:2]
    res = {n: [round(x / w, 4), round(y / h, 4)] for n, (x, y) in pts.items()}
    res["size"] = [w, h]
    print(json.dumps({args.id: res}, indent=2))
    print("Copy these into data/bike-points.json and check", f"{args.id}-sheet.png")


if __name__ == "__main__":
    main()
