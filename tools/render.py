#!/usr/bin/env python3
"""Universal deterministic film renderer for the style samples.

Each project exposes, on window:

    __film = { ready: bool, seek(t) }     t in seconds

The page must render the frame at t synchronously inside seek().

    python render.py <project_dir> [--out out.mp4] [--duration 8] [--fps 60]
                     [--size 1920x1080] [--audio path.wav] [--crf 18]

Serves the folder over http, drives headless Chrome (real GPU), steps the fixed
clock, grabs the canvas, and muxes JPEG frames with ffmpeg.
"""
import argparse, functools, http.server, json, os, shutil, subprocess, sys, threading, time

def serve(root):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('project')
    ap.add_argument('--out', default=None)
    ap.add_argument('--duration', type=float, default=8.0)
    ap.add_argument('--fps', type=int, default=60)
    ap.add_argument('--size', default='1920x1080')
    ap.add_argument('--page', default='index.html')
    ap.add_argument('--audio', default=None)
    ap.add_argument('--crf', default='18')
    ap.add_argument('--keep', action='store_true')
    a = ap.parse_args()

    W, H = (int(x) for x in a.size.lower().split('x'))
    proj = os.path.abspath(a.project)
    out = os.path.abspath(a.out or os.path.join(proj, 'out.mp4'))
    fdir = os.path.join(proj, '_frames')
    shutil.rmtree(fdir, ignore_errors=True); os.makedirs(fdir, exist_ok=True)

    from playwright.sync_api import sync_playwright
    port = serve(proj)
    n = int(round(a.duration * a.fps))
    t0 = time.time()

    with sync_playwright() as p:
        args = ['--enable-gpu', '--ignore-gpu-blocklist', '--force-device-scale-factor=1']
        try:
            b = p.chromium.launch(channel='chrome', headless=True, args=args)
        except Exception:
            b = p.chromium.launch(headless=True, args=args)
        pg = b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
        pg.goto(f'http://127.0.0.1:{port}/{a.page}?capture=1', wait_until='load')

        try:
            pg.wait_for_function('window.__film && window.__film.ready', timeout=120000)
        except Exception:
            print('FAIL: page never became ready', file=sys.stderr)
            for e in errs[:8]: print('  ' + e[:300], file=sys.stderr)
            b.close(); sys.exit(1)

        build = time.time() - t0
        print(f'build {build*1000:.0f} ms -> {n} frames @ {a.fps}fps {W}x{H}')

        tstart = time.time()
        for i in range(n):
            t = i / a.fps
            pg.evaluate(f'window.__film.seek({t:.6f})')
            pg.screenshot(path=os.path.join(fdir, f'{i:05d}.jpg'), type='jpeg', quality=92)
            if i and i % 120 == 0:
                el = time.time() - tstart
                print(f'  {i}/{n}  {i/el:.1f} fps  eta {(n-i)/(i/el):.0f}s', flush=True)
        grab = time.time() - tstart
        print(f'frames {n} in {grab:.1f}s ({n/grab:.1f} fps)')

        if errs:
            print('page errors:'); [print('  ' + e[:300]) for e in errs[:6]]
        b.close()

    # encode
    cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error',
           '-framerate', str(a.fps), '-i', os.path.join(fdir, '%05d.jpg')]
    if a.audio and os.path.exists(a.audio):
        cmd += ['-i', a.audio]
    cmd += ['-c:v', 'libx264', '-preset', 'slow', '-crf', a.crf, '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart']
    cmd += ['-c:a', 'aac', '-b:a', '192k', '-shortest'] if (a.audio and os.path.exists(a.audio)) else []
    cmd += [out]
    r = subprocess.run(cmd, capture_output=True)
    if r.returncode != 0:
        print('ffmpeg failed:', r.stderr.decode()[:600], file=sys.stderr); sys.exit(1)

    if not a.keep:
        shutil.rmtree(fdir, ignore_errors=True)
    sz = os.path.getsize(out) / 1e6
    print(f'-> {out}  [{W}x{H} {a.fps}fps {n} frames, {sz:.2f} MB, {time.time()-t0:.0f}s total]')

if __name__ == '__main__':
    main()
