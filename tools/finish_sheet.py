"""All twenty combinations (five bikes, four finishes), shot from the running site's own
shader, as one sheet.  python3 tools/finish_sheet.py [--url http://127.0.0.1:3000/]"""
import os
import sys

import cv2
import numpy as np
from playwright.sync_api import sync_playwright

URL = sys.argv[sys.argv.index("--url") + 1] if "--url" in sys.argv else "http://127.0.0.1:3000/"
BIKES = ["1290-super-adventure-s", "1390-super-duke-r", "350-exc-f", "390-enduro-r", "rc-390"]
FINISHES = ["Factory orange", "Stealth black", "Podium white", "Factory blue"]
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools", "out")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH") or None, args=["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] + (["--use-angle=swiftshader"] if os.environ.get("SOFTWARE_GL") else []))
    pg = b.new_page(viewport={"width": 1280, "height": 800})
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(3800)
    pg.evaluate("""(() => { const s = document.getElementById('bikes'); window.__jump(s.offsetTop + innerHeight * 0.35); })()""")
    pg.wait_for_selector(".bikes-names.is-parked", timeout=30000)
    cells = []
    for bid in BIKES:
        pg.click(f"[data-bike='{bid}'] .bike-hit", force=True)
        pg.wait_for_selector(".cfg[data-open='true']")
        pg.wait_for_timeout(2600)
        panel = pg.eval_on_selector(".cfg", "e => e.getBoundingClientRect().left")
        row = []
        for f in FINISHES:
            pg.click(f".cfg [aria-label='{f}']")
            pg.wait_for_timeout(1500)
            png = pg.screenshot(clip={"x": 0, "y": 90, "width": panel, "height": 620})
            img = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR)
            img = cv2.resize(img, (int(img.shape[1] * 300 / img.shape[0]), 300), interpolation=cv2.INTER_AREA)
            cv2.putText(img, f"{bid}  /  {f}", (12, 288), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
            row.append(img)
        cells.append(np.concatenate(row, 1))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(1800)
    sheet = np.concatenate(cells, 0)
    cv2.imwrite(os.path.join(OUT, "finish-sheet.jpg"), sheet, [cv2.IMWRITE_JPEG_QUALITY, 86])
    print("sheet", sheet.shape)
    b.close()
