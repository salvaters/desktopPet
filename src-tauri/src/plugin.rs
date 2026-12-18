//! 内置插件系统（trait 式，编译期内置——M12 评估结论：进程外插件 SDK 对
//! 单人项目维护成本远大于收益，先立此轻量扩展点，需要时再升级）。
//!
//! 插件实现 `PetPlugin` trait，注册进 host 线程；事件（按键边沿/前台应用变化）
//! 与 1s tick 由 host 分发。开关持久化在 config.plugin_states（缺省用插件默认值）。
//! HUD 通知约定：emit `pet:plugin-hud` { textKey, durationMs }，文案由前端 i18n。

use serde_json::json;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

pub struct Ctx<'a> {
    pub app: &'a AppHandle,
}

pub trait PetPlugin: Send {
    /// 唯一 id（配置持久化键）
    fn id(&self) -> &'static str;
    /// 配置里没有记录时的默认开关
    fn default_enabled(&self) -> bool {
        false
    }
    fn on_start(&mut self, _ctx: &Ctx) {}
    fn on_key(&mut self, _ctx: &Ctx, _code: &str, _down: bool) {}
    fn on_app_changed(&mut self, _ctx: &Ctx, _name: &str, _bundle_id: &str) {}
    /// 每秒一次
    fn on_tick(&mut self, _ctx: &Ctx) {}
}

#[derive(Clone)]
pub enum PluginEvent {
    Key { code: String, down: bool },
    AppChanged { name: String, bundle_id: String },
}

pub struct PluginHostHandle(pub Sender<PluginEvent>);

/// (id, default_enabled) 元数据表
pub fn plugin_metas() -> &'static [(&'static str, bool)] {
    &[("typing-stats", true), ("hourly-reminder", false)]
}

fn default_of(id: &str) -> bool {
    plugin_metas()
        .iter()
        .find(|(i, _)| *i == id)
        .map(|(_, d)| *d)
        .unwrap_or(false)
}

pub fn send(app: &AppHandle, ev: PluginEvent) {
    if let Some(h) = app.try_state::<PluginHostHandle>() {
        let _ = h.0.send(ev);
    }
}

pub fn init(app: &AppHandle) {
    let (tx, rx) = channel::<PluginEvent>();
    app.manage(PluginHostHandle(tx));
    let h = app.clone();
    std::thread::spawn(move || host(h, rx));
}

fn enabled_for(app: &AppHandle, id: &str) -> bool {
    app.try_state::<crate::config::Store>()
        .map(|s| s.get().plugin_states.get(id).copied().unwrap_or_else(|| default_of(id)))
        .unwrap_or_else(|| default_of(id))
}

fn host(app: AppHandle, rx: Receiver<PluginEvent>) {
    let mut plugins: Vec<Box<dyn PetPlugin>> =
        vec![Box::new(TypingStats::default()), Box::new(HourlyReminder::default())];
    {
        let ctx = Ctx { app: &app };
        for p in plugins.iter_mut() {
            p.on_start(&ctx);
        }
    }
    log::info!("[plugins] {} 个内置插件已注册", plugins.len());

    let mut last_tick = Instant::now();
    loop {
        match rx.recv_timeout(Duration::from_millis(250)) {
            Ok(PluginEvent::Key { code, down }) => {
                let ctx = Ctx { app: &app };
                for p in plugins.iter_mut() {
                    if enabled_for(&app, p.id()) {
                        p.on_key(&ctx, &code, down);
                    }
                }
            }
            Ok(PluginEvent::AppChanged { name, bundle_id }) => {
                let ctx = Ctx { app: &app };
                for p in plugins.iter_mut() {
                    if enabled_for(&app, p.id()) {
                        p.on_app_changed(&ctx, &name, &bundle_id);
                    }
                }
            }
            Err(_) => {} // 超时 → 走 tick
        }

        if last_tick.elapsed() >= Duration::from_secs(1) {
            last_tick = Instant::now();
            let ctx = Ctx { app: &app };
            for p in plugins.iter_mut() {
                if enabled_for(&app, p.id()) {
                    p.on_tick(&ctx);
                }
            }
        }
    }
}

// ---------- 内置插件 1：会话按键统计 ----------

#[derive(Default)]
pub struct TypingStats {
    count: u64,
    last_emit: Option<Instant>,
}

impl PetPlugin for TypingStats {
    fn id(&self) -> &'static str {
        "typing-stats"
    }
    fn default_enabled(&self) -> bool {
        true
    }
    fn on_key(&mut self, ctx: &Ctx, _code: &str, down: bool) {
        if !down {
            return;
        }
        self.count += 1;
        if self.count % 10 == 0 {
            let _ = ctx.app.emit("pet:typing-stats", json!({ "count": self.count }));
            self.last_emit = Some(Instant::now());
        }
    }
    fn on_tick(&mut self, ctx: &Ctx) {
        let due = self
            .last_emit
            .map(|t| t.elapsed() >= Duration::from_secs(30))
            .unwrap_or(true);
        if self.count > 0 && due {
            self.last_emit = Some(Instant::now());
            let _ = ctx.app.emit("pet:typing-stats", json!({ "count": self.count }));
        }
    }
}

// ---------- 内置插件 2：久坐提醒 ----------

pub struct HourlyReminder {
    active_secs: u64,
    last_shown: Option<Instant>,
}

impl Default for HourlyReminder {
    fn default() -> Self {
        Self { active_secs: 0, last_shown: None }
    }
}

impl PetPlugin for HourlyReminder {
    fn id(&self) -> &'static str {
        "hourly-reminder"
    }
    fn on_tick(&mut self, ctx: &Ctx) {
        // 默认 45 分钟提醒一次；PET_DEV_REMINDER_SECS 覆盖（自动化验证用）
        let interval: u64 = std::env::var("PET_DEV_REMINDER_SECS")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(45 * 60);
        self.active_secs += 1;
        let cooling = self.last_shown.map(|t| t.elapsed() < Duration::from_secs(60)).unwrap_or(false);
        if self.active_secs >= interval && !cooling {
            self.active_secs = 0;
            self.last_shown = Some(Instant::now());
            let _ = ctx
                .app
                .emit("pet:plugin-hud", json!({ "textKey": "takeBreak", "durationMs": 20000 }));
        }
    }
}
