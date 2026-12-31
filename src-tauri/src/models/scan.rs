//! 模型目录扫描：找最可用的 .model3.json、封面图，以及参数驱动模型判定。

use std::path::{Path, PathBuf};

/// 找最浅层的 .model3.json
pub fn find_model3(dir: &Path) -> Option<PathBuf> {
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

pub fn find_cover(dir: &Path) -> Option<PathBuf> {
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
pub fn is_parameter_driven(model3_path: &Path) -> bool {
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
