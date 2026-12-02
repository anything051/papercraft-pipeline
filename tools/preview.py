#!/usr/bin/env python3
"""抽几帧看看。

    python preview.py <project> 0 2 4 6.5 [--size 1280x720]

两种时间轴都认：
  window.__film = { ready, seek(t) }              —— 自己写的渲染器
  window.__papercraft = { ready, restart, step }  —— papercraft harness
"""
import argparse, functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright


def serve(root):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]


ap = argparse.ArgumentParser()
ap.add_argument('project')
ap.add_argument('times', nargs='+', type=float)
ap.add_argument('--size', default='1280x720')
ap.add_argument('--tag', default='p')
ap.add_argument('--page', default='index.html')
ap.add_argument('--fps', type=int, default=60)
a = ap.parse_args()

W, H = (int(x) for x in a.size.lower().split('x'))
proj = os.path.abspath(a.project)
outdir = os.path.join(proj, '_preview')
os.makedirs(outdir, exist_ok=True)
port = serve(proj)

READY = 'window.__film && window.__film.ready'
READY2 = 'window.__papercraft && window.__papercraft.ready'

with sync_playwright() as p:
    try:
        b = p.chromium.launch(channel='chrome', headless=True,
                              args=['--enable-gpu', '--ignore-gpu-blocklist'])
    except Exception:
        b = p.chromium.launch(headless=True)
    pg = b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
    pg.goto(f'http://127.0.0.1:{port}/{a.page}?capture=1', wait_until='load')

    mode = None
    try:
        pg.wait_for_function(f'({READY}) || ({READY2})', timeout=120000)
        mode = 'film' if pg.evaluate(f'!!({READY})') else 'harness'
    except Exception:
        print('NOT READY')
        for e in errs[:8]:
            print('  ' + e[:400])
        b.close()
        sys.exit(1)

    print(f'  mode = {mode}')
    for t in a.times:
        if mode == 'film':
            pg.evaluate(f'window.__film.seek({t})')
        else:
            pg.evaluate(f'window.__papercraft.restart(); window.__papercraft.step({t}, {a.fps});')
        f = os.path.join(outdir, f'{a.tag}_{t:05.2f}.png')
        pg.screenshot(path=f)
        print('  ' + f)
    if errs:
        print('  --- page errors ---')
        for e in errs[:8]:
            print('  ' + e[:300])
    b.close()
