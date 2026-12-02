"""L3：SPEC → scene.js。

这一段是唯一需要模型真正写文件的地方，所以它必须走 CLI（claude / codex / gemini）
或者 manual（人自己拿别的 agent 改）。

顺序固定：先脚手架 → 再让 agent 只改 scene.js → 最后过门。
"""
from __future__ import annotations

import os
import shutil

from core import stage, validate
from core.config import ROOT, Config
from core.project import Project

VENDOR = os.path.join(ROOT, "vendor")
TEMPLATES = os.path.join(ROOT, "templates")


def scaffold(project: Project, *, fresh: bool = False) -> None:
    """把一个能跑的最小工地摆好。已存在的 scene.js 不动（除非 fresh）。"""
    d = project.scene
    os.makedirs(d, exist_ok=True)

    # 引擎与纸艺库
    shutil.copytree(os.path.join(VENDOR, "papercraft", "lib"), os.path.join(d, "lib"),
                    dirs_exist_ok=True)
    for f in ("three.module.js", "three.core.js"):
        shutil.copy2(os.path.join(VENDOR, "three", f), os.path.join(d, f))
    shutil.copy2(os.path.join(VENDOR, "papercraft", "templates", "popup-3d", "harness.js"),
                 os.path.join(d, "harness.js"))

    # 方法论：让 agent 就地能查
    shutil.copytree(os.path.join(VENDOR, "papercraft", "references"),
                    os.path.join(d, "references"), dirs_exist_ok=True)

    # 入口与起点
    shutil.copy2(os.path.join(TEMPLATES, "scene", "index.html"), os.path.join(d, "index.html"))
    scene_js = os.path.join(d, "scene.js")
    if fresh or not os.path.exists(scene_js):
        shutil.copy2(os.path.join(TEMPLATES, "scene", "scene.js"), scene_js)

    # 让人能立刻看帧
    shutil.copy2(os.path.join(ROOT, "tools", "preview.py"), os.path.join(d, "preview.py"))


def build_prompt(project: Project) -> str:
    spec = project.read(project.spec)
    body = stage.load("l3.user.md")
    return (body + "\n\n" + spec).strip()


def run(cfg: Config, project: Project, *, force: bool = False, fresh: bool = False) -> bool:
    # force 只重跑这一段；fresh 才把 scene.js 冲回模板（会丢上一轮的代码）
    scaffold(project, fresh=fresh)
    if force or not project.produced("l3"):
        prompt = build_prompt(project)
        stage.run_edit(cfg, project, "l3", prompt=prompt, cwd=project.scene, label="scene")

    problems = validate.check_scene(project.scene)
    print(validate.summary("L3 场景代码", problems))
    return not problems
