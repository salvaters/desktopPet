//! 模型商店：内置模型 + 本地 zip 导入（BongoCat 格式）+ 列表/删除。
//!
//! 子模块划分：
//! - [`manifest`]：`pet-model.json` 清单解析与 id 校验
//! - [`import`]：zip 导入（安全边界：防路径穿越、解压限额、GBK 文件名解码）
//! - [`texture`]：超大纹理降采样
//! - [`scan`]：model3.json / 封面查找与参数驱动判定

mod import;
mod manifest;
mod scan;
mod texture;

use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub use import::import_zip;
pub use texture::downscale_textures;

pub(crate) use scan::{find_cover, find_model3, is_parameter_driven};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
    /// "builtin" | "installed"
    pub kind: String,
    pub active: bool,
    /// 封面绝对路径（installed）；builtin 为空
    pub cover: Option<String>,
    /// builtin: web 路径（/models/...）；installed: model3.json 绝对路径
    pub model_path: String,
    /// 模型目录绝对路径（installed）；builtin 为空。
    /// 前端用它构造 asset 协议基准 URL（convertFileSrc 对整路径做单段编码，
    /// 库内相对解析推不出目录，必须显式给目录）
    pub model_dir: String,
    /// 无 Motions 的 BongoCat 式模型（M6 参数驱动）
    pub parameter_driven: bool,
}

/// 随安装包内置的模型目录（打包后位于 resource_dir/models；开发时为 src-tauri/models）
pub fn bundled_models_dir(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(rd) = app.path().resource_dir() {
        for cand in [rd.join("models"), rd.join("_up_").join("models")] {
            if cand.is_dir() {
                return Some(cand);
            }
        }
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("models");
    if dev.is_dir() {
        return Some(dev);
    }
    None
}

pub fn models_dir(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_data_dir().ok()?.join("models"))
}

/// 首次运行：把安装包内置的模型释放到本地模型目录（已存在的不覆盖）。
/// 返回新释放的模型数量。
///
/// 只释放一次：.seeded 标记存在即跳过——否则用户删掉的模型每次启动都会被
/// 重新释放回来（开发时 target/debug/models 残留快照会放大这个问题）。
pub fn seed_bundled_models(app: &AppHandle) -> usize {
    let Some(dest_root) = models_dir(app) else {
        return 0;
    };
    let marker = dest_root.join(".seeded");
    if marker.exists() {
        return 0; // 已释放过：尊重用户后续的删除
    }
    // 模型目录已有内容（老用户升级 / 用户自己导入过）→ 视为已释放，只补标记
    let non_empty = std::fs::read_dir(&dest_root)
        .map(|mut d| d.next().is_some())
        .unwrap_or(false);
    if non_empty {
        let _ = std::fs::write(&marker, b"");
        return 0;
    }
    let Some(src_root) = bundled_models_dir(app) else {
        return 0;
    };
    if std::fs::create_dir_all(&dest_root).is_err() {
        return 0;
    }
    let Ok(entries) = std::fs::read_dir(&src_root) else {
        return 0;
    };
    let mut copied = 0usize;
    for e in entries.flatten() {
        let src = e.path();
        if !src.is_dir() {
            continue;
        }
        let Some(name) = src.file_name() else {
            continue;
        };
        let dest = dest_root.join(name);
        if dest.is_dir() {
            continue; // 已存在（含用户自己导入同 id 模型）
        }
        let tmp = dest_root.join(format!(".seed-{}", name.to_string_lossy()));
        let _ = std::fs::remove_dir_all(&tmp);
        if copy_dir_recursive(&src, &tmp).is_ok() && std::fs::rename(&tmp, &dest).is_ok() {
            copied += 1;
        } else {
            let _ = std::fs::remove_dir_all(&tmp);
        }
    }
    let _ = std::fs::write(&marker, b"");
    copied
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for e in std::fs::read_dir(src)? {
        let e = e?;
        let name = e.file_name();
        if name == ".DS_Store" {
            continue;
        }
        let sp = e.path();
        let dp = dst.join(&name);
        if sp.is_dir() {
            copy_dir_recursive(&sp, &dp)?;
        } else {
            std::fs::copy(&sp, &dp)?;
        }
    }
    Ok(())
}

pub fn list(app: &AppHandle, active_id: &str) -> Vec<ModelInfo> {
    let mut out = vec![ModelInfo {
        id: "builtin:hiyori".into(),
        name: "Hiyori".into(),
        kind: "builtin".into(),
        active: active_id == "builtin:hiyori",
        cover: None,
        model_path: "/models/hiyori/Hiyori.model3.json".into(),
        model_dir: String::new(),
        parameter_driven: false,
    }];

    let Some(dir) = models_dir(app) else {
        return out;
    };
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Some(id) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        let Some(model3) = find_model3(&path) else {
            continue;
        };
        let cover = find_cover(&path).map(|p| p.to_string_lossy().into_owned());
        out.push(ModelInfo {
            id: id.to_string(),
            name: id.to_string(),
            kind: "installed".into(),
            active: active_id == id,
            cover,
            model_path: model3.to_string_lossy().into_owned(),
            model_dir: path.to_string_lossy().into_owned(),
            parameter_driven: is_parameter_driven(&model3),
        });
    }
    out
}

pub fn exists(app: &AppHandle, id: &str) -> bool {
    id == "builtin:hiyori"
        || models_dir(app)
            .map(|d| d.join(id).is_dir())
            .unwrap_or(false)
}

pub fn delete(app: &AppHandle, id: &str) -> Result<(), String> {
    if id == "builtin:hiyori" || id.contains('/') || id.contains("..") {
        return Err("非法模型 id".into());
    }
    let dir = models_dir(app).ok_or("无法定位模型目录")?;
    let target = dir.join(id);
    if !target.is_dir() {
        return Err("模型不存在".into());
    }
    std::fs::remove_dir_all(&target).map_err(|e| format!("删除失败: {e}"))
}
