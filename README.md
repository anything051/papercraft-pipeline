# papercraft-pipeline

一句话 → 一部纸艺短片。

```
想法 ──L1──▶ 导演 brief ──L2──▶ 场景 SPEC ──L3──▶ scene.js ──L4──▶ film.mp4
```

四段，每段一道验收门，过不了不往下走。中间任何一段都可以换成别的模型、
换成 API、或者换成你自己在对话框里跑。

---

## 它解决的是什么

AI 生成视频的提示词，通常只有一层：一句描述，一个模型，一次生成。
这条流水线把它拆成四层，每层产出一个**可检查的中间物**：

| 段 | 输入 | 产物 | 门 |
|---|---|---|---|
| **L1** | 一句话想法 | `01-brief.md` 导演 brief | 内核三行写满 / 五段都有「观众知道了什么」/ ≥3 处俗套被否 / 转机不靠旁白 |
| **L2** | brief | `02-spec.md` 15 个字段 | 字段齐 / value 不空 / **blank 不空** |
| **L3** | SPEC | `03-scene/scene.js` | 文件在 / 有 `window.__film` 或 `createHarness` / 能跑 |
| **L4** | 场景 | `04-out/film.mp4` + `report.md` | capture.py 退出码 / measure.py 的 PASS-WARN 表 |

`blank` 那一栏是整条流水线最核心的设计：**每个参数都要写「空着的话模型会默认成什么」**。
因为模型会填满每一个空单元格，而默认值永远不戏剧化。

---

## 安装

```bash
git clone <this repo> && cd papercraft-pipeline

# 渲染依赖（只有 L4 需要）
python3 -m pip install playwright
python3 -m playwright install chromium     # 或者直接用系统 Chrome
brew install ffmpeg                        # 或任何方式把 ffmpeg 放进 PATH
```

L1–L3 一个依赖都没有，纯标准库。

---

## 用

```bash
# 建项目
python3 pipe.py new my-film \
  --idea "一个旅人走进山谷，山从四面合拢，他没有路了；直到他举起灯" \
  --kind narrative --duration 15

# 跑
python3 pipe.py run my-film              # 跑到卡住为止
python3 pipe.py run my-film --from l3    # 只重跑 L3
python3 pipe.py run my-film --force      # 全重置

# 看
python3 pipe.py status
python3 pipe.py lint my-film
```

产物长这样：

```
projects/my-film/
  00-idea.md        你给的
  01-brief.md       L1
  02-spec.md        L2
  03-scene/         L3（可运行、可单独打开看）
  04-out/
    film.mp4
    report.md
  run.log           追加式：每段用了谁、多久、多少字
```

---

## 换模型：只改 `pipeline.toml`

```toml
[stage.l3]
provider = "cli:codex"       # 写代码这段用本地订阅的 CLI

[stage.l2]
provider = "api:deepseek"    # 压参数这段用便宜的 API
```

内置执行器：

| 写法 | 需要什么 | 能写文件吗 |
|---|---|---|
| `cli:claude` | Claude Code 已登录 | ✅ |
| `cli:codex` | Codex CLI 已登录 | ✅ |
| `cli:gemini` | Gemini CLI 已认证 | ✅ |
| `api:openai` / `api:deepseek` / `api:moonshot` | 对应 `*_API_KEY` | ❌（文案用） |
| `api:anthropic` | `ANTHROPIC_API_KEY` | ❌（文案用） |
| `manual` | 人 | 你自己改 |

**写代码必须走 CLI 或 manual。** API 执行器只能生成文本，不能改文件 ——
L3 会直接报错提醒你换。

加一个新的 API：在 `pipeline.toml` 里加一段就行，`style = "openai"` 覆盖所有
OpenAI 兼容端点。

### 人工模式

```toml
[stage.l1]
provider = "manual"
```

跑起来会停住，提示词落在 `projects/<slug>/.run/l1/prompt.txt`。
你把它贴到任意对话框，把回答存成 `.run/l1/answer.md`，再跑同一条命令就续上了。

---

## 目录

```
pipe.py                 CLI
pipeline.toml           每段用谁（唯一要改的配置）
core/
  config.py             读 toml
  providers.py          cli / api / manual 三种执行器
  project.py            项目目录与日志
  validate.py           三道验收门
  stage.py              读写模板、跑执行器
stages/
  s1_brief.py           一句话 → brief
  s2_spec.py            brief → 15 个字段
  s3_scene.py           脚手架 + 让 agent 只改 scene.js
  s4_render.py          capture.py → mp4 → measure.py
prompts/
  frozen.md             纸艺契约（冻结条款，永不改）
  l1.system.md / l1.user.md
  l2.user.md
  l3.user.md
templates/scene/        能跑的最小场景（山 + 松 + 地面 + 运镜）
tools/
  preview.py            抽几帧看
  render.py             通用逐帧渲染器（不依赖 harness 时可换用）
vendor/
  papercraft/           skill 原样内嵌（lib / scripts / references / 模板）
  three/                three.module.js + three.core.js
```

---

## 设计上的三个决定

**1. 冻结条款由流水线追加，不让模型抄。**
130 行的契约让模型"原样复制"，必然被截断（实测：159 行的 brief 里契约只剩 50 行）。
现在是生成完自动拼接，省 token 且不会漂。

**2. L3 只许改一个文件。**
`scene.js` 归模型，其余（`index.html` / `harness.js` / `lib/` / `references/`）是冻的。
改坏了就 `--force` 重铺脚手架，`scene.js` 是唯一要重写的。

**3. 门只查「能不能判定」。**
查不到「好不好看」就不查。好不好看交给 `measure.py` 的 20 个数字和人的眼睛 ——
数值管趋势，症状清单管归因。

---

## 已知限制

- **L3 是瓶颈。** 写 300–600 行 papercraft 代码，一次生成通常不达标，要 2–4 轮。
- **没有素材库。** 每次从模板的两个部件（山 / 松）起手，第三、第四种部件仍要现写。
- **L4 依赖 papercraft 的 harness。** 场景必须用 `createHarness()`，否则渲染器找不到时间轴。
- **没有盲评环节。** papercraft 的 `process.md §9` 有盲评/fixer 提示词，这里还没接。

---

## 许可

`vendor/papercraft` 是 [xikhar/papercraft](https://github.com/xikhar/papercraft) 的原样内嵌（MIT）。
本仓库其余部分 MIT。
