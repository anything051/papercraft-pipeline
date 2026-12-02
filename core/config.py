"""读 pipeline.toml，解析阶段 → 执行器。"""
from __future__ import annotations

import os
import tomllib
from dataclasses import dataclass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_CONFIG = os.path.join(ROOT, "pipeline.toml")


@dataclass
class Config:
    raw: dict
    path: str

    @property
    def projects_dir(self) -> str:
        return os.path.join(ROOT, self.raw.get("project", {}).get("root", "projects"))

    @property
    def providers(self) -> dict:
        return self.raw.get("providers", {})

    def provider_for(self, stage: str) -> str:
        got = self.raw.get("stage", {}).get(stage, {}).get("provider")
        if got:
            return got
        return self.raw.get("default", {}).get("provider", "cli:claude")

    def stage_desc(self, stage: str) -> str:
        return self.raw.get("stage", {}).get(stage, {}).get("desc", "")


def load(path: str | None = None) -> Config:
    path = path or os.environ.get("PIPELINE_CONFIG") or DEFAULT_CONFIG
    if not os.path.exists(path):
        raise SystemExit(f"找不到配置文件：{path}")
    with open(path, "rb") as fh:
        return Config(tomllib.load(fh), path)
