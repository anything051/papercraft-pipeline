"""L2：brief → 场景 SPEC。

产物 02-spec.md：15 个字段，每个带 value（要什么）和 blank（空着会默认成什么）。
这一段的门是 core.validate.check_spec()：字段齐、value 不空、blank 不空。
"""
from __future__ import annotations

from core import stage, validate
from core.config import Config
from core.project import Project


def run(cfg: Config, project: Project, *, force: bool = False) -> bool:
    if project.produced("l2") and not force:
        pass
    else:
        brief = project.read(project.brief)
        system = "你是纸艺短片的技术美术。把散文压缩成参数，并且标出每个参数空着会怎样。"
        user = stage.fill(stage.load("l2.user.md"), brief=brief)
        text = stage.run_text(cfg, project, "l2", system=system, user=user, label="spec")
        project.write(project.spec, text if text.endswith("\n") else text + "\n")

    problems = validate.check_spec(project.read(project.spec))
    print(validate.summary("L2 场景 SPEC", problems))
    return not problems
