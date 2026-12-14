"""Render a film page frame by frame in headless Chrome and save JPEG frames.

    python3 tools/film/render_film.py hero 300 --out tools/out/hero_raw [--only 0,150,299]
"""
import argparse
import base64
import functools
import http.server
import os
import socketserver
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("frames", type=int)
    ap.add_argument("--out", required=True)
    ap.add_argument("--only")
    ap.add_argument("--w", type=int, default=1920)
    ap.add_argument("--h", type=int, default=1080)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    httpd = serve()
    port = httpd.server_address[1]
    idx = [int(v) for v in args.only.split(",")] if args.only else list(range(args.frames))
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH") or None, args=["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] + (["--use-angle=swiftshader"] if os.environ.get("SOFTWARE_GL") else []))
        pg = b.new_page(viewport={"width": args.w, "height": args.h})
        pg.on("console", lambda m: print("console:", m.text) if m.type in ("error", "warning") else None)
        pg.on("pageerror", lambda e: print("pageerror:", e))
        pg.goto(f"http://127.0.0.1:{port}/tools/film/{args.name}.html?w={args.w}&h={args.h}")
        pg.wait_for_function("window.ready === true", timeout=120000)
        t0 = time.time()
        for n, i in enumerate(idx):
            t = i / max(1, args.frames - 1)
            url = pg.evaluate(f"window.renderFrame({t})")
            data = base64.b64decode(url.split(",", 1)[1])
            with open(os.path.join(args.out, f"{i:04d}.jpg"), "wb") as fh:
                fh.write(data)
            if n % 25 == 0:
                print(f"frame {i} ({n + 1}/{len(idx)}) {time.time() - t0:.1f}s", flush=True)
        b.close()
    httpd.shutdown()
    print(f"done {len(idx)} frames in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    sys.exit(main())
