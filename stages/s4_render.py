"""L4：场景代码 → 成片。

这一段没有模型。它调用 vendor 里的 capture.py（WebCodecs 硬编 + 音频混音）
出 MP4，再跑 measure.py 拿一张数值验收表。
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys

from core.config import ROOT, Config
from core.project import Project

SCRIPTS = os.path.join(ROOT, "vendor", "papercraft", "scripts")


def _python() -> str:
    return os.environ.get("PIPELINE_PYTHON") or sys.executable


def _has(py: str, mod: str) -> bool:
    try:
        subprocess.run([py, "-c", f"import {mod}"], capture_output=True, check=True)
        return True
    except Exception:
        return False


def preflight() -> list[str]:
    bad = []
    py = _python()
    if not _has(py, "playwright"):
        bad.append(f"{py} 里没有 playwright：{py} -m pip install playwright")
    if not shutil.which("ffmpeg"):
        bad.append("PATH 里没有 ffmpeg —— capture.py 靠它封装 MP4")
    if not os.path.exists(os.path.join(SCRIPTS, "capture.py")):
        bad.append("vendor/papercraft/scripts/capture.py 丢了")
    return bad


def _duration(project: Project) -> tuple[float, int]:
    text = project.read(project.idea) if os.path.exists(project.idea) else ""
    m = re.search(r"^\s*duration\s*[:：]\s*([\d.]+)", text, re.M)
    fps = re.search(r"^\s*fps\s*[:：]\s*(\d+)", text, re.M)
    return (float(m.group(1)) if m else 15.0, int(fps.group(1)) if fps else 60)


def run(cfg: Config, project: Project, *, force: bool = False, audio: bool = False) -> bool:
    problems = preflight()
    if problems:
        print("  ✗ L4 环境不全：")
        for p in problems:
            print(f"      · {p}")
        return False

    dur, fps = _duration(project)
    out = project.out
    os.makedirs(out, exist_ok=True)
    shot = f"timeline={dur:g},{fps}"
    cmd = [_python(), os.path.join(SCRIPTS, "capture.py"), project.scene,
           shot, "--size", "1080p", "--out", out]
    if audio:
        cmd.append("--audio")

    print(f"  渲染 {dur:g}s @ {fps}fps …")
    proc = subprocess.run(cmd, cwd=project.scene, text=True, capture_output=True)
    tail = (proc.stdout or "").strip().splitlines()[-8:]
    for line in tail:
        print("   ", line.strip())
    project.note("l4", "渲染结束", returncode=proc.returncode,
                 cmd=" ".join(cmd))
    if proc.returncode != 0:
        print("  ✗ 渲染失败")
        print((proc.stderr or "")[-1200:])
        return False

    # 找产物
    mp4s = [f for f in os.listdir(out) if f.endswith(".mp4")]
    if not mp4s:
        print("  ✗ 没找到 MP4")
        return False
    film = max((os.path.join(out, f) for f in mp4s), key=os.path.getsize)
    size_mb = os.path.getsize(film) / 1e6
    print(f"  ✓ {os.path.basename(film)}  {size_mb:.1f} MB")

    # 数值验收：抓一帧量一遍
    still = os.path.join(out, "still.png")
    subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{dur*0.45:.2f}", "-i", film,
                    "-frames:v", "1", still, "-y"], check=False)
    report_lines = [f"# 渲染报告 · {project.slug}", "",
                    f"- 成片：`{os.path.basename(film)}`（{size_mb:.1f} MB，{dur:g}s @ {fps}fps）",
                    f"- 抽帧：`still.png`（t = {dur*0.45:.1f}s）"]
    if os.path.exists(still):
        m = subprocess.run([_python(), os.path.join(SCRIPTS, "measure.py"), still],
                           text=True, capture_output=True)
        table = (m.stdout or "").strip()
        if table:
            report_lines += ["", "## measure.py", "", "```", table, "```"]
            warns = len(re.findall(r"WARN", table))
            report_lines += ["", f"> WARN {warns} 项。数值是趋势，不是判决；归因还得看帧。"]
    project.write(os.path.join(out, "report.md"), "\n".join(report_lines) + "\n")
    print(f"  ✓ 报告 -> 04-out/report.md")
    return True
