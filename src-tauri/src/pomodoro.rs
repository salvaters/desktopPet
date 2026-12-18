//! 番茄钟：独立线程状态机（专注 ↔ 休息循环），每秒 emit `pet:pomodoro`。
//!
//! 运行状态不持久化（会话级）；参数（专注/休息分钟数）走 config。

use serde_json::json;
use std::sync::mpsc::{channel, Sender};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

pub enum PomMsg {
    Start { work_min: u32, break_min: u32 },
    Stop,
}

pub struct PomodoroHandle(pub Sender<PomMsg>);

pub fn init(app: &AppHandle) {
    let (tx, rx) = channel::<PomMsg>();
    let emit_app = app.clone();
    std::thread::spawn(move || {
        #[derive(Clone, Copy, PartialEq)]
        enum Phase {
            Idle,
            Work(u32),  // 剩余秒
            Break(u32),
        }
        let mut phase = Phase::Idle;
        let (mut work_min, mut break_min) = (25u32, 5u32);

        loop {
            // 命令（非阻塞收，1s 超时当节拍）
            match rx.recv_timeout(Duration::from_secs(1)) {
                Ok(PomMsg::Start { work_min: w, break_min: b }) => {
                    work_min = w.clamp(1, 120);
                    break_min = b.clamp(1, 60);
                    phase = Phase::Work(work_min * 60);
                    let _ = emit_app.emit(
                        "pet:pomodoro",
                        json!({ "phase": "work", "remaining": work_min * 60 }),
                    );
                }
                Ok(PomMsg::Stop) => {
                    phase = Phase::Idle;
                    let _ = emit_app.emit("pet:pomodoro", json!({ "phase": "idle" }));
                }
                Err(_) => {} // 超时 → 走 tick
            }

            let remaining = match phase {
                Phase::Idle => continue,
                Phase::Work(r) => r,
                Phase::Break(r) => r,
            };
            std::thread::sleep(Duration::from_secs(1));
            let next = remaining.saturating_sub(1);

            phase = match (phase, next) {
                (Phase::Work(_), 0) => {
                    let _ = emit_app.emit(
                        "pet:pomodoro",
                        json!({ "phase": "break", "remaining": break_min * 60 }),
                    );
                    Phase::Break(break_min * 60)
                }
                (Phase::Break(_), 0) => {
                    let _ = emit_app.emit(
                        "pet:pomodoro",
                        json!({ "phase": "work", "remaining": work_min * 60 }),
                    );
                    Phase::Work(work_min * 60)
                }
                (Phase::Work(_), _) => {
                    let _ = emit_app.emit(
                        "pet:pomodoro",
                        json!({ "phase": "work", "remaining": next }),
                    );
                    Phase::Work(next)
                }
                (Phase::Break(_), _) => {
                    let _ = emit_app.emit(
                        "pet:pomodoro",
                        json!({ "phase": "break", "remaining": next }),
                    );
                    Phase::Break(next)
                }
                (Phase::Idle, _) => unreachable!(),
            };
        }
    });
    app.manage(PomodoroHandle(tx));
}

pub fn start(app: &AppHandle, work_min: u32, break_min: u32) {
    if let Some(h) = app.try_state::<PomodoroHandle>() {
        let _ = h.0.send(PomMsg::Start { work_min, break_min });
    }
}

pub fn stop(app: &AppHandle) {
    if let Some(h) = app.try_state::<PomodoroHandle>() {
        let _ = h.0.send(PomMsg::Stop);
    }
}

#[tauri::command]
pub fn pomodoro_start(app: AppHandle, work_min: u32, break_min: u32) {
    start(&app, work_min, break_min);
}

#[tauri::command]
pub fn pomodoro_stop(app: AppHandle) {
    stop(&app);
}
