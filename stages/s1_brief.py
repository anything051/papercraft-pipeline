"""L1：一句想法 → 导演 brief。

产物 01-brief.md：内核三行 + 五段情绪 + 三处俗套否证 + 转机 + 交付规格 + 冻结契约。
这一段的门是 core.validate.check_brief() 的五条。
"""
from __future__ import annotations

import re

from core import stage, validate
from core.config import Config
from core.project import Project

KIND_HINT = {
    "narrative": "叙事型 —— 一个处境，一次转变。观众跟着一个人走完一段路。",
    "explainer": "说明型 —— 一个概念，一次理解。观众跟着一条线想通一件事。",
}


def read_idea(project: Project) -> dict:
    text = project.read(project.idea)
    meta = {}
    for line in text.splitlines():
        m = re.match(r"^\s*([A-Za-z_]+)\s*[:：]\s*(.+)$", line)
        if m:
            meta[m.group(1).strip()] = m.group(2).strip()
    return meta


def build_prompt(project: Project) -> tuple[str, str]:
    meta = read_idea(project)
    system = stage.load("l1.system.md")
    user = stage.fill(
        stage.load("l1.user.md"),
        idea=meta.get("idea", meta.get("one_line", "")),
        kind_hint=KIND_HINT.get(meta.get("kind", "narrative"), KIND_HINT["narrative"]),
        duration=meta.get("duration", "15"),
        frozen=stage.load("frozen.md"),
    )
    return system, user


def run(cfg: Config, project: Project, *, force: bool = False) -> bool:
    if project.produced("l1") and not force:
        text = project.read(project.brief)
    else:
        system, user = build_prompt(project)
        text = stage.run_text(cfg, project, "l1", system=system, user=user, label="brief")
        text = text.strip() + "\n"
        # 冻结契约由流水线追加，不让模型抄 —— 抄 130 行必被截断
        text += "\n\n---\n\n" + stage.load("frozen.md")
        project.write(project.brief, text)

    problems = validate.check_brief(project.read(project.brief))
    print(validate.summary("L1 导演 brief", problems))
    return not problems
