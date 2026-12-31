//! 超大纹理降采样：8192² 的纹理解码后 256MB，WKWebView/OpenGL 会直接拒绝加载。

use std::path::Path;

/// 目标上限：桌宠窗口小（320×460），2048 足够清晰且显存只有 16MB
const MAX_TEXTURE_DIM: u32 = 2048;

/// 把目录下所有超尺寸图片降采样，返回处理数量。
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
