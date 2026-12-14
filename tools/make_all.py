"""Rebuild every stand-in asset from scratch (about 10 minutes on a laptop).

    pip install cairocffi brotli fonttools opencv-python pillow numpy scipy playwright
    python3 tools/make_all.py

Needs ffmpeg on the PATH, and Chrome (or `python -m playwright install chromium`) for the
hero film, which is a small three.js scene rendered frame by frame.
"""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tools", "out")


def run(*cmd):
    print(">", " ".join(cmd), flush=True)
    subprocess.run(cmd, cwd=ROOT, check=True)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    py = sys.executable
    run(py, "tools/fonts.py")                     # canvas fonts + glyph outlines for 3D lettering
    run(py, "tools/bikes.py")                     # five bike cut-outs, maps, masks, measured points
    run(py, "tools/scenes.py")                    # six rider photos, two trade photos
    run(py, "tools/media.py", "logo", "reels")    # logo film, four reels with sound
    run(py, "tools/film/render_film.py", "hero", "300", "--out", os.path.join(OUT, "hero_raw"))
    run(py, "tools/film/engineering.py", os.path.join(OUT, "eng_raw"))
    run(py, "scripts/make_film_sets.py", os.path.join(OUT, "hero_raw"), "hero", "--tall")
    run(py, "scripts/make_film_sets.py", os.path.join(OUT, "eng_raw"), "engineering", "--phone-width", "1280")
    print("done")
