"""每段共用的手脚：读模板、渲染占位符、跑执行器、落盘日志。"""
from __future__ import annotations

import os
import time

from .config import ROOT, Config
from .project import Project
from .providers import ManualRequired, ProviderError, build

PROMPTS = os.path.join(ROOT, "prompts")


def load(name: str) -> str:
    path = os.path.join(PROMPTS, name)
    if not os.path.exists(path):
        return ""
    return open(path, encoding="utf-8").read()


def fill(template: str, **kw) -> str:
    out = template
    for key, val in kw.items():
        out = out.replace("{" + key + "}", str(val))
    return out


def provider_for(cfg: Config, project: Project, stage: str):
    spec = cfg.provider_for(stage)
    return build(spec, cfg.providers, manual_outdir=os.path.join(project.run, stage))


def run_text(cfg: Config, project: Project, stage: str, *, system: str,
             user: str, label: str) -> str:
    """跑一次纯文本生成，把提示词与原始输出都留档。"""
    prov = provider_for(cfg, project, stage)
    project.dump(f"{stage}-prompt.md", f"## SYSTEM\n\n{system}\n\n## USER\n\n{user}")
    # manual 模式：先看看答案是不是已经放好了
    if hasattr(prov, "try_collect"):
        prior = prov.try_collect()
        if prior:
            project.note(stage, "manual 答案已就位", label=label)
            return prior

    started = time.time()
    try:
        out = prov.run_text(system, user, cwd=project.dir)
    except ManualRequired as exc:
        project.note(stage, "等待人工", prompt=exc.prompt_path)
        raise
    elapsed = time.time() - started
    project.dump(f"{stage}-output.md", out)
    project.note(stage, "生成完成", label=label, provider=type(prov).__name__,
                 seconds=round(elapsed, 1), chars=len(out))
    return out


def run_edit(cfg: Config, project: Project, stage: str, *, prompt: str,
             cwd: str, label: str) -> str:
    prov = provider_for(cfg, project, stage)
    project.dump(f"{stage}-prompt.md", prompt)
    started = time.time()
    out = prov.run_edit(prompt, cwd=cwd)
    elapsed = time.time() - started
    project.dump(f"{stage}-output.md", out)
    project.note(stage, "改代码完成", label=label, provider=type(prov).__name__,
                 seconds=round(elapsed, 1))
    return out


__all__ = ["load", "fill", "run_text", "run_edit", "provider_for",
           "ProviderError", "ManualRequired"]
