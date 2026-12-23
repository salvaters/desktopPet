//! 模型商店：内置模型 + 本地 zip 导入（BongoCat 格式）+ 列表/删除。
//!
//! 安全边界（参照 BongoCat model-store）：
//! - zip 条目名防路径穿越（拒绝 ".."、绝对路径），GBK 文件名解码
//! - 解压总量与条目数上限（压缩炸弹防护）
//! - 只认包含 .moc3 + .model3.json 的包

use serde::Serialize;
use std::{
    collections::hash_map::DefaultHasher,
    hash::{Hash, Hasher},
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};

const MAX_TOTAL_UNCOMPRESSED: u64 = 512 * 1024 * 1024; // 512MB
const MAX_ENTRIES: usize = 10_000;

/// 模型商店分发包根部的清单文件名：导入时优先用清单 id（稳定 id 的来源，
/// 与前端 MODEL_CALIB 键一一对应）；无清单时回退 zip 名+条目数的历史规则
const MANIFEST_NAME: &str = "pet-model.json";

#[derive(serde::Deserialize)]
struct PetModelManifest {
    id: Option<String>,
    #[allow(dead_code)]
    name: Option<String>,
}

/// 清单 id 校验：与 sanitize_dir_name 同约束但更严格（id 要做目录名与校准键）
fn validate_manifest_id(raw: &str) -> Result<String, String> {
    let id = raw.trim();
    if id.is_empty() || id.chars().count() > 80 {
        return Err("清单 id 为空或超长".into());
    }
    if id == "." || id == ".." {
        return Err("非法清单 id".into());
    }
    if id
        .chars()
        .any(|c| c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
    {
        return Err("清单 id 含非法字符".into());
    }
    Ok(id.to_string())
}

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

/// 首次运行：把安装包内置的模型释放到本地模型目录（已存在的不覆盖）。
/// 返回新释放的模型数量。
pub fn seed_bundled_models(app: &AppHandle) -> usize {
    let Some(src_root) = bundled_models_dir(app) else {
        return 0;
    };
    let Some(dest_root) = models_dir(app) else {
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

pub fn models_dir(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_data_dir().ok()?.join("models"))
}

pub fn list(app: &AppHandle, active_id: &str) -> Vec<ModelInfo> {
    let mut out = vec![ModelInfo {
        id: "builtin:hiyori".into(),
        name: "Hiyori（内置示例）".into(),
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

// ---------- zip 导入 ----------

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
                &Path::new(zip_path)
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
    let downscaled = downscale_textures(&dest);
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

// ---------- 纹理降采样 ----------

/// 目标上限：桌宠窗口小（320×460），2048 足够清晰且显存只有 16MB
const MAX_TEXTURE_DIM: u32 = 2048;

/// 把目录下所有超尺寸图片降采样，返回处理数量。
/// 8192² 的纹理解码后 256MB，WKWebView/OpenGL 会直接拒绝加载。
pub fn downscale_textures(dir: &Path) -> usize {
    let mut count = 0usize;
    let mut stack = vec![dir.to_path_buf()];
    while let Some(cur) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&cur) else {
            continue;
        };
        for e in entries.flatten() {
            let p = e.path();
            if p.is_dir() {
                stack.push(p);
                continue;
            }
            let is_img = p
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| {
                    let s = s.to_lowercase();
                    s == "png" || s == "jpg" || s == "jpeg"
                })
                .unwrap_or(false);
            if !is_img {
                continue;
            }
            if downscale_one(&p) {
                count += 1;
            }
        }
    }
    count
}

fn downscale_one(path: &Path) -> bool {
    let Ok(dim) = image::image_dimensions(path) else {
        return false;
    };
    if dim.0 <= MAX_TEXTURE_DIM && dim.1 <= MAX_TEXTURE_DIM {
        return false;
    }
    let Ok(img) = image::open(path) else {
        eprintln!("[models] 纹理解码失败（跳过降采样）: {}", path.display());
        return false;
    };
    let resized = img.resize(MAX_TEXTURE_DIM, MAX_TEXTURE_DIM, image::imageops::FilterType::Lanczos3);
    match resized.save(path) {
        Ok(()) => true,
        Err(e) => {
            eprintln!("[models] 纹理写回失败: {} {e}", path.display());
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manifest_id_accepts_normal_ids() {
        assert_eq!(
            validate_manifest_id("动力小猫 · 标准模式-75232daa").unwrap(),
            "动力小猫 · 标准模式-75232daa"
        );
        assert_eq!(validate_manifest_id("  test-cat  ").unwrap(), "test-cat");
    }

    #[test]
    fn manifest_id_rejects_unsafe_values() {
        assert!(validate_manifest_id("").is_err());
        assert!(validate_manifest_id("..").is_err());
        assert!(validate_manifest_id("a/b").is_err());
        assert!(validate_manifest_id("a\\b").is_err());
        assert!(validate_manifest_id(&"x".repeat(81)).is_err());
    }

    #[test]
    fn downscale_resizes_oversized_texture() {
        let dir = std::env::temp_dir().join(format!("pet-ds-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("texture_00.png");
        // 2049×16：刚好超过阈值
        let img = image::RgbaImage::from_fn(2049, 16, |x, _y| image::Rgba([x as u8, 0, 0, 255]));
        img.save(&path).unwrap();

        assert!(image::image_dimensions(&path).unwrap().0 > MAX_TEXTURE_DIM);
        assert!(downscale_textures(&dir) == 1);
        let new_dim = image::image_dimensions(&path).unwrap();
        assert!(new_dim.0 <= MAX_TEXTURE_DIM, "宽仍超限: {new_dim:?}");
        assert!(new_dim.1 <= MAX_TEXTURE_DIM);

        // 已在限内的不再处理
        assert!(downscale_textures(&dir) == 0);
        std::fs::remove_dir_all(&dir).ok();
    }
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

/// 找最浅层的 .model3.json
fn find_model3(dir: &Path) -> Option<PathBuf> {
    let mut cands: Vec<(usize, PathBuf)> = Vec::new();
    let mut stack = vec![(dir.to_path_buf(), 0usize)];
    while let Some((cur, depth)) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&cur) else {
            continue;
        };
        for e in entries.flatten() {
            let p = e.path();
            if p.is_dir() {
                stack.push((p, depth + 1));
            } else if p
                .file_name()
                .and_then(|s| s.to_str())
                .map(|s| s.to_lowercase().ends_with(".model3.json"))
                .unwrap_or(false)
            {
                cands.push((depth, p));
            }
        }
    }
    // 优先：引用文件齐全的 model3.json；其次层级最浅；再其次文件名最短（避免选中带前导空格等的杂项副本）
    cands.sort_by(|a, b| {
        let va = model3_refs_exist(&a.1);
        let vb = model3_refs_exist(&b.1);
        vb.cmp(&va)
            .then(a.0.cmp(&b.0))
            .then_with(|| {
                let la = a.1.file_name().map(|s| s.len()).unwrap_or(0);
                let lb = b.1.file_name().map(|s| s.len()).unwrap_or(0);
                la.cmp(&lb)
            })
    });
    cands.into_iter().next().map(|(_, p)| p)
}

/// model3.json 的 Moc 与全部 Textures 引用是否存在于同目录
fn model3_refs_exist(path: &Path) -> bool {
    let Ok(text) = std::fs::read_to_string(path) else {
        return false;
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else {
        return false;
    };
    let Some(dir) = path.parent() else {
        return false;
    };
    let Some(fr) = v.get("FileReferences") else {
        return false;
    };
    let moc_ok = fr
        .get("Moc")
        .and_then(|m| m.as_str())
        .map(|m| dir.join(m).is_file())
        .unwrap_or(false);
    let tex_ok = fr
        .get("Textures")
        .and_then(|t| t.as_array())
        .map(|arr| {
            !arr.is_empty()
                && arr
                    .iter()
                    .all(|t| t.as_str().map(|s| dir.join(s).is_file()).unwrap_or(false))
        })
        .unwrap_or(false);
    moc_ok && tex_ok
}

fn find_cover(dir: &Path) -> Option<PathBuf> {
    let mut best: Option<(usize, PathBuf)> = None;
    let mut stack = vec![(dir.to_path_buf(), 0usize)];
    while let Some((cur, depth)) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&cur) else {
            continue;
        };
        for e in entries.flatten() {
            let p = e.path();
            if p.is_dir() {
                stack.push((p, depth + 1));
            } else if p
                .file_name()
                .and_then(|s| s.to_str())
                .map(|s| s.eq_ignore_ascii_case("cover.png"))
                .unwrap_or(false)
                && best.as_ref().map(|(d, _)| depth < *d).unwrap_or(true)
            {
                best = Some((depth, p));
            }
        }
    }
    best.map(|(_, p)| p)
}

/// 无 Motions（或全空）→ BongoCat 式参数驱动模型
fn is_parameter_driven(model3_path: &Path) -> bool {
    // BongoCat 风格模型判定：带 resources/left-keys 键覆盖贴图 → 参数驱动（无论有无 CAT_motion 动作组）
    if let Some(root) = model3_path.parent() {
        for dir in ["resources/left-keys", "resources/right-keys"] {
            if let Ok(mut rd) = std::fs::read_dir(root.join(dir)) {
                if rd.next().is_some() {
                    return true;
                }
            }
        }
    }
    let Ok(text) = std::fs::read_to_string(model3_path) else {
        return false;
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else {
        return false;
    };
    match v.pointer("/FileReferences/Motions") {
        None => true,
        Some(serde_json::Value::Object(m)) => m
            .values()
            .all(|g| !g.is_array() || g.as_array().map(|a| a.is_empty()).unwrap_or(true)),
        Some(_) => false,
    }
}
