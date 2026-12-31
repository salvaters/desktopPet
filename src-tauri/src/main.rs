#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod activity;
mod chat;
mod commands;
mod config;
mod gamepad;
mod input;
mod models;
mod notify_watch;
mod overlay;
mod plugin;
mod pomodoro;
mod quota;
mod sound;

use std::sync::{Mutex, OnceLock};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{TrayIcon, TrayIconBuilder};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

/// mac 单实例守卫：绑定成功 = 首个实例；失败 = 已有实例在跑
#[cfg(target_os = "macos")]
static MAC_GUARD: OnceLock<std::net::TcpListener> = OnceLock::new();

#[cfg(target_os = "macos")]
fn mac_single_instance_guard() {
    const GUARD_PORT: u16 = 56923;
    match std::net::TcpListener::bind(("127.0.0.1", GUARD_PORT)) {
        Ok(l) => {
            let _ = MAC_GUARD.set(l);
        }
        Err(_) => {
            use std::io::Write;
            if let Ok(mut s) = std::net::TcpStream::connect(("127.0.0.1", GUARD_PORT)) {
                let _ = s.write_all(b"show\n");
            }
            std::process::exit(0);
        }
    }
}

#[cfg(not(target_os = "macos"))]
fn mac_single_instance_guard() {}

/// 托盘图标句柄
struct TrayState(Mutex<Option<TrayIcon>>);

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let settings_i = MenuItem::with_id(app, "settings", "设置…", true, None::<&str>)?;
    let show_i = MenuItem::with_id(app, "show", "显示宠物", true, None::<&str>)?;
    let hide_i = MenuItem::with_id(app, "hide", "隐藏宠物", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    Menu::with_items(app, &[&settings_i, &show_i, &hide_i, &quit_i])
}

fn open_settings(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    let _ = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("settings.html".into()))
        .title("桌宠设置")
        .inner_size(880.0, 640.0)
        .center()
        .resizable(false) // 固定大小：禁止拖拽缩放与最大化
        .maximizable(false)
        // NSFloatingWindowLevel(3)：浮于普通窗口之上不被遮挡，仍低于宠物(1000)
        .always_on_top(true)
        .build();
}

/// 打开 AI 聊天窗口：屏幕居中、独立于宠物窗口（宠物窗口不参与聊天布局）。
/// 关闭按钮只隐藏不销毁，对话历史保留在页面内。
pub fn open_chat(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("chat") {
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    let mut builder = WebviewWindowBuilder::new(app, "chat", WebviewUrl::App("chat.html".into()))
        .title("AI 聊天")
        .inner_size(400.0, 560.0)
        .min_inner_size(320.0, 400.0)
        // NSFloatingWindowLevel(3)：浮于普通窗口之上不被遮挡，仍低于宠物(1000)
        .always_on_top(true);
    // 居中到宠物所在显示器（宠物多在副屏，弹到主屏用户会以为没反应）
    let centered_on_pet_monitor = app
        .get_webview_window("pet")
        .and_then(|pet| pet.current_monitor().ok().flatten())
        .map(|mon| {
            let pos = mon.position();
            let size = mon.size();
            let sf = mon.scale_factor();
            let x = pos.x as f64 / sf + (size.width as f64 / sf - 400.0) / 2.0;
            let y = pos.y as f64 / sf + (size.height as f64 / sf - 560.0) / 2.0;
            (x, y)
        });
    if let Some((x, y)) = centered_on_pet_monitor {
        builder = builder.position(x, y);
    } else {
        builder = builder.center();
    }
    if let Ok(w) = builder.build() {
        let w2 = w.clone();
        w.on_window_event(move |event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = w2.hide();
            }
        });
    }
}

/// 批量导入模型（CLI 用）：解析 `--import-models` 后的 zip 文件或目录，逐个导入后返回 true。
fn batch_import_from_args(app: &AppHandle) -> bool {
    let args: Vec<String> = std::env::args().collect();
    let Some(pos) = args.iter().position(|a| a == "--import-models") else {
        return false;
    };
    let mut zips: Vec<std::path::PathBuf> = Vec::new();
    for a in &args[pos + 1..] {
        let p = std::path::PathBuf::from(a);
        if p.is_dir() {
            if let Ok(rd) = std::fs::read_dir(&p) {
                for e in rd.flatten() {
                    let ep = e.path();
                    if ep
                        .extension()
                        .and_then(|s| s.to_str())
                        .map(|s| s.eq_ignore_ascii_case("zip"))
                        .unwrap_or(false)
                    {
                        zips.push(ep);
                    }
                }
            }
        } else if p.is_file() {
            zips.push(p);
        }
    }
    zips.sort();
    let (mut ok, mut fail) = (0usize, 0usize);
    for z in &zips {
        let zp = z.to_string_lossy().to_string();
        let name = z.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        match models::import_zip(app, &zp) {
            Ok(info) => {
                ok += 1;
                println!("OK   {name} -> {}", info.id);
            }
            Err(e) => {
                fail += 1;
                eprintln!("FAIL {name}: {e}");
            }
        }
    }
    println!("批量导入完成: 成功 {ok}，失败 {fail}（共 {} 个 zip）", zips.len());
    true
}

fn main() {
    mac_single_instance_guard();

    tauri::Builder::default()
        // 单实例必须是第一个注册的插件（二次启动回调到已有实例）
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            open_settings(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .setup(|app| {
            // macOS: 不显示 Dock 图标（菜单栏应用形态）
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let handle = app.handle();

            // ---- 配置存储 ----
            let store = config::Store::load(handle)?;
            let active_cfg = store.get();
            app.manage(store);

            // ---- 批量导入（CLI）：desktop-pet --import-models <zip 或 目录>... ----
            if batch_import_from_args(handle) {
                std::process::exit(0);
            }

            // ---- 音效线程（按配置初始化开关/音量）----
            sound::init(handle)?;
            sound::set_enabled(handle, active_cfg.sound_enabled);
            sound::set_volume(handle, active_cfg.sound_volume);

            // ---- 番茄钟 + 插件宿主 ----
            pomodoro::init(handle);
            plugin::init(handle);
            notify_watch::spawn(handle.clone());

            // 首次运行：释放安装包内置模型到本地模型目录（后台线程，不阻塞启动）
            {
                let h = handle.clone();
                std::thread::spawn(move || {
                    let n = models::seed_bundled_models(&h);
                    if n > 0 {
                        log::info!("[models] 已释放内置模型 {n} 个");
                        let _ = h.emit("pet:models-seeded", n);
                    }
                });
            }

            // mac 单实例：监听已有实例发来的唤起消息
            #[cfg(target_os = "macos")]
            {
                if let Some(l) = MAC_GUARD.get() {
                    let l = l.try_clone().expect("clone mac guard listener");
                    let h = handle.clone();
                    std::thread::spawn(move || {
                        use std::io::Read;
                        for mut s in l.incoming().flatten() {
                            let mut buf = [0u8; 16];
                            if let Ok(n) = s.read(&mut buf) {
                                if n > 0 && buf[..n].starts_with(b"show") {
                                    open_settings(&h);
                                }
                            }
                        }
                    });
                }
            }

            // 开发便利：PET_DEV_AUTOPOMO="25:1" 启动即开番茄钟（用于自动化验证）
            if let Ok(spec) = std::env::var("PET_DEV_AUTOPOMO") {
                let mut it = spec.split(':');
                let w = it.next().and_then(|s| s.parse().ok()).unwrap_or(25);
                let b = it.next().and_then(|s| s.parse().ok()).unwrap_or(5);
                pomodoro::start(handle, w, b);
            }

            // ---- 恢复窗口位置 ----
            let win = app
                .get_webview_window("pet")
                .expect("pet window missing");
            if !active_cfg.pet_name.trim().is_empty() {
                let _ = win.set_title(active_cfg.pet_name.trim());
            }
            if let Some(ws) = config::load_window_state(handle) {
                // 校验恢复位置是否仍在某个屏幕内（显示器拔掉/分辨率变化后旧坐标会越界）
                let monitors = win.available_monitors().unwrap_or_default();
                let inside = monitors.iter().any(|m| {
                    let sf = m.scale_factor();
                    let mx = m.position().x as f64 / sf;
                    let my = m.position().y as f64 / sf;
                    let mw = m.size().width as f64 / sf;
                    let mh = m.size().height as f64 / sf;
                    ws.x + 40.0 >= mx && ws.x <= mx + mw - 40.0
                        && ws.y + 40.0 >= my && ws.y <= my + mh - 40.0
                });
                if inside {
                    let _ = win.set_position(tauri::LogicalPosition::new(ws.x, ws.y));
                } else {
                    log::warn!(
                        "[window] 恢复位置 ({},{}) 不在任何屏幕内，使用默认居中",
                        ws.x, ws.y
                    );
                }
            }
            let _ = win.set_always_on_top(active_cfg.always_on_top);
            overlay::apply_always_on_top(handle, active_cfg.always_on_top);
            overlay::spawn_topmost_watcher(handle.clone());

            // ---- 托盘 / 菜单栏 ----
            let _ = app.manage(TrayState(Mutex::new(None)));
            let menu = build_menu(handle)?;

            let mut tray = TrayIconBuilder::with_id("pet-tray")
                .tooltip("Desktop Pet")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "settings" => open_settings(app),
                    "show" => {
                        if let Some(w) = app.get_webview_window("pet") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "hide" => {
                        if let Some(w) = app.get_webview_window("pet") {
                            let _ = w.hide();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            // 托盘专用图标：带 11% 透明边距，避免在菜单栏里铺满；窗口/程序坞仍用完整图标
            if let Ok(icon) =
                tauri::image::Image::from_bytes(include_bytes!("../icons/tray-icon.png"))
            {
                tray = tray.icon(icon);
            }
            let tray_icon = tray.build(app)?;
            if !active_cfg.pet_name.trim().is_empty() {
                let _ = tray_icon.set_tooltip(Some(active_cfg.pet_name.trim()));
            }
            if let Some(state) = app.try_state::<TrayState>() {
                *state.0.lock().unwrap() = Some(tray_icon);
            }

            // ---- 后台线程：全局输入感知 + 前台应用检测 + 手柄 ----
            input::spawn(handle.clone());
            activity::spawn(handle.clone());
            gamepad::spawn(handle.clone());

            Ok(())
        })
        .on_menu_event(|app, event| {
            // 右键菜单（宠物窗口）事件；托盘菜单仍由 TrayIconBuilder 自带处理器负责
            let id = event.id().as_ref();
            if let Some(mid) = id.strip_prefix("ctx-model:") {
                if let Err(e) = commands::activate_model_inner(app, mid) {
                    log::warn!("[menu] 右键切换模型失败: {e}");
                }
            } else {
                match id {
                    "ctx-settings" => open_settings(app),
                    "ctx-hide" => {
                        if let Some(w) = app.get_webview_window("pet") {
                            let _ = w.hide();
                        }
                    }
                    "ctx-quit" => app.exit(0),
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::show_pet_menu,
            commands::set_ignore_cursor_events,
            commands::start_window_drag,
            commands::open_accessibility_settings,
            commands::check_input_permission,
            commands::restart_app,
            commands::fit_window,
            commands::get_config,
            commands::set_config,
            commands::list_models,
            commands::activate_model,
            commands::delete_model,
            commands::import_model_zip,
            commands::open_url,
            pomodoro::pomodoro_start,
            pomodoro::pomodoro_stop,
            commands::list_plugins,
            commands::set_plugin_enabled,
            notify_watch::check_notify_access,
            notify_watch::open_notification_settings,
            chat::chat_send,
            quota::query_ai_quota,
            commands::open_chat_window,
            commands::open_wechat,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // 退出时保存窗口位置（逻辑坐标）
            if let tauri::RunEvent::Exit = event {
                if let Some(w) = app.get_webview_window("pet") {
                    if let (Ok(pos), Ok(scale)) = (w.outer_position(), w.scale_factor()) {
                        let _ = config::save_window_state(
                            app,
                            config::WindowState {
                                x: pos.x as f64 / scale,
                                y: pos.y as f64 / scale,
                            },
                        );
                    }
                }
            }
        });
}
