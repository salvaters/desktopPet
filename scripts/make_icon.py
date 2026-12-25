#!/usr/bin/env python3
"""从 icon-src.png 重新生成 Tauri 各平台图标。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ICON_SOURCE = ROOT / "icon-src.png"
ICON_OUTPUT = ROOT / "src-tauri" / "icons"


def main() -> None:
    tauri_icon = ["npx", "tauri", "icon", str(ICON_SOURCE), "--output", str(ICON_OUTPUT)]
    subprocess.run(tauri_icon, cwd=ROOT, check=True)
    subprocess.run([*tauri_icon, "--png", "64"], cwd=ROOT, check=True)


if __name__ == "__main__":
    main()
