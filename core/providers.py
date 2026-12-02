"""执行器：把一段提示词交给某个模型，拿回文本。

三种 kind：
  cli     —— 本地订阅的 CLI（claude / codex / gemini），用它们的 print/exec 模式
  api     —— 任何 OpenAI 兼容端点，或 Anthropic messages 端点
  manual  —— 人：把提示词写到文件，等人把答案存回来（或人手改文件）

纯标准库。没有 requests。
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request


class ProviderError(RuntimeError):
    pass


class ManualRequired(RuntimeError):
    """这一阶段设成了 manual：提示词已落盘，等人处理。"""

    def __init__(self, prompt_path: str, expected: str):
        self.prompt_path = prompt_path
        self.expected = expected
        super().__init__(f"manual: 见 {prompt_path}")


# --------------------------------------------------------------------------- 基类

class Provider:
    def __init__(self, name: str, cfg: dict):
        self.name = name
        self.cfg = cfg

    def run_text(self, system: str, user: str, *, cwd: str) -> str:
        raise NotImplementedError

    def run_edit(self, prompt: str, *, cwd: str) -> str:
        """让 agent 在 cwd 里改文件；返回它的总结文字。"""
        raise NotImplementedError

    # 合并成一条完整提示词（CLI 没有独立的 system 通道）
    def _join(self, system: str, user: str) -> str:
        if not system.strip():
            return user
        return f"{system.strip()}\n\n---\n\n{user.strip()}"


# --------------------------------------------------------------------------- CLI

class CliProvider(Provider):
    def _build(self, prompt: str, cwd: str, *, edit: bool) -> list[str]:
        cfg = self.cfg
        bin_name = cfg.get("bin") or self.name
        exe = shutil.which(bin_name)
        if not exe:
            raise ProviderError(
                f"找不到 `{bin_name}`。先装它，或把 pipeline.toml 里这个阶段的 provider 换成别的。"
            )
        argv = [exe]
        for part in cfg.get("cwd_args", []) or []:
            argv.append(part.replace("{cwd}", cwd))
        if edit:
            argv.extend(cfg.get("edit_args", []) or [])
        for part in cfg.get("args", []) or []:
            argv.append(part.replace("{prompt}", prompt))
        return argv

    def _run(self, prompt: str, cwd: str, *, edit: bool, timeout: int) -> str:
        argv = self._build(prompt, cwd, edit=edit)
        # 有的 CLI（codex -o）把最终回答写进文件，stdout 全是过程日志
        result_file = None
        if self.cfg.get("result_flag"):
            result_file = os.path.join(cwd, ".pipe-last-message.md")
            argv += [self.cfg["result_flag"], result_file]
        started = time.time()
        try:
            proc = subprocess.run(
                argv,
                cwd=cwd,
                capture_output=True,
                text=True,
                timeout=timeout,
                env={**os.environ, "NO_COLOR": "1", "CLICOLOR": "0"},
            )
        except subprocess.TimeoutExpired:
            raise ProviderError(f"{self.name} 超时（{timeout}s）")
        except OSError as exc:
            raise ProviderError(f"{self.name} 启动失败：{exc}") from exc
        elapsed = time.time() - started
        out = (proc.stdout or "").strip()
        if result_file and os.path.exists(result_file):
            got = open(result_file, encoding="utf-8").read().strip()
            if got:
                out = got
            try:
                os.remove(result_file)
            except OSError:
                pass
        if proc.returncode != 0:
            err = (proc.stderr or "").strip()[:1200]
            raise ProviderError(f"{self.name} 退出码 {proc.returncode}（{elapsed:.0f}s）\n{err}")
        if not out:
            err = (proc.stderr or "").strip()[:1200]
            raise ProviderError(f"{self.name} 没输出（{elapsed:.0f}s）\n{err}")
        return out

    def run_text(self, system: str, user: str, *, cwd: str) -> str:
        return self._run(self._join(system, user), cwd, edit=False,
                         timeout=int(self.cfg.get("timeout", 600)))

    def run_edit(self, prompt: str, *, cwd: str) -> str:
        return self._run(prompt, cwd, edit=True,
                         timeout=int(self.cfg.get("timeout", 2400)))


# --------------------------------------------------------------------------- API

class ApiProvider(Provider):
    def _post(self, url: str, payload: dict, headers: dict, timeout: int) -> dict:
        body = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(url, data=body, method="POST")
        for k, v in headers.items():
            req.add_header(k, v)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:1500]
            raise ProviderError(f"{self.name} HTTP {exc.code}\n{detail}") from exc
        except urllib.error.URLError as exc:
            raise ProviderError(f"{self.name} 连不上 {url}：{exc.reason}") from exc

    def run_text(self, system: str, user: str, *, cwd: str) -> str:
        cfg = self.cfg
        key_env = cfg.get("key_env", "OPENAI_API_KEY")
        key = os.environ.get(key_env)
        if not key:
            raise ProviderError(
                f"环境变量 {key_env} 没设。export {key_env}=... 或者把这个阶段换成 cli:claude。"
            )
        base = cfg.get("base_url", "https://api.openai.com/v1").rstrip("/")
        model = cfg["model"]
        timeout = int(cfg.get("timeout", 300))
        style = cfg.get("style", "openai")

        if style == "anthropic":
            data = self._post(
                f"{base}/messages",
                {
                    "model": model,
                    "max_tokens": int(cfg.get("max_tokens", 8192)),
                    "system": system,
                    "messages": [{"role": "user", "content": user}],
                },
                {
                    "content-type": "application/json",
                    "x-api-key": key,
                    "anthropic-version": "2023-06-01",
                },
                timeout,
            )
            parts = data.get("content") or []
            return "\n".join(p.get("text", "") for p in parts if p.get("type") == "text").strip()

        data = self._post(
            f"{base}/chat/completions",
            {
                "model": model,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                "temperature": float(cfg.get("temperature", 0.7)),
            },
            {"content-type": "application/json", "authorization": f"Bearer {key}"},
            timeout,
        )
        choices = data.get("choices") or []
        if not choices:
            raise ProviderError(f"{self.name} 返回里没有 choices：{str(data)[:400]}")
        return (choices[0].get("message") or {}).get("content", "").strip()

    def run_edit(self, prompt: str, *, cwd: str) -> str:
        raise ProviderError(
            f"{self.name} 是 API 执行器，不能直接改文件。"
            f"把 [stage.l3] 换成 cli:claude / cli:codex / cli:gemini，或改成 manual。"
        )


# --------------------------------------------------------------------------- manual

class ManualProvider(Provider):
    """把提示词落盘，等人。人把结果写到 expected 路径，重跑即可续上。"""

    def __init__(self, name: str, cfg: dict, outdir: str):
        super().__init__(name, cfg)
        self.outdir = outdir

    def _dump(self, name: str, text: str) -> str:
        os.makedirs(self.outdir, exist_ok=True)
        path = os.path.join(self.outdir, name)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        return path

    def run_text(self, system: str, user: str, *, cwd: str) -> str:
        path = self._dump("prompt.txt", self._join(system, user))
        raise ManualRequired(path, os.path.join(self.outdir, "answer.md"))

    def run_edit(self, prompt: str, *, cwd: str) -> str:
        path = self._dump("prompt.txt", prompt)
        raise ManualRequired(path, cwd)

    def try_collect(self) -> str | None:
        answer = os.path.join(self.outdir, "answer.md")
        if os.path.exists(answer):
            return open(answer, encoding="utf-8").read().strip()
        return None


# --------------------------------------------------------------------------- 工厂

def build(spec: str, cfgs: dict, *, manual_outdir: str) -> Provider:
    """spec 形如 "cli:claude" / "api:deepseek" / "manual" / "local"。"""
    if spec == "local":
        raise ProviderError("local 不是模型执行器")
    kind, _, name = spec.partition(":")
    if kind == "manual" or spec == "manual":
        return ManualProvider("manual", cfgs.get("manual", {}), manual_outdir)
    if not name:
        raise ProviderError(f"provider 写法不对：{spec!r}，应形如 cli:claude 或 api:deepseek")
    if name not in cfgs:
        raise ProviderError(f"pipeline.toml 里没有 [providers.{name}]")
    cfg = cfgs[name]
    real_kind = cfg.get("kind", kind)
    if real_kind == "cli":
        return CliProvider(name, cfg)
    if real_kind == "api":
        return ApiProvider(name, cfg)
    if real_kind == "manual":
        return ManualProvider(name, cfg, manual_outdir)
    raise ProviderError(f"[providers.{name}] 的 kind={real_kind!r} 不认识")
