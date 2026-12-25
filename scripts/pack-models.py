#!/usr/bin/env python3
"""
模型商店打包脚本：把 src-tauri/models/ 下的模型目录打成独立分发的 zip。

产物（dist-models/）：
  - <hash8>.zip          模型包（GitHub Release 资产名，ASCII 安全）
                         zip 根含 pet-model.json 清单（id 稳定性的来源，
                         应用导入时优先读清单 id → MODEL_CALIB 直接命中）
  - models.json          全量注册表（供核对）
并生成：
  - website/public/models/<hash8>.webp   封面（resources/cover.png 缩放）
  - website/src/data/modelStore.ts       模型站数据（提交进仓库）

用法: python3 scripts/pack-models.py [--release-tag models-v1]
"""
import argparse
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    sys.exit("需要 Pillow: pip3 install Pillow")

ROOT = Path(__file__).resolve().parent.parent
MODELS_SRC = ROOT / "src-tauri" / "models"
OUT_DIR = ROOT / "dist-models"
COVERS_OUT = ROOT / "website" / "public" / "models"
DATA_OUT = ROOT / "website" / "src" / "data" / "modelStore.ts"

# 安装包内置的模型（也上模型站，标记 bundled 供误删用户恢复）
BUNDLED = {
    "恐龙流萤 · 标准模式-34f6c812",
    "动力小猫 · 标准模式-75232daa",
    "镜流 · 标准模式-4d57ee6a",
    "流萤 · 标准模式-614f0540",
    "银狼 · 标准模式-e2d33ebb",
}

HASH_RE = re.compile(r"^(?P<name>.+)-(?P<hash>[0-9a-f]{8})$")
COVER_MAX_PX = 320


def detect_parameter_driven(model_root: Path, model3: Path) -> bool:
    """与 Rust models.rs 的 is_parameter_driven 同规则。"""
    for side in ("left-keys", "right-keys"):
        d = model_root / "resources" / side
        if d.is_dir() and any(d.iterdir()):
            return True
    try:
        data = json.loads(model3.read_text(encoding="utf-8"))
    except Exception:
        return True
    motions = data.get("FileReferences", {}).get("Motions")
    if motions is None:
        return True
    if isinstance(motions, dict):
        return all(not isinstance(g, list) or not g for g in motions.values())
    return False


def find_model_root(model_dir: Path) -> tuple[Path, Path]:
    """在模型目录内找含 .model3.json 的最浅目录。"""
    cands = sorted(
        (p for p in model_dir.rglob("*.model3.json") if p.is_file()),
        key=lambda p: (len(p.parts), len(p.name)),
    )
    if not cands:
        raise RuntimeError(f"{model_dir.name}: 未找到 .model3.json")
    m3 = cands[0]
    return m3.parent, m3


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--release-tag", default="models-v1")
    args = ap.parse_args()

    OUT_DIR.mkdir(exist_ok=True)
    COVERS_OUT.mkdir(parents=True, exist_ok=True)

    entries = []
    for model_dir in sorted(MODELS_SRC.iterdir()):
        if not model_dir.is_dir():
            continue
        model_id = model_dir.name
        m = HASH_RE.match(model_id)
        if m:
            name, hash8 = m.group("name"), m.group("hash")
        else:  # test-cat 等无 hash 后缀的目录
            name, hash8 = model_id, hashlib.md5(model_id.encode()).hexdigest()[:8]

        model_root, model3 = find_model_root(model_dir)
        param_driven = detect_parameter_driven(model_root, model3)

        # 清单：导入时 Rust 侧优先读它确定 id（与目录名/MODEL_CALIB 键一致）
        manifest = {"formatVersion": 1, "id": model_id, "name": name}

        zip_path = OUT_DIR / f"{hash8}.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("pet-model.json", json.dumps(manifest, ensure_ascii=False, indent=2))
            for f in sorted(model_dir.rglob("*")):
                if f.is_file() and f.name != ".DS_Store":
                    z.write(f, f.relative_to(model_dir).as_posix())

        # 封面：resources/cover.png → webp（≤320px）
        cover_src = model_root / "resources" / "cover.png"
        cover_name = None
        if cover_src.is_file():
            cover_name = f"{hash8}.webp"
            img = Image.open(cover_src).convert("RGB")
            img.thumbnail((COVER_MAX_PX, COVER_MAX_PX), Image.LANCZOS)
            img.save(COVERS_OUT / cover_name, "WEBP", quality=82)

        entries.append(
            {
                "id": model_id,
                "name": name,
                "hash": hash8,
                "size": zip_path.stat().st_size,
                "parameterDriven": param_driven,
                "bundled": model_id in BUNDLED,
                "cover": f"models/{cover_name}" if cover_name else None,
            }
        )
        print(f"[ok] {model_id}  ->  {zip_path.name}  ({zip_path.stat().st_size / 1e6:.1f}MB, "
              f"{'参数驱动' if param_driven else 'motion'}, cover={'y' if cover_name else 'n'})")

    (OUT_DIR / "models.json").write_text(
        json.dumps(entries, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    ts = [
        "/** 本文件由 scripts/pack-models.py 生成，勿手改；重新生成：python3 scripts/pack-models.py */",
        f"export const MODELS_RELEASE_TAG = '{args.release_tag}'",
        "const assetBase = `https://github.com/salvaters/desktopPet/releases/download/${MODELS_RELEASE_TAG}`",
        "",
        "export interface StoreModel {",
        "  /** 与应用 MODEL_CALIB / 导入 id 一致（pet-model.json 清单保证稳定） */",
        "  id: string",
        "  name: string",
        "  /** Release 资产名（ASCII）：<hash>.zip */",
        "  hash: string",
        "  size: number",
        "  parameterDriven: boolean",
        "  /** 安装包内置（误删可从商店恢复） */",
        "  bundled: boolean",
        "  cover: string | null",
        "}",
        "",
        f"export const STORE_MODELS: StoreModel[] = {json.dumps(entries, ensure_ascii=False, indent=2)}",
        "",
        "export function storeModelUrl(m: StoreModel): string {",
        "  return `${assetBase}/${m.hash}.zip`",
        "}",
        "/** 国内镜像兜底（与自动更新同策略） */",
        "export function storeModelMirrorUrls(m: StoreModel): string[] {",
        "  const u = storeModelUrl(m)",
        "  return [u, `https://gh-proxy.com/${u}`, `https://ghproxy.net/${u}`]",
        "}",
        "",
    ]
    DATA_OUT.write_text("\n".join(ts), encoding="utf-8")
    total = sum(e["size"] for e in entries)
    print(f"\n共 {len(entries)} 个模型，zip 总计 {total / 1e6:.0f}MB；"
          f"内置 {sum(1 for e in entries if e['bundled'])} 个")
    print(f"注册表: {OUT_DIR / 'models.json'}")
    print(f"站点数据: {DATA_OUT}")


if __name__ == "__main__":
    main()
