//! 窗口层级控制。
//!
//! - mac：置顶时用 `NSStatusWindowLevel`(25)（高于菜单栏 24，低于弹出菜单 101）
//!   + `CanJoinAllSpaces | FullScreenAuxiliary`（可见于所有空间、可盖全屏应用）。
//!   这是 BongoCat geometry.rs 的验证过的配方：默认 floating level(24) 会被菜单栏盖住
//! - Windows：topmost 看护线程——topmost band 内部仍有先后，全屏浏览器可能挤到我们
//!   前面，每秒校验一次 Z 序，不对才重设 HWND_TOPMOST

use tauri::{AppHandle, Manager};

pub fn apply_always_on_top(app: &AppHandle, on_top: bool) {
    if let Some(w) = app.get_webview_window("pet") {
        let _ = w.set_always_on_top(on_top);
        #[cfg(target_os = "macos")]
        apply_mac_overlay(&w, on_top);
    }
}

#[cfg(target_os = "macos")]
fn apply_mac_overlay(window: &tauri::WebviewWindow, on_top: bool) {
    use objc2::msg_send;
    use objc2::runtime::AnyObject;

    let Ok(ptr) = window.ns_window() else {
        return;
    };
    if ptr.is_null() {
        return;
    }
    unsafe {
        let win: &AnyObject = &*(ptr as *const AnyObject);
        let level: i64 = if on_top { 25 } else { 0 }; // NSStatusWindowLevel / NSNormalWindowLevel
        let _: () = msg_send![win, setLevel: level];
        let behavior: u64 = if on_top {
            (1 << 0) | (1 << 8) // CanJoinAllSpaces | FullScreenAuxiliary
        } else {
            0
        };
        let _: () = msg_send![win, setCollectionBehavior: behavior];
    }
}

#[cfg(target_os = "windows")]
pub fn spawn_topmost_watcher(app: AppHandle) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindow, GetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE,
        GW_HWNDPREV, HWND_TOPMOST, SET_WINDOW_POS_FLAGS, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        WS_EX_TOPMOST,
    };

    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(1));

        // 仅在置顶开启时看护
        let on_top = app
            .try_state::<crate::config::Store>()
            .map(|s| s.get().always_on_top)
            .unwrap_or(false);
        if !on_top {
            continue;
        }
        let Some(w) = app.get_webview_window("pet") else {
            continue;
        };
        let Ok(h) = w.hwnd() else {
            continue;
        };
        let hwnd = HWND(h.0);

        unsafe {
            let fg = GetForegroundWindow();
            if fg.0.is_null() || fg.0 == hwnd.0 {
                continue;
            }
            // 自己不在 topmost band → 直接重设
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let topmost = WS_EX_TOPMOST.0 as isize;
            if ex & topmost == 0 || !window_is_above(fg, hwnd) {
                let flags: SET_WINDOW_POS_FLAGS = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;
                let _ = SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, flags);
            }
        }
    });

    /// 从前台窗口沿 Z 序向上走，若先遇到我们的窗口 → 我们在前台之上；
    /// 若先遇到非 topmost 窗口 → 越出 topmost band，视为被压住
    unsafe fn window_is_above(fg: HWND, hwnd: HWND) -> bool {
        let mut cur = match GetWindow(fg, GW_HWNDPREV) {
            Ok(h) => h,
            Err(_) => return false,
        };
        let topmost = WS_EX_TOPMOST.0 as isize;
        for _ in 0..64 {
            if cur.0.is_null() {
                return false;
            }
            if cur.0 == hwnd.0 {
                return true;
            }
            let ex = GetWindowLongPtrW(cur, GWL_EXSTYLE);
            if ex & topmost == 0 {
                return false;
            }
            cur = match GetWindow(cur, GW_HWNDPREV) {
                Ok(h) => h,
                Err(_) => return false,
            };
        }
        false
    }
}

#[cfg(not(target_os = "windows"))]
pub fn spawn_topmost_watcher(_app: AppHandle) {}
