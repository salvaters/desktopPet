//! 前台应用检测（"任务状态"），1.5s 轮询，变化时 emit `pet:app`。
//!
//! - Windows: GetForegroundWindow + QueryFullProcessImageName（无需权限）
//! - macOS: NSWorkspace.frontmostApplication（无需权限）

use serde_json::json;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[derive(Clone, PartialEq)]
struct AppInfo {
    name: String,
    bundle_id: String,
}

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last: Option<AppInfo> = None;
        loop {
            if let Some(info) = frontmost_app() {
                if last.as_ref() != Some(&info) {
                    let _ = app.emit(
                        "pet:app",
                        json!({ "name": info.name, "bundleId": info.bundle_id }),
                    );
                    crate::plugin::send(
                        &app,
                        crate::plugin::PluginEvent::AppChanged {
                            name: info.name.clone(),
                            bundle_id: info.bundle_id.clone(),
                        },
                    );
                    last = Some(info);
                }
            }
            std::thread::sleep(Duration::from_millis(1500));
        }
    });
}

#[cfg(target_os = "macos")]
fn frontmost_app() -> Option<AppInfo> {
    use objc2_app_kit::NSWorkspace;

    let ws = NSWorkspace::sharedWorkspace();
    let running = ws.frontmostApplication()?;
    let name = running
        .localizedName()
        .map(|s| s.to_string())
        .unwrap_or_default();
    let bundle_id = running
        .bundleIdentifier()
        .map(|s| s.to_string())
        .unwrap_or_default();
    if name.is_empty() && bundle_id.is_empty() {
        return None;
    }
    Some(AppInfo { name, bundle_id })
}

#[cfg(target_os = "windows")]
fn frontmost_app() -> Option<AppInfo> {
    use windows::Win32::Foundation::{BOOL, CloseHandle};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowThreadProcessId,
    };

    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() {
            return None;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return None;
        }

        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, BOOL::from(false), pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut size = buf.len() as u32;
        let mut exe = String::new();
        if QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            windows::core::PWSTR(buf.as_mut_ptr()),
            &mut size,
        )
        .is_ok()
        {
            let full = String::from_utf16_lossy(&buf[..size as usize]);
            exe = full.rsplit(['\\', '/']).next().unwrap_or(&full).to_string();
        }
        let _ = CloseHandle(handle);

        if exe.is_empty() {
            return None;
        }
        // 去掉 .exe 后缀作为显示名；bundleId 用小写进程名替代
        let name = exe.trim_end_matches(".exe").to_string();
        Some(AppInfo {
            name: name.clone(),
            bundle_id: name.to_lowercase(),
        })
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn frontmost_app() -> Option<AppInfo> {
    None
}
