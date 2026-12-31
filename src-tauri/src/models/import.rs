//! zip 导入（BongoCat 格式模型包）。
//!
//! 安全边界（参照 BongoCat model-store）：
//! - zip 条目名防路径穿越（拒绝 ".."、绝对路径），GBK 文件名解码
//! - 解压总量与条目数上限（压缩炸弹防护）
//! - 只认包含 .moc3 + .model3.json 的包

use super::manifest::{validate_manifest_id, PetModelManifest, MANIFEST_NAME};
use super::{find_cover, find_model3, is_parameter_driven, models_dir, ModelInfo};
use std::{
    collections::hash_map::DefaultHasher,
    hash::{Hash, Hasher},
    path::{Path, PathBuf},
};
use tauri::AppHandle;

const MAX_TOTAL_UNCOMPRESSED: u64 = 512 * 1024 * 1024; // 512MB
const MAX_ENTRIES: usize = 10_000;

pub fn import_zip(app: &AppHandle, zip_path: &str) -> Result<ModelInfo, String> {
    let file = std::fs::File::open(zip_path).map_err(|e| format!("打开 zip 失败: {e}"))?;
    let mut archive = zip::ZipArchive::new(std::io::BufReader::new(file))
        .map_err(|e| format!("读取 zip 失败: {e}"))?;

    if archive.len() > MAX_ENTRIES {
        return Err(format!("压缩包条目数超过上限 {MAX_ENTRIES}"));
    }

    // 第一遍：校验与限额（顺带读 pet-model.json 清单）
    let mut total: u64 = 0;
    let mut has_moc = false;
    let mut has_model3 = false;
    let mut manifest: Option<PetModelManifest> = None;
    for i in 0..archive.len() {
        let mut f = archive.by_index(i).map_err(|e| format!("zip 条目损坏: {e}"))?;
        total += f.size();
        if total > MAX_TOTAL_UNCOMPRESSED {
            return Err("压缩包解压体积超过上限 512MB".into());
        }
        let name = decode_entry_name(f.name_raw());
        let lower = name.to_lowercase();
        if lower.ends_with(".moc3") {
            has_moc = true;
        }
        if lower.ends_with(".model3.json") {
            has_model3 = true;
        }
        if name == MANIFEST_NAME && manifest.is_none() {
            let mut text = String::new();
            if std::io::Read::read_to_string(&mut f, &mut text).is_ok() {
                manifest = serde_json::from_str(&text).ok();
            }
        }
    }
    if !has_moc || !has_model3 {
        return Err("不是有效的 Live2D 模型包（缺少 .moc3 或 .model3.json）".into());
    }

    // 目标目录：清单 id 优先（模型商店分发包）；否则 <清洗后的 zip 名>-<hash8>（历史规则）
    let id = match manifest.and_then(|m| m.id) {
        Some(mid) => validate_manifest_id(&mid)?,
        None => {
            let stem = sanitize_dir_name(
                Path::new(zip_path)
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("model"),
            );
            let mut hasher = DefaultHasher::new();
            stem.hash(&mut hasher);
            archive.len().hash(&mut hasher);
            format!("{}-{:08x}", stem, hasher.finish() as u32 & 0xFFFF_FFFF)
        }
    };

    let dir = models_dir(app).ok_or("无法定位模型目录")?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建模型目录失败: {e}"))?;
    let dest = dir.join(&id);
    if dest.exists() {
        return Err(format!("同名模型已安装：{id}"));
    }
    std::fs::create_dir_all(&dest).map_err(|e| format!("创建模型目录失败: {e}"))?;

    // 第二遍：解压（防 zip-slip：只允许相对子路径）
    let dest_canon = dest
        .canonicalize()
        .map_err(|e| format!("解析目标路径失败: {e}"))?;
    for i in 0..archive.len() {
        let mut f = archive.by_index(i).map_err(|e| format!("zip 条目损坏: {e}"))?;
        let rel = sanitize_rel_path(&decode_entry_name(f.name_raw()));
        if rel.as_os_str().is_empty() {
            continue; // 目录条目或清洗后为空
        }
        let out_path = dest.join(&rel);
        if f.is_dir() {
            std::fs::create_dir_all(&out_path).ok();
            continue;
        }
        if let Some(parent) = out_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("创建子目录失败: {e}"))?;
        }
        // 双重保险：逐条验证仍在 dest 内
        let out_canon = out_path
            .parent()
            .and_then(|p| p.canonicalize().ok())
            .unwrap_or_else(|| dest_canon.clone());
        if !out_canon.starts_with(&dest_canon) {
            return Err("检测到路径穿越攻击，已中止".into());
        }
        let mut out = std::fs::File::create(&out_path)
            .map_err(|e| format!("写出文件失败 {}: {e}", rel.display()))?;
        std::io::copy(&mut f, &mut out).map_err(|e| format!("解压失败: {e}"))?;
    }

    let model3 = find_model3(&dest).ok_or("解压后未找到 .model3.json")?;
    let downscaled = super::downscale_textures(&dest);
    let cover = find_cover(&dest).map(|p| p.to_string_lossy().into_owned());
    if downscaled > 0 {
        println!("[models] 已降采样 {downscaled} 张超大纹理");
    }
    Ok(ModelInfo {
        id: id.clone(),
        name: id,
        kind: "installed".into(),
        active: true,
        cover,
        model_path: model3.to_string_lossy().into_owned(),
        model_dir: dest.to_string_lossy().into_owned(),
        parameter_driven: is_parameter_driven(&model3),
    })
}

/// zip 条目名：UTF-8 优先，失败按 GBK 解（中文压缩包常见）
fn decode_entry_name(raw: &[u8]) -> String {
    match std::str::from_utf8(raw) {
        Ok(s) => s.to_string(),
        Err(_) => {
            let (cow, _enc, _had_errors) = encoding_rs::GBK.decode(raw);
            cow.into_owned()
        }
    }
}

/// 目录名清洗：去路径分隔符与控制字符，限长
fn sanitize_dir_name(s: &str) -> String {
    let cleaned: String = s
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let trimmed = cleaned.trim();
    let mut out: String = trimmed.chars().take(40).collect();
    if out.is_empty() {
        out = "model".into();
    }
    out
}

/// 相对路径清洗：拒绝 ".."、绝对路径；返回清洗后的相对路径（空 = 丢弃）
fn sanitize_rel_path(name: &str) -> PathBuf {
    let name = name.replace('\\', "/");
    let path = Path::new(&name);
    if path.is_absolute() {
        return PathBuf::new();
    }
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            std::path::Component::Normal(c) => out.push(c),
            _ => {} // 丢弃 RootDir/CurDir/ParentDir
        }
    }
    out
}
