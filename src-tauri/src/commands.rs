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

/// 打开 AI 聊天窗口（独立窗口，屏幕居中；宠物工具条按钮调用）
#[tauri::command]
pub fn open_chat_window(app: AppHandle) {
    crate::open_chat(&app);
}

/// 打开微信（点击宠物身上的微信通知气泡时调用）
#[tauri::command]
pub fn open_wechat() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(["-b", "com.tencent.xinWeChat"])
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err("仅支持 macOS".into())
    }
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

    // macOS：set_size + set_position 是两步 AppKit 调用（左上角锚定），中间态可见，
    // 聊天开合时表现为"跳一下"。改用 NSWindow setFrame:display: 一次性变位+变形。
    #[cfg(target_os = "macos")]
    if let (Some(pos), Some(size)) = (old_pos, old_size) {
        use objc2::{class, msg_send};
        use objc2_foundation::{NSPoint, NSRect, NSSize};
        let old_x = pos.x as f64 / scale;
        let old_y = pos.y as f64 / scale;
        let old_w = size.width as f64 / scale;
        let old_h = size.height as f64 / scale;
        let nx = old_x - (width - old_w) / 2.0;
        let ny = old_y - (height - old_h); // 底边固定
        if let Ok(ptr) = window.ns_window() {
            unsafe {
                let nsw = ptr as *mut objc2::runtime::AnyObject;
                // AppKit 全局坐标原点在主屏左下、y 向上；Tauri 是主屏左上、y 向下
                let screens: *mut objc2::runtime::AnyObject = msg_send![class!(NSScreen), screens];
                let primary: *mut objc2::runtime::AnyObject = msg_send![screens, firstObject];
                let sframe: NSRect = msg_send![primary, frame];
                let frame = NSRect {
                    origin: NSPoint {
                        x: nx,
                        y: sframe.size.height - ny - height,
                    },
                    size: NSSize { width, height },
                };
                let () = msg_send![nsw, setFrame: frame, display: objc2::runtime::Bool::YES];
            }
            let _ = window.set_resizable(false);
            return;
        }
    }

    // 非 macOS / 兜底：两步（可能有轻微中间态）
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

/// 校验 "HH:MM" 时间字符串
fn is_hh_mm(s: &str) -> bool {
    let Some((h, m)) = s.split_once(':') else { return false };
    match (h.parse::<u32>(), m.parse::<u32>()) {
        (Ok(h), Ok(m)) => h < 24 && m < 60 && h.to_string().len() <= 2 && m.to_string().len() <= 2,
        _ => false,
    }
}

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
    pub pomodoro_work_min: Option<u32>,
    pub pomodoro_break_min: Option<u32>,
    pub language: Option<String>,
    pub gamepad_enabled: Option<bool>,
    pub work_enabled: Option<bool>,
    pub work_start: Option<String>,
    pub work_end: Option<String>,
    pub work_days: Option<Vec<u8>>,
    pub work_remind_early_min: Option<u32>,
    pub wechat_notify_enabled: Option<bool>,
    pub ai_usage_enabled: Option<bool>,
    pub pet_name: Option<String>,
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
        if let Some(v) = patch.pomodoro_work_min {
            c.pomodoro_work_min = v.clamp(1, 120);
        }
        if let Some(v) = patch.pomodoro_break_min {
            c.pomodoro_break_min = v.clamp(1, 60);
        }
        if let Some(v) = patch.work_enabled {
            c.work_enabled = v;
        }
        if let Some(v) = patch.work_start.as_ref() {
            if is_hh_mm(v) {
                c.work_start = v.clone();
            }
        }
        if let Some(v) = patch.work_end.as_ref() {
            if is_hh_mm(v) {
                c.work_end = v.clone();
            }
        }
        if let Some(v) = patch.work_days.as_ref() {
            let mut d: Vec<u8> = v.iter().copied().filter(|x| (1..=7).contains(x)).collect();
            d.sort_unstable();
            d.dedup();
            c.work_days = d;
        }
        if let Some(v) = patch.work_remind_early_min {
            c.work_remind_early_min = v.clamp(0, 120);
        }
        if let Some(v) = patch.wechat_notify_enabled {
            c.wechat_notify_enabled = v;
        }
        if let Some(v) = patch.ai_usage_enabled {
            c.ai_usage_enabled = v;
        }
        if let Some(v) = patch.pet_name.as_ref() {
            c.pet_name = v.trim().chars().take(20).collect();
        }
        if let Some(v) = patch.language.as_ref() {
            c.language = v.clone();
        }
        if let Some(v) = patch.gamepad_enabled {
            c.gamepad_enabled = v;
        }
    })?;

    // 立即应用窗口侧效果
    if let Some(v) = patch.always_on_top {
        crate::overlay::apply_always_on_top(&app, v);
    }
    // 昵称变更：同步窗口标题与托盘提示
    if let Some(name) = patch.pet_name.as_ref() {
        let name = name.trim();
        if !name.is_empty() {
            if let Some(w) = app.get_webview_window("pet") {
                let _ = w.set_title(name);
            }
            if let Some(st) = app.try_state::<crate::TrayState>() {
                if let Ok(g) = st.0.lock() {
                    if let Some(t) = g.as_ref() {
                        let _ = t.set_tooltip(Some(name));
                    }
                }
            }
        }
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
pub fn activate_model(app: AppHandle, id: String) -> Result<(), String> {
    activate_model_inner(&app, &id)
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

/// 弹出原生文件选择器并导入模型 zip：选中即导入返回 ModelInfo，取消返回 None。
/// 导入目录名即校准 id（pet-model.json 或目录名），校准参数随 id 自动生效。
#[tauri::command]
pub fn import_model_zip(app: AppHandle) -> Result<Option<ModelInfo>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app
        .dialog()
        .file()
        .add_filter("模型包 (zip)", &["zip"])
        .blocking_pick_file();
    let Some(file) = picked else { return Ok(None) };
    let path = file
        .into_path()
        .map_err(|_| "无法读取所选文件路径".to_string())?;
    models::import_zip(&app, &path.to_string_lossy()).map(Some)
}

/// 用系统默认浏览器打开 http(s) 链接（模型商店等外链）；拒绝其它 scheme。
#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("仅支持 http(s) 链接".into());
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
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

// ---------- 宠物右键菜单 ----------

/// 激活模型（设置页、右键菜单共用）：写配置 + 通知宠物窗口切换
pub fn activate_model_inner(app: &AppHandle, id: &str) -> Result<(), String> {
    if !models::exists(app, id) {
        return Err(format!("模型不存在: {id}"));
    }
    let store = app.state::<Store>();
    store.update(|c| c.active_model = id.to_string())?;
    let _ = app.emit("pet:model-changed", id);
    Ok(())
}

/// 在宠物窗口上弹出原生右键菜单：切换模型（子菜单）+ 设置 + 隐藏 + 退出
#[tauri::command]
pub fn show_pet_menu(app: AppHandle, window: tauri::WebviewWindow) {
    use tauri::menu::{CheckMenuItem, ContextMenu, IsMenuItem, Menu, MenuItem, Submenu};
    use tauri::Wry;

    let cfg = app.state::<Store>().get();
    let en = cfg.language == "en-US";
    let list = models::list(&app, &cfg.active_model);
    log::info!("[menu] show_pet_menu invoked ({} models)", list.len());

    // 展示名剥掉导入哈希后缀（-xxxxxxxx）：菜单不展示这串无意义数字
    fn strip_hash(name: &str) -> &str {
        let b = name.as_bytes();
        let n = b.len();
        if n > 9 && b[n - 9] == b'-' && b[n - 8..].iter().all(|c| c.is_ascii_hexdigit()) {
            &name[..n - 9]
        } else {
            name
        }
    }

    let mut model_items: Vec<CheckMenuItem<Wry>> = Vec::with_capacity(list.len());
    for m in &list {
        let label = if m.kind == "builtin" {
            if en {
                format!("{} (built-in)", m.name)
            } else {
                format!("{}（内置）", m.name)
            }
        } else {
            strip_hash(&m.name).to_string()
        };
        // 参数顺序: (manager, id, text, enabled, checked, accelerator)
        if let Ok(item) = CheckMenuItem::with_id(
            &app,
            format!("ctx-model:{}", m.id),
            label,
            true,
            m.active,
            None::<&str>,
        ) {
            model_items.push(item);
        }
    }
    let model_refs: Vec<&dyn IsMenuItem<Wry>> = model_items
        .iter()
        .map(|i| i as &dyn IsMenuItem<Wry>)
        .collect();
    let Ok(models_sub) = Submenu::with_items(
        &app,
        if en { "Switch Model" } else { "切换模型" },
        true,
        &model_refs,
    ) else {
        return;
    };

    let (Ok(settings_i), Ok(hide_i), Ok(quit_i)) = (
        MenuItem::with_id(&app, "ctx-settings", if en { "Settings…" } else { "设置…" }, true, None::<&str>),
        MenuItem::with_id(&app, "ctx-hide", if en { "Hide Pet" } else { "隐藏宠物" }, true, None::<&str>),
        MenuItem::with_id(&app, "ctx-quit", if en { "Quit" } else { "退出" }, true, None::<&str>),
    ) else {
        return;
    };

    let Ok(menu) = Menu::with_items(&app, &[&models_sub, &settings_i, &hide_i, &quit_i]) else {
        return;
    };
    let win = window.as_ref().window();
    // 菜单窗口层级(101)低于宠物窗口(1000)，弹出前临时降级，菜单关闭后自动恢复
    #[cfg(target_os = "macos")]
    let _level_guard = crate::overlay::MenuLevelGuard::lower(&app);
    match menu.popup(win) {
        Ok(()) => log::info!("[menu] 右键菜单已弹出"),
        Err(e) => log::warn!("[menu] 右键菜单弹出失败: {e}"),
    }
}
