"""Screenshots of the running site for checking by eye.

    python3 tools/shoot.py --size 1440x900 --at home:0 --at bikes:0.5 [--touch] [--url http://127.0.0.1:3000]
--at section:progress  progress through a pinned section's scroll (0..1); plain section: 0 = its top
--do "js"              run JS before the shot (after scrolling), e.g. hover or click
"""
import argparse
import os
import time

from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--size", default="1440x900")
ap.add_argument("--at", action="append", default=[])
ap.add_argument("--do", action="append", default=[])
ap.add_argument("--touch", action="store_true")
ap.add_argument("--url", default="http://127.0.0.1:3000/")
ap.add_argument("--out", default="tools/out/shots")
ap.add_argument("--wait", type=int, default=1200)
ap.add_argument("--prefix", default="")
ap.add_argument("--full", action="store_true")
ap.add_argument("--hover", action="append", default=[])
ap.add_argument("--click", action="append", default=[])
ap.add_argument("--probe", default="")
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
w, h = (int(v) for v in a.size.split("x"))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH") or None, args=["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] + (["--use-angle=swiftshader"] if os.environ.get("SOFTWARE_GL") else []) + ["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": w, "height": h}, has_touch=a.touch, is_mobile=a.touch, device_scale_factor=1)
    pg = ctx.new_page()
    errors = []
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(a.url, wait_until="load")
    pg.wait_for_timeout(3600)
    for i, at in enumerate(a.at):
        sec, _, prog = at.partition(":")
        prog = float(prog or 0)
        y = pg.evaluate(f"""(() => {{
            const s = document.getElementById('{sec}');
            if (!s) return 0;
            const top = s.getBoundingClientRect().top + window.scrollY;
            const range = Math.max(0, s.offsetHeight - window.innerHeight);
            return top + range * {prog};
        }})()""")
        pg.evaluate(f"window.__jump ? window.__jump({y}) : window.scrollTo(0, {y})")
        pg.wait_for_timeout(a.wait)
        js = a.do[i] if i < len(a.do) else ""
        if js:
            pg.evaluate(js)
            pg.wait_for_timeout(a.wait)
        hv = a.hover[i] if i < len(a.hover) else ""
        if hv:
            pg.hover(hv, force=True)
            pg.wait_for_timeout(a.wait)
        ck = a.click[i] if i < len(a.click) else ""
        if ck:
            for sel in ck.split(";;"):
                if sel.startswith("wait:"):
                    pg.wait_for_timeout(int(sel[5:]))
                elif sel.startswith("key:"):
                    pg.keyboard.press(sel[4:])
                else:
                    pg.click(sel, force=True)
                    pg.wait_for_timeout(600)
            pg.wait_for_timeout(a.wait)
        if a.probe:
            print("probe:", pg.evaluate(a.probe))
        name = f"{a.prefix}{w}x{h}-{i:02d}-{sec}-{prog}.png"
        pg.screenshot(path=os.path.join(a.out, name), full_page=a.full)
        print("shot", name)
    if errors:
        print("console errors:")
        for e in errors[:20]:
            print("  ", e[:300])
    b.close()
