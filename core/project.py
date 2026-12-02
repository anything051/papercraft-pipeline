"""项目目录：一次生成 = 一个文件夹，四段产物按序号排好。

projects/<slug>/
    00-idea.md      人给的输入
    01-brief.md       L1 产物
    02-spec.md      L2 产物
    03-scene/         L3 产物（可运行的三维场景）
    04-out/           L4 产物（film.mp4 + report.md）
    .run/             每段的提示词、原始输出、耗时（可删）
    run.log           追加式日志
"""
from __future__ import annotations

import json
import os
import re
import time
from dataclasses import dataclass, field

STAGES = ("l1", "l2", "l3", "l4")


def slugify(text: str) -> str:
    text = text.strip().lower()
    text = re.sub(r"[^\w\u4e00-\u9fff-]+", "-", text)
    text = re.sub(r"-+", "-", text).strip("-")
    return text[:48] or "untitled"


@dataclass
class Project:
    root: str
    slug: str
    meta: dict = field(default_factory=dict)

    # ---- 路径 ----
    @property
    def dir(self) -> str:
        return os.path.join(self.root, self.slug)

    @property
    def idea(self) -> str:
        return os.path.join(self.dir, "00-idea.md")

    @property
    def brief(self) -> str:
        return os.path.join(self.dir, "01-brief.md")

    @property
    def spec(self) -> str:
        return os.path.join(self.dir, "02-spec.md")

    @property
    def scene(self) -> str:
        return os.path.join(self.dir, "03-scene")

    @property
    def out(self) -> str:
        return os.path.join(self.dir, "04-out")

    @property
    def run(self) -> str:
        return os.path.join(self.dir, ".run")

    @property
    def log(self) -> str:
        return os.path.join(self.dir, "run.log")

    # ---- 生命周期 ----
    def ensure(self) -> "Project":
        for p in (self.dir, self.scene, self.out, self.run):
            os.makedirs(p, exist_ok=True)
        return self

    def write(self, path: str, text: str) -> None:
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)

    def read(self, path: str) -> str:
        with open(path, encoding="utf-8") as fh:
            return fh.read()

    def exists(self, path: str) -> bool:
        return os.path.exists(path) and os.path.getsize(path) > 0

    # ---- 日志 ----
    def note(self, stage: str, message: str, **extra) -> None:
        line = {
            "at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "stage": stage,
            "msg": message,
            **extra,
        }
        with open(self.log, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(line, ensure_ascii=False) + "\n")

    def dump(self, name: str, text: str) -> str:
        path = os.path.join(self.run, name)
        self.write(path, text)
        return path

    # ---- 产物存在性 ----
    def produced(self, stage: str) -> bool:
        if stage == "l1":
            return self.exists(self.brief)
        if stage == "l2":
            return self.exists(self.spec)
        if stage == "l3":
            return os.path.exists(os.path.join(self.scene, "scene.js"))
        if stage == "l4":
            return any(
                f.endswith(".mp4") for f in os.listdir(self.out)
            ) if os.path.isdir(self.out) else False
        return False


def discover(root: str) -> list[Project]:
    if not os.path.isdir(root):
        return []
    out = []
    for name in sorted(os.listdir(root)):
        d = os.path.join(root, name)
        if os.path.isdir(d) and os.path.exists(os.path.join(d, "00-idea.md")):
            out.append(Project(root, name))
    return out
