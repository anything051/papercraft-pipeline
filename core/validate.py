"""每一段的验收门。不合格就不往下走 —— 这是整条流水线唯一的质量保证。

设计原则：只查「能不能判定」，不查「好不好看」。好不好看交给 measure.py 和人的眼睛。
"""
from __future__ import annotations

import os
import re

# ---------------------------------------------------------------- L1 导演 brief

BRIEF_REQUIRED = [
    ("SUBJECT", ("02", "origin")),
    ("TURN", ("11", "climax")),
    ("FEELING", ("02", "origin")),
]


def check_brief(text: str) -> list[str]:
    """brief 的五道门。返回问题列表，空 = 通过。"""
    bad: list[str] = []

    for label in ("SUBJECT", "TURN", "FEELING"):
        if not re.search(rf"^\s*[-*]?\s*\**{label}\**\s*[:：]\s*\S", text, re.M):
            bad.append(f"缺内核行 {label}（开头三行：谁/什么打破了/看完带着什么）")

    # 五段：只看「情绪结构」那张表，每段最后一列不能空
    mood = _section(text, r"情绪结构|情绪曲线|04")
    rows = re.findall(r"^\|\s*(不安|压迫|绝境|转机|释然)\s*\|(.*)$", mood, re.M)
    if len(rows) < 5:
        bad.append(f"情绪表缺段位（找到 {len(rows)} 行，要 5 行：不安/压迫/绝境/转机/释然）")
    else:
        empty = [name for name, rest in rows
                 if len([c for c in rest.split("|") if c.strip()]) < 3]
        if empty:
            bad.append(f"这些段没写「观众知道了什么」：{'、'.join(empty)}")

    # 至少三条俗套被否定
    if len(re.findall(r"俗套|不要写成|最省事的写法|平庸的说法", text)) < 3:
        bad.append("少于三处「俗套解法」及其否证 —— 反例是最有效的约束")

    # 转机不许依赖旁白
    climax = _section(text, r"高潮|climax|转机")
    if climax and re.search(r"旁白|字幕|画外音|说明文字", climax):
        bad.append("转机段落提到了旁白/字幕 —— 转机必须靠画面成立")

    # 冻结条款必须原样带上
    for marker in ("纸艺不应只是一种材质", "如果把纸艺技术替换为普通三维动画"):
        if marker not in text:
            bad.append(f"缺冻结条款的关键句：「{marker[:14]}…」")

    return bad


# ---------------------------------------------------------------- L2 SPEC

SPEC_FIELDS = [
    "BRIEF", "SUBJECT", "STOCK", "PALETTE", "LIGHT", "LENS", "FORMAT",
    "GROUND", "LAYOUT", "MOTION", "LIFE", "TYPES", "SOUND", "BANNED", "QA",
]


def check_spec(text: str) -> list[str]:
    bad: list[str] = []
    for field in SPEC_FIELDS:
        m = re.search(rf"^##\s*{field}\s*$(.*?)(?=^##\s|\Z)", text, re.M | re.S)
        if not m:
            bad.append(f"缺字段 ## {field}")
            continue
        body = m.group(1)
        val = re.search(r"^\s*value:\s*(.+)$", body, re.M)
        blank = re.search(r"^\s*blank:\s*(.+)$", body, re.M)
        if not val or not val.group(1).strip() or val.group(1).strip() in ("-", "待定", "TBD"):
            bad.append(f"## {field} 的 value 是空的")
        if not blank or not blank.group(1).strip():
            bad.append(f"## {field} 缺 blank（空着的话模型会默认成什么）")
    return bad


# ---------------------------------------------------------------- L3 场景

FILM_HOOK = re.compile(r"__film\s*=\s*\{|__film\s*=|window\.__film")


def check_scene(scene_dir: str) -> list[str]:
    bad: list[str] = []
    js = os.path.join(scene_dir, "scene.js")
    html = os.path.join(scene_dir, "index.html")
    if not os.path.exists(js):
        return ["没有 scene.js"]
    if os.path.getsize(js) < 800:
        bad.append("scene.js 小于 800 字节，大概是空壳")
    src = open(js, encoding="utf-8").read()
    if not FILM_HOOK.search(src):
        bad.append("scene.js 里没有 window.__film = { ready, seek } —— 渲染器找不到时间轴")
    if "seek" not in src:
        bad.append("scene.js 里没有 seek(t)")
    if not os.path.exists(html):
        bad.append("没有 index.html")
    elif "scene.js" not in open(html, encoding="utf-8").read():
        bad.append("index.html 没有引用 scene.js")
    return bad


# ---------------------------------------------------------------- 工具

def _section(text: str, pattern: str) -> str:
    """取标题里含 pattern 的那一节正文（到下一个标题为止）。"""
    m = re.search(rf"^#+[^\n]*(?:{pattern})[^\n]*$(.*?)(?=^#+\s|\Z)", text, re.M | re.S | re.I)
    return m.group(1) if m else ""


def summary(name: str, problems: list[str]) -> str:
    if not problems:
        return f"  ✓ {name} 通过"
    head = f"  ✗ {name} 未通过（{len(problems)} 项）："
    return head + "\n" + "\n".join(f"      · {p}" for p in problems)
