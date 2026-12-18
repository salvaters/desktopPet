//! 输入法状态显示：每 2s 采集当前输入源，emit `pet:input-source`。
//!
//! macOS 的 TIS API 在新版系统上有主线程 dispatch 断言（rdev 崩溃同款），
//! 所以采集统一通过 `run_on_main_thread` 投递到主线程执行。
//! Windows 无此约束，直接在轮询线程采集前台线程的键盘布局。

use serde_json::json;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const POLL_EVERY: Duration = Duration::from_secs(2);

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(POLL_EVERY);

            #[cfg(target_os = "macos")]
            {
                // TIS 必须主线程：闭包内采集并 emit
                let h = app.clone();
                let _ = app.run_on_main_thread(move || {
                    if let Some(name) = current_input_source_name() {
                        let _ = h.emit("pet:input-source", json!({ "name": name }));
                    }
                });
            }

            #[cfg(target_os = "windows")]
            {
                if let Some(label) = current_input_source_label() {
                    let _ = app.emit("pet:input-source", json!({ "name": label }));
                }
            }

            #[cfg(not(any(target_os = "macos", target_os = "windows")))]
            {
                let _ = &app;
            }
        }
    });
}

#[cfg(target_os = "macos")]
fn current_input_source_name() -> Option<String> {
    use objc2::runtime::AnyObject;

    #[link(name = "Carbon", kind = "framework")]
    extern "C" {
        fn TISCopyCurrentKeyboardInputSource() -> *mut AnyObject;
        fn TISGetInputSourceProperty(
            source: *mut AnyObject,
            property_key: *const AnyObject,
        ) -> *mut AnyObject;
        static kTISPropertyLocalizedName: AnyObject;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(cf: *const std::ffi::c_void);
        fn CFStringGetCString(
            cf_str: *const AnyObject,
            buffer: *mut i8,
            buffer_size: isize,
            encoding: u32,
        ) -> bool;
    }

    const K_CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;

    unsafe {
        let src = TISCopyCurrentKeyboardInputSource();
        if src.is_null() {
            return None;
        }
        // kTISPropertyLocalizedName 是 extern 存放的 CFStringRef（指针变量），
        // 必须解引用取出指针值再传参，否则 TIS 拿到的是指针的地址 → objc 崩溃
        let key_cf: *const AnyObject = *(&raw const kTISPropertyLocalizedName).cast::<*const AnyObject>();
        let name_cf = TISGetInputSourceProperty(src, key_cf);
        let mut buf = [0i8; 128];
        let name = if !name_cf.is_null()
            && CFStringGetCString(name_cf, buf.as_mut_ptr(), buf.len() as isize, K_CF_STRING_ENCODING_UTF8)
        {
            // C 字符串 → Rust（到首个 NUL）
            let bytes: Vec<u8> = buf
                .iter()
                .take_while(|&&c| c != 0)
                .map(|&c| c as u8)
                .collect();
            String::from_utf8(bytes).ok()
        } else {
            None
        };
        CFRelease(src as *const std::ffi::c_void);
        name.filter(|s| !s.is_empty())
    }
}

#[cfg(target_os = "windows")]
fn current_input_source_label() -> Option<String> {
    use windows::Win32::UI::Input::KeyboardAndMouse::GetKeyboardLayout;
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

    unsafe {
        let fg = GetForegroundWindow();
        if fg.0.is_null() {
            return None;
        }
        let mut pid = 0u32;
        let tid = GetWindowThreadProcessId(fg, &mut pid);
        let hkl = GetKeyboardLayout(tid);
        // HKL 低 16 位 = 语言 ID，取主语言（低 10 位）
        let primary = (hkl.0 as usize & 0x3FF) as u32;
        Some(match primary {
            0x004 => "中".into(), // Chinese
            0x009 => "EN".into(), // English
            0x011 => "日".into(), // Japanese
            0x012 => "한".into(), // Korean
            other => format!("{other:03X}"),
        })
    }
}
