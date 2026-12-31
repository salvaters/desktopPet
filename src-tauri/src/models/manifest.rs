//! `pet-model.json` 清单：模型商店分发包根部的清单文件。
//! 导入时优先用清单 id（稳定 id 的来源，与前端 MODEL_CALIB 键一一对应）；
//! 无清单时回退 zip 名+条目数的历史规则。

/// 清单文件名
pub const MANIFEST_NAME: &str = "pet-model.json";

#[derive(serde::Deserialize)]
pub struct PetModelManifest {
    pub id: Option<String>,
    #[allow(dead_code)]
    pub name: Option<String>,
}

/// 清单 id 校验：与 sanitize_dir_name 同约束但更严格（id 要做目录名与校准键）
pub fn validate_manifest_id(raw: &str) -> Result<String, String> {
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
}
