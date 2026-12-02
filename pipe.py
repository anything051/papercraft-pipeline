#!/usr/bin/env python3
"""papercraft-pipeline —— 一句话 → 纸艺短片。

    pipe new  <slug> --idea "一个旅人走进山谷，走到无路可走" --kind narrative --duration 15
    pipe run  <slug>              # 从第一段没过的开始跑
    pipe run  <slug> --from l2    # 从某段开始重跑
    pipe run  <slug> --force      # 全跑，覆盖已有产物
    pipe status                   # 所有项目跑到哪了
    pipe lint <slug>              # 只跑验收门，不生成
    pipe render <slug> --audio    # 只渲染

配置在 pipeline.toml：每段用哪个执行器（本地 CLI / API / 人工）。
"""
from __future__ import annotations

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from core import config as config_mod
from core.project import STAGES, Project, discover, slugify
from core.providers import ManualRequired, ProviderError
from stages import s1_brief, s2_spec, s3_scene, s4_render

C = {"dim": "\033[2m", "b": "\033[1m", "g": "\033[32m", "y": "\033[33m",
     "r": "\033[31m", "c": "\033[36m", "0": "\033[0m"}


def paint(text: str, *keys: str) -> str:
    if not sys.stdout.isatty():
        return text
    return "".join(C[k] for k in keys) + text + C["0"]


def resolve(cfg, name: str) -> Project:
    for p in discover(cfg.projects_dir):
        if p.slug == name:
            return p
    path = os.path.join(cfg.projects_dir, name)
    if os.path.isdir(path):
        return Project(cfg.projects_dir, name)
    raise SystemExit(f"没有这个项目：{name}\n  pipe status 看看有哪些")


def cmd_new(args):
    cfg = config_mod.load()
    slug = slugify(args.slug)
    p = Project(cfg.projects_dir, slug).ensure()
    if os.path.exists(p.idea) and not args.force:
        raise SystemExit(f"{slug} 已存在（加 --force 覆盖 00-idea.md）")
    idea = args.idea or input("一句话想法：").strip()
    lines = [
        f"slug: {slug}",
        f"title: {args.title or idea[:24]}",
        f"kind: {args.kind}",
        f"duration: {args.duration}",
        f"fps: {args.fps}",
        f"aspect: {args.aspect}",
        f"idea: {idea}",
        "",
    ]
    p.write(p.idea, "\n".join(lines))
    p.note("new", "项目建立", slug=slug, kind=args.kind, duration=args.duration)
    print(paint(f"✓ {slug}", "g"))
    print(f"  {p.dir}")
    print(f"  下一步：{paint('pipe run ' + slug, 'c')}")


def cmd_run(args):
    cfg = config_mod.load()
    p = resolve(cfg, args.slug)
    p.ensure()
    start = STAGES.index(args.start) if args.start else 0
    end = STAGES.index(args.end) if args.end else len(STAGES) - 1
    if args.from_stage:
        start = STAGES.index(args.from_stage)
    if args.to:
        end = STAGES.index(args.to)

    print(paint(f"\n▶ {p.slug}", "b"))
    for idx in range(start, end + 1):
        name = STAGES[idx]
        force = args.force or (idx == start and args.from_stage is not None)
        desc = cfg.stage_desc(name) or name
        prov = cfg.provider_for(name)
        print(paint(f"\n[{name}] {desc}", "c"))
        print(paint(f"      执行器 {prov}", "dim"))
        try:
            if name == "l1":
                ok = s1_brief.run(cfg, p, force=force)
            elif name == "l2":
                ok = s2_spec.run(cfg, p, force=force)
            elif name == "l3":
                ok = s3_scene.run(cfg, p, force=force, fresh=args.fresh)
            elif name == "l4":
                ok = s4_render.run(cfg, p, force=force, audio=args.audio)
            else:
                ok = False
        except ManualRequired as exc:
            print(paint("\n⏸ 这一段设成了人工：", "y"))
            print(f"  提示词已写到 {exc.prompt_path}")
            print(f"  把结果存到 {exc.expected}，然后重跑同一条命令。")
            return 2
        except ProviderError as exc:
            print(paint(f"\n✗ {name} 失败：{exc}", "r"))
            return 1
        if not ok:
            print(paint(f"\n✗ 卡在 {name}。修好再跑（--from {name} 重跑这一段）。", "r"))
            return 1
    print(paint(f"\n✓ {p.slug} 全部通过", "g"))
    print(f"  成片目录：{p.out}")
    return 0


def cmd_status(args):
    cfg = config_mod.load()
    items = discover(cfg.projects_dir)
    if not items:
        print("还没有项目。 pipe new my-film --idea '...'")
        return 0
    head = f"{'项目':<28} {'L1':<4} {'L2':<4} {'L3':<4} {'L4':<4}"
    print(paint(head, "b"))
    for p in items:
        cells = []
        for s in STAGES:
            if s == "l1":
                ok = p.produced("l1")
            elif s == "l2":
                ok = p.produced("l2")
            elif s == "l3":
                ok = p.produced("l3")
            else:
                ok = p.produced("l4")
            cells.append(paint("✓", "g") if ok else paint("·", "dim"))
        print(f"{p.slug:<28} {cells[0]:<13} {cells[1]:<13} {cells[2]:<13} {cells[3]:<13}")
    return 0


def cmd_lint(args):
    cfg = config_mod.load()
    from core import validate
    p = resolve(cfg, args.slug)
    results = []
    if p.exists(p.brief):
        results.append(validate.summary("L1 brief", validate.check_brief(p.read(p.brief))))
    if p.exists(p.spec):
        results.append(validate.summary("L2 spec", validate.check_spec(p.read(p.spec))))
    if os.path.isdir(p.scene):
        results.append(validate.summary("L3 scene", validate.check_scene(p.scene)))
    if not results:
        print("还没有产物")
        return 0
    print("\n".join(results))
    return 0 if all("✓" in r for r in results) else 1


def cmd_render(args):
    cfg = config_mod.load()
    p = resolve(cfg, args.slug)
    return 0 if s4_render.run(cfg, p, force=True, audio=args.audio) else 1


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pipe", description="一句话 → 纸艺短片")
    sub = ap.add_subparsers(dest="cmd", required=True)

    n = sub.add_parser("new", help="建一个项目")
    n.add_argument("slug")
    n.add_argument("--idea", default="")
    n.add_argument("--title", default="")
    n.add_argument("--kind", default="narrative", choices=["narrative", "explainer"])
    n.add_argument("--duration", type=float, default=15)
    n.add_argument("--fps", type=int, default=60)
    n.add_argument("--aspect", default="16:9")
    n.add_argument("--force", action="store_true")
    n.set_defaults(func=cmd_new)

    r = sub.add_parser("run", help="跑流水线")
    r.add_argument("slug")
    r.add_argument("--from", dest="from_stage", choices=STAGES, default=None)
    r.add_argument("--to", choices=STAGES, default=None)
    r.add_argument("--start", choices=STAGES, default=None, help="(同 --from)")
    r.add_argument("--end", choices=STAGES, default=None, help="(同 --to)")
    r.add_argument("--force", action="store_true")
    r.add_argument("--fresh", action="store_true", help="L3 时把 scene.js 冲回模板（会丢已有代码）")
    r.add_argument("--audio", action="store_true", help="L4 时把配乐混进去")
    r.set_defaults(func=cmd_run)

    s = sub.add_parser("status", help="所有项目状态")
    s.set_defaults(func=cmd_status)

    l = sub.add_parser("lint", help="只跑验收门")
    l.add_argument("slug")
    l.set_defaults(func=cmd_lint)

    d = sub.add_parser("render", help="只渲染")
    d.add_argument("slug")
    d.add_argument("--audio", action="store_true")
    d.set_defaults(func=cmd_render)

    args = ap.parse_args(argv)
    return args.func(args) or 0


if __name__ == "__main__":
    sys.exit(main())
