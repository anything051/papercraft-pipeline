# 架构

## 一次生成的生命周期

```
00-idea.md           你写的：一句话 + 体裁 + 时长
      │
      ├─ L1 ────────────────────────────────────────────
      │   读 prompts/l1.system.md（骨架与三条铁律）
      │   读 prompts/l1.user.md（填空模板）
      │   执行器生成「创作部分」
      │   流水线自动追加 prompts/frozen.md（纸艺契约，130 行）
      │   ↓
      │   01-brief.md
      │   门：内核三行 + 五段「观众知道了什么」+ ≥3 处俗套否证 + 转机不靠旁白 + 契约在位
      │
      ├─ L2 ────────────────────────────────────────────
      │   读 01-brief.md + prompts/l2.user.md（15 字段骨架）
      │   ↓
      │   02-spec.md（每个字段 value + blank）
      │   门：15 字段齐 / value 不空 / blank 不空
      │
      ├─ L3 ────────────────────────────────────────────
      │   铺脚手架：index.html + harness.js + lib/ + three.* + references + scene.js 模板
      │   执行器在 03-scene/ 里改 scene.js（只改这一个文件）
      │   ↓
      │   03-scene/scene.js
      │   门：文件在 / 有 createHarness / 有 cue / 有相机
      │   自检工具：python3 preview.py . 0 4 9
      │
      └─ L4 ────────────────────────────────────────────
          vendor/papercraft/scripts/capture.py（WebCodecs 硬编 + 音频）
          → 04-out/timeline.mp4
          vendor/papercraft/scripts/measure.py（20 个数值指标）
          → 04-out/report.md
          门：capture.py 退出码 / MP4 存在
```

## 为什么拆成四段

一段生成（想法直接到视频）的问题不是质量，是**不可归因**。
出片难看，你不知道是想法错了、参数错了、还是代码错了。

四段的价值在于每一段有独立的失败模式：

| 段 | 典型失败 | 现象 |
|---|---|---|
| L1 | 情绪翻译错了 | 片子做得再好也空 |
| L2 | 字段空着 | 模型填默认值，画面平庸 |
| L3 | 代码没达标 | 能跑但不像纸 |
| L4 | 环境 | 渲染器起不来 |

## 关于 `blank`

`02-spec.md` 里每个字段都有一行 `blank:`，写的是「如果这一栏空着，会发生什么」。

这不是文档，是**约束**。因为模型会填满每一个空单元格，而默认值永远不戏剧化。
把默认值写出来，等于提前堵住了一条平庸的路。

例：

```
## LENS
value: 垂直 FOV 28°，俯角 49°，清晰带 41%，1080p 最大模糊 15px，底边压两张钝角板岩卡
blank: 会沿用约 50° 的平视广角和全景清晰 —— 近壁透视被放大，纸层挤成一片
```

## 执行器抽象

```
core/providers.py
  CliProvider    subprocess 起 claude/codex/gemini，读 stdout 或 -o 落盘文件
  ApiProvider    urllib POST，支持 openai 兼容 + anthropic messages
  ManualProvider 把提示词落盘，等人把 answer.md 放回来
```

接口只有两个方法：

```python
run_text(system, user, *, cwd) -> str     # 只要文本
run_edit(prompt, *, cwd) -> str           # 允许改文件
```

API 执行器实现 `run_text`，`run_edit` 直接报错 —— 这样 L3 配错时会立刻告诉你
「换 cli 或 manual」，而不是静默失败。

## 产物与日志

```
projects/<slug>/
  .run/l1-prompt.md    实际发出去的完整提示词
  .run/l1-output.md    模型原始输出（未经后处理）
  run.log              JSONL：每段的时刻、执行器、耗时、字数
```

`.run/` 是排错的第一现场。提示词与输出都在，出问题不用猜。

## 可移植性

- 纯 Python 标准库（`tomllib` 需要 3.11+）。只有 L4 需要 playwright 和 ffmpeg。
- 场景工程自带 three.js 和 papercraft 库，不依赖 CDN、不依赖网络。
- 换模型只改 `pipeline.toml` 一行。
- `vendor/papercraft` 是原样内嵌，不修改；升级就整体替换。
