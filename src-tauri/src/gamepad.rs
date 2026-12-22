//! 手柄输入（gilrs）：十字键左/西按钮 → 左爪，十字键右/东按钮 → 右爪。
//! 以合成键码 PadLeft/PadRight 走同一 pet:key-event 通道，宠物反应与键盘一致。

use gilrs::ev::EventType;
use gilrs::{Button, Gilrs};
use serde_json::json;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        let mut gilrs = match Gilrs::new() {
            Ok(g) => g,
            Err(e) => {
                log::warn!("[gamepad] 初始化失败（无手柄不影响其他功能）: {e}");
                return;
            }
        };
        log::info!("[gamepad] listening");

        loop {
            while let Some(ev) = gilrs.next_event() {
                let (button, down) = match ev.event {
                    EventType::ButtonPressed(b, _) => (b, true),
                    EventType::ButtonReleased(b, _) => (b, false),
                    _ => continue,
                };
                let code = match button {
                    // 方向键左半 + 西键(X/□) + 南键(A/✕) → 左爪
                    Button::DPadLeft | Button::DPadUp | Button::West | Button::South => "PadLeft",
                    // 方向键右半 + 东键(B/○) → 右爪
                    Button::DPadRight | Button::DPadDown | Button::East => "PadRight",
                    _ => continue,
                };
                if down {
                    crate::sound::press(&app);
                }
                let enabled = app
                    .try_state::<crate::config::Store>()
                    .map(|s| s.get().gamepad_enabled)
                    .unwrap_or(false);
                if enabled {
                    let _ = app.emit("pet:key-event", json!({ "code": code, "down": down }));
                    crate::plugin::send(
                        &app,
                        crate::plugin::PluginEvent::Key { code: code.to_string(), down },
                    );
                }
                gilrs.update(&ev); // 维护手柄状态缓存
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    });
}
