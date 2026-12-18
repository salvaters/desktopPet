//! 全局键盘/鼠标感知（轮询方案，无需任何系统权限）。
//!
//! - 键盘：双平台以 60Hz 轮询键状态（mac `CGEventSourceKeyState` /
//!   win `GetAsyncKeyState`），做边沿检测后逐键 emit `pet:key-event`，
//!   键名统一为 Web KeyboardEvent code 词汇（KeyA / ShiftLeft / Space…）
//! - 聚合"正在打字"事件（节流）emit `pet:key`
//! - 鼠标：~30Hz emit `pet:mouse`（坐标归一化为逻辑像素）+ 左键边沿 `pet:mouse-btn`
//!
//! 打字/点击检测精度为轮询周期级（16-33ms），对宠物反应动画足够。

use serde_json::json;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const POLL_TICK: Duration = Duration::from_millis(16); // 键盘 60Hz
const MOUSE_EVERY_TICKS: u32 = 2; // 鼠标 ~30Hz
const KEY_EVERY: Duration = Duration::from_millis(400); // 聚合打字事件节流
/// 判定"正在打字"：距上次键盘按下小于该秒数
const TYPING_WINDOW_SECS: f64 = 0.5;

// ---------- 平台抽象 ----------

#[cfg(target_os = "macos")]
mod platform {
    #[repr(C)]
    #[derive(Default)]
    struct CGPoint {
        x: f64,
        y: f64,
    }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state_id: u32, event_type: u32) -> f64;
        fn CGEventSourceKeyState(state_id: u32, key_code: u16) -> bool;
        fn CGEventSourceButtonState(state_id: u32, button: u32) -> bool;
        fn CGEventCreate(source: *const std::ffi::c_void) -> *const std::ffi::c_void;
        fn CGEventGetLocation(event: *const std::ffi::c_void) -> CGPoint;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(cf: *const std::ffi::c_void);
    }

    const HID_SYSTEM: u32 = 1; // kCGEventSourceStateHIDSystemState
    const KEY_DOWN: u32 = 10; // kCGEventKeyDown

    pub fn typing_now() -> bool {
        let since = unsafe { CGEventSourceSecondsSinceLastEventType(HID_SYSTEM, KEY_DOWN) };
        since < super::TYPING_WINDOW_SECS
    }

    /// button: 0 = 左键, 1 = 右键
    pub fn button_down(button: u32) -> bool {
        unsafe { CGEventSourceButtonState(HID_SYSTEM, button) }
    }

    /// 返回逻辑坐标（点），与 Tauri 的逻辑像素体系一致
    pub fn mouse_pos() -> (f64, f64) {
        unsafe {
            let ev = CGEventCreate(std::ptr::null());
            if ev.is_null() {
                return (0.0, 0.0);
            }
            let p = CGEventGetLocation(ev);
            CFRelease(ev);
            (p.x, p.y)
        }
    }

    /// 扫描全部 keycode 状态，返回 (web code 名, 是否按下) 的边沿列表
    pub fn scan_keys(mask: &mut [bool; 256]) -> Vec<(&'static str, bool)> {
        let mut edges = Vec::new();
        for kc in 0..256u16 {
            let idx = kc as usize;
            let down = unsafe { CGEventSourceKeyState(HID_SYSTEM, kc) };
            if down != mask[idx] {
                mask[idx] = down;
                if let Some(name) = key_name(kc) {
                    edges.push((name, down));
                }
            }
        }
        edges
    }

    /// macOS keycode → Web KeyboardEvent code（ANSI US 布局的常用子集）
    fn key_name(kc: u16) -> Option<&'static str> {
        Some(match kc {
            0x00 => "KeyA",
            0x01 => "KeyS",
            0x02 => "KeyD",
            0x03 => "KeyF",
            0x04 => "KeyH",
            0x05 => "KeyG",
            0x06 => "KeyZ",
            0x07 => "KeyX",
            0x08 => "KeyC",
            0x09 => "KeyV",
            0x0A => "Backquote", // ISO Section
            0x0B => "KeyB",
            0x0C => "KeyQ",
            0x0D => "KeyW",
            0x0E => "KeyE",
            0x0F => "KeyR",
            0x10 => "KeyY",
            0x11 => "KeyT",
            0x12 => "Digit1",
            0x13 => "Digit2",
            0x14 => "Digit3",
            0x15 => "Digit4",
            0x16 => "Digit6",
            0x17 => "Digit5",
            0x18 => "Equal",
            0x19 => "Digit9",
            0x1A => "Digit7",
            0x1B => "Minus",
            0x1C => "Digit8",
            0x1D => "Digit0",
            0x1E => "BracketRight",
            0x1F => "KeyO",
            0x20 => "KeyU",
            0x21 => "BracketLeft",
            0x22 => "KeyI",
            0x23 => "KeyP",
            0x24 => "Enter",
            0x25 => "KeyL",
            0x26 => "KeyJ",
            0x27 => "Quote",
            0x28 => "KeyK",
            0x29 => "Backslash",
            0x2A => "Backspace",
            0x2B => "Comma",
            0x2C => "Slash",
            0x2D => "KeyN",
            0x2E => "KeyM",
            0x2F => "Period",
            0x30 => "Tab",
            0x31 => "Space",
            0x32 => "Backquote",
            0x35 => "Escape",
            0x36 => "MetaRight",   // Right Command
            0x37 => "MetaLeft",    // Command
            0x38 => "ShiftLeft",
            0x39 => "CapsLock",
            0x3A => "AltLeft",     // Option
            0x3B => "ControlLeft",
            0x3C => "ShiftRight",
            0x3D => "AltRight",
            0x3E => "ControlRight",
            0x3F => "Fn",
            0x60 => "F5",
            0x61 => "F6",
            0x62 => "F7",
            0x63 => "F3",
            0x64 => "F8",
            0x65 => "F9",
            0x67 => "F11",
            0x69 => "F13",
            0x6B => "F14",
            0x6D => "F10",
            0x6F => "F12",
            0x71 => "F15",
            0x72 => "Insert", // Help
            0x73 => "Home",
            0x74 => "PageUp",
            0x75 => "Delete",
            0x76 => "F4",
            0x77 => "End",
            0x78 => "F2",
            0x79 => "PageDown",
            0x7A => "F1",
            0x7B => "ArrowLeft",
            0x7C => "ArrowRight",
            0x7D => "ArrowDown",
            0x7E => "ArrowUp",
            _ => return None,
        })
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::System::SystemInformation::GetTickCount64;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, GetLastInputInfo, LASTINPUTINFO,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    pub fn typing_now() -> bool {
        false // Windows 用边沿检测，见 scan_keys
    }

    /// button: 0 = 左键, 1 = 右键
    pub fn button_down(button: u32) -> bool {
        let vk = match button {
            0 => 0x01, // VK_LBUTTON
            _ => 0x02, // VK_RBUTTON
        };
        let state = unsafe { GetAsyncKeyState(vk) };
        (state & 0x8000u16 as i16) != 0
    }

    /// 返回物理像素坐标（与 GetCursorPos 一致，调用方负责按 DPI 缩放）
    pub fn mouse_pos() -> (f64, f64) {
        unsafe {
            let mut p = POINT::default();
            let _ = GetCursorPos(&mut p);
            (p.x as f64, p.y as f64)
        }
    }

    /// 扫描 VK 状态（跳过鼠标键 0x01-0x06 与修饰键泛码 0x10-0x12，用左右细分码）
    pub fn scan_keys(mask: &mut [bool; 256]) -> Vec<(&'static str, bool)> {
        let mut edges = Vec::new();
        for vk in 0x08..0xFFu32 {
            let idx = vk as usize;
            let state = unsafe { GetAsyncKeyState(vk as i32) };
            let down = (state & 0x8000u16 as i16) != 0;
            if down != mask[idx] {
                mask[idx] = down;
                if let Some(name) = key_name(vk) {
                    edges.push((name, down));
                }
            }
        }
        edges
    }

    /// Windows VK → Web KeyboardEvent code
    fn key_name(vk: u32) -> Option<&'static str> {
        Some(match vk {
            0x08 => "Backspace",
            0x09 => "Tab",
            0x0D => "Enter",
            0x13 => "Pause",
            0x14 => "CapsLock",
            0x1B => "Escape",
            0x20 => "Space",
            0x21 => "PageUp",
            0x22 => "PageDown",
            0x23 => "End",
            0x24 => "Home",
            0x25 => "ArrowLeft",
            0x26 => "ArrowUp",
            0x27 => "ArrowRight",
            0x28 => "ArrowDown",
            0x2D => "Insert",
            0x2E => "Delete",
            0x30..=0x39 => Digit(vk - 0x30),
            0x41..=0x5A => Letter(vk - 0x41),
            0x5B => "MetaLeft",
            0x5C => "MetaRight",
            0x5D => "ContextMenu",
            0x60..=0x69 => Numpad(vk - 0x60),
            0x70..=0x7B => FKey(vk - 0x70),
            0xA0 => "ShiftLeft",
            0xA1 => "ShiftRight",
            0xA2 => "ControlLeft",
            0xA3 => "ControlRight",
            0xA4 => "AltLeft",
            0xA5 => "AltRight",
            0xBA => "Semicolon",
            0xBB => "Equal",
            0xBC => "Comma",
            0xBD => "Minus",
            0xBE => "Period",
            0xBF => "Slash",
            0xC0 => "Backquote",
            0xDB => "BracketLeft",
            0xDC => "Backslash",
            0xDD => "BracketRight",
            0xDE => "Quote",
            _ => return None,
        })
    }

    // 辅助构造（在 match 里调用）
    fn Digit(d: u32) -> &'static str {
        const NAMES: [&str; 10] = ["Digit0", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9"];
        NAMES[d as usize]
    }
    fn Letter(l: u32) -> &'static str {
        const NAMES: [&str; 26] = ["KeyA", "KeyB", "KeyC", "KeyD", "KeyE", "KeyF", "KeyG", "KeyH", "KeyI", "KeyJ", "KeyK", "KeyL", "KeyM", "KeyN", "KeyO", "KeyP", "KeyQ", "KeyR", "KeyS", "KeyT", "KeyU", "KeyV", "KeyW", "KeyX", "KeyY", "KeyZ"];
        NAMES[l as usize]
    }
    fn Numpad(d: u32) -> &'static str {
        const NAMES: [&str; 10] = ["Numpad0", "Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9"];
        NAMES[d as usize]
    }
    fn FKey(n: u32) -> &'static str {
        const NAMES: [&str; 12] = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"];
        NAMES[n as usize]
    }

    #[allow(dead_code)]
    pub fn seconds_since_any_input() -> f64 {
        unsafe {
            let mut info = LASTINPUTINFO {
                cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
                dwTime: 0,
            };
            if !GetLastInputInfo(&mut info).as_bool() {
                return 0.0;
            }
            (GetTickCount64().saturating_sub(info.dwTime as u64)) as f64 / 1000.0
        }
    }
}

// ---------- 轮询线程 ----------

fn emit_mouse(app: &AppHandle, x: f64, y: f64) {
    // macOS 坐标已是逻辑点；Windows 是物理像素，按窗口 DPI 缩放为逻辑坐标
    let (x, y) = if cfg!(target_os = "macos") {
        (x, y)
    } else {
        let scale = app
            .get_webview_window("pet")
            .and_then(|w| w.scale_factor().ok())
            .unwrap_or(1.0);
        (x / scale, y / scale)
    };
    let _ = app.emit("pet:mouse", json!({ "x": x, "y": y }));
}

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        let mut key_mask = [false; 256];
        let mut tick: u32 = 0;
        let mut last_mouse_emit = Instant::now() - Duration::from_secs(1);
        let mut last_key_emit = Instant::now() - KEY_EVERY;
        let mut was_left_down = false;
        let mut was_right_down = false;

        loop {
            tick = tick.wrapping_add(1);

            // ---- 逐键边沿检测（60Hz）----
            let mut had_press = false;
            for (code, down) in platform::scan_keys(&mut key_mask) {
                if down {
                    had_press = true;
                    crate::sound::press(&app);
                } else {
                    crate::sound::release(&app);
                }
                let _ = app.emit("pet:key-event", json!({ "code": code, "down": down }));
                crate::plugin::send(
                    &app,
                    crate::plugin::PluginEvent::Key { code: code.to_string(), down },
                );
            }
            if had_press && last_key_emit.elapsed() >= KEY_EVERY {
                last_key_emit = Instant::now();
                let _ = app.emit("pet:key", json!({ "key": "any" }));
            }

            // ---- 鼠标位置（每 2 tick ≈ 32ms ≈ 30Hz）----
            if tick % MOUSE_EVERY_TICKS == 0 {
                last_mouse_emit = Instant::now();
                let (x, y) = platform::mouse_pos();
                emit_mouse(&app, x, y);
            }

            // ---- 左/右键按下/释放（边沿检测；右键供 BongoCat 模型鼠标手参数用）----
            let left = platform::button_down(0);
            if left != was_left_down {
                was_left_down = left;
                let _ = app.emit("pet:mouse-btn", json!({ "pressed": left, "button": "Left" }));
            }
            let right = platform::button_down(1);
            if right != was_right_down {
                was_right_down = right;
                let _ = app.emit("pet:mouse-btn", json!({ "pressed": right, "button": "Right" }));
            }

            std::thread::sleep(POLL_TICK);
        }
    });
}
