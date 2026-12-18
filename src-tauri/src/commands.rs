//! 前端可调用的自定义命令（应用自身命令不受 capabilities 管控）。

use crate::config::{AppConfig, Store};
use crate::models::{self, ModelInfo};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

// ---------- 交互 / 窗口 ----------

/// 切换窗口鼠标穿透（悬停在宠物身上时关闭穿透，其余区域穿透）
#[tauri::command]
pub fn set_ignore_cursor_events(window: tauri::WebviewWindow, ignore: bool) {
    let _ = window.set_ignore_cursor_events(ignore);
}

/// 开始原生拖拽（宠物身上按下左键时由前端触发）
#[tauri::command]
pub fn start_window_drag(window: tauri::WebviewWindow) {
    let _ = window.start_dragging();
}

/// 打开 macOS 辅助功能授权面板（深链直达）
#[tauri::command]
pub fn open_accessibility_settings() {
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
            .spawn();
    }
}

/// 检查全局输入监听权限（macOS: AXIsProcessTrusted；Windows 恒为 true）
#[tauri::command]
pub fn check_input_permission() -> bool {
    #[cfg(target_os = "macos")]
    {
        #[link(name = "ApplicationServices", kind = "framework")]
        extern "C" {
            fn AXIsProcessTrusted() -> bool;
        }
        unsafe { AXIsProcessTrusted() }
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

/// 更新安装后的应用重启（v2 里 relaunch 在 plugin-process，没必要为它多引一个插件）
#[tauri::command]
pub fn restart_app(app: AppHandle) {
    app.restart();
}

/// 窗口尺寸跟随模型：以底边中点为锚点收紧/调整窗口，宠物视觉位置不动
#[tauri::command]
pub fn fit_window(window: tauri::WebviewWindow, width: f64, height: f64) {
    let scale = window.scale_factor().unwrap_or(1.0);
    let old_pos = window.outer_position().ok();
    let old_size = window.outer_size().ok();
    let _ = window.set_resizable(true);
    let _ = window.set_size(tauri::LogicalSize::new(width, height));
    if let (Some(pos), Some(size)) = (old_pos, old_size) {
        let new_w = width * scale;
        let new_h = height * scale;
        let nx = pos.x as f64 - (new_w - size.width as f64) / 2.0;
        let ny = pos.y as f64 - (new_h - size.height as f64); // 底边固定
        let _ = window.set_position(tauri::LogicalPosition::new(nx / scale, ny / scale));
    }
    let _ = window.set_resizable(false);
}

// ---------- 配置 ----------

#[tauri::command]
pub fn get_config(store: State<'_, Store>) -> AppConfig {
    store.get()
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct ConfigPatch {
    pub always_on_top: Option<bool>,
    pub click_through: Option<bool>,
    pub hover_hide: Option<bool>,
    pub hover_hide_delay_secs: Option<u32>,
    pub hold_modifier: Option<String>,
    pub sound_enabled: Option<bool>,
    pub sound_volume: Option<f64>,
    pub input_source_enabled: Option<bool>,
    pub pomodoro_work_min: Option<u32>,
    pub pomodoro_break_min: Option<u32>,
    pub language: Option<String>,
    pub gamepad_enabled: Option<bool>,
}

#[tauri::command]
pub fn set_config(
    app: AppHandle,
    store: State<'_, Store>,
    patch: ConfigPatch,
) -> Result<AppConfig, String> {
    let cfg = store.update(|c| {
        if let Some(v) = patch.always_on_top {
            c.always_on_top = v;
        }
        if let Some(v) = patch.click_through {
            c.click_through = v;
        }
        if let Some(v) = patch.hover_hide {
            c.hover_hide = v;
        }
        if let Some(v) = patch.hover_hide_delay_secs {
            c.hover_hide_delay_secs = v.clamp(0, 60);
        }
        if let Some(v) = patch.hold_modifier {
            c.hold_modifier = v;
        }
        if let Some(v) = patch.sound_enabled {
            c.sound_enabled = v;
        }
        if let Some(v) = patch.sound_volume {
            c.sound_volume = v.clamp(0.0, 1.0);
        }
        if let Some(v) = patch.input_source_enabled {
            c.input_source_enabled = v;
        }
        if let Some(v) = patch.pomodoro_work_min {
            c.pomodoro_work_min = v.clamp(1, 120);
        }
        if let Some(v) = patch.pomodoro_break_min {
            c.pomodoro_break_min = v.clamp(1, 60);
        }
        if let Some(v) = patch.language.as_ref() {
            c.language = v.clone();
        }
        if let Some(v) = patch.gamepad_enabled {
            c.gamepad_enabled = v;
        }
    })?;

    // 语言切换 → 重建托盘菜单文案
    if let Some(v) = &patch.language {
        let lang = v.clone();
        if let Some(state) = app.try_state::<crate::TrayState>() {
            let guard = state.0.lock().unwrap();
            if let Some(tray) = guard.as_ref() {
                match crate::build_menu(&app, &lang) {
                    Ok(menu) => {
                        let _ = tray.set_menu(Some(menu));
                    }
                    Err(e) => log::warn!("[tray] 语言菜单重建失败: {e}"),
                }
            }
        }
    }
    // 立即应用窗口侧效果
    if let Some(v) = patch.always_on_top {
        crate::overlay::apply_always_on_top(&app, v);
    }
    if let Some(v) = patch.sound_enabled {
        crate::sound::set_enabled(&app, v);
    }
    if let Some(v) = patch.sound_volume {
        crate::sound::set_volume(&app, v);
    }
    let _ = app.emit("pet:config-changed", &cfg);
    Ok(cfg)
}

// ---------- 模型商店 ----------

#[tauri::command]
pub fn list_models(app: AppHandle, store: State<'_, Store>) -> Vec<ModelInfo> {
    let active = store.get().active_model;
    models::list(&app, &active)
}

#[tauri::command]
pub async fn import_model(app: AppHandle, path: String) -> Result<ModelInfo, String> {
    // zip 解压 + 大纹理降采样是秒级 CPU 活，丢到阻塞线程池
    tauri::async_runtime::spawn_blocking(move || {
        let info = models::import_zip(&app, &path)?;
        {
            let store = app.state::<Store>();
            store.update(|c| c.active_model = info.id.clone())?;
        }
        let _ = app.emit("pet:model-changed", &info.id);
        Ok(info)
    })
    .await
    .map_err(|e| format!("导入线程异常: {e}"))?
}

#[tauri::command]
pub fn activate_model(app: AppHandle, store: State<'_, Store>, id: String) -> Result<(), String> {
    if !models::exists(&app, &id) {
        return Err(format!("模型不存在: {id}"));
    }
    store.update(|c| c.active_model = id.clone())?;
    let _ = app.emit("pet:model-changed", &id);
    Ok(())
}

#[tauri::command]
pub fn delete_model(
    app: AppHandle,
    store: State<'_, Store>,
    id: String,
) -> Result<(), String> {
    models::delete(&app, &id)?;
    // 删的是当前模型则回退内置
    if store.get().active_model == id {
        store.update(|c| c.active_model = "builtin:hiyori".into())?;
        let _ = app.emit("pet:model-changed", "builtin:hiyori");
    }
    Ok(())
}

// ---------- 插件 ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginInfo {
    pub id: String,
    pub enabled: bool,
}

#[tauri::command]
pub fn list_plugins(store: State<'_, Store>) -> Vec<PluginInfo> {
    crate::plugin::plugin_metas()
        .iter()
        .map(|(id, def)| PluginInfo {
            id: id.to_string(),
            enabled: store.get().plugin_states.get(*id).copied().unwrap_or(*def),
        })
        .collect()
}

#[tauri::command]
pub fn set_plugin_enabled(store: State<'_, Store>, id: String, enabled: bool) -> Result<(), String> {
    store.update(|c| {
        c.plugin_states.insert(id, enabled);
    })?;
    Ok(())
}
