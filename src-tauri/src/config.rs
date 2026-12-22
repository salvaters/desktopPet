//! 配置持久化：config.json + window-state.json。
//!
//! 参照 BongoCat 的写入安全模板：临时文件 → flush → 原子替换 → 读回验证；
//! schema_version 严格拒绝非当前版本；deny_unknown_fields 拒绝脏字段。

use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    io::Write,
    path::PathBuf,
    sync::Mutex,
};
use tauri::{AppHandle, Manager};

pub const SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct AppConfig {
    pub schema_version: u32,
    /// 当前模型 id："builtin:hiyori" 或已安装模型的目录名
    pub active_model: String,
    pub always_on_top: bool,
    /// 穿透总开关：false = 宠物永远可交互（关闭"其他区域穿透"逻辑不影响）
    pub click_through: bool,
    /// [已废弃] 保留字段以兼容旧配置文件（deny_unknown_fields 会拒绝未知键）；
    /// 模型大小固定为窗口高度自适应，不再提供设置
    pub scale: f64,
    /// 悬停隐藏（M7 实现行为，先落配置）
    pub hover_hide: bool,
    pub hover_hide_delay_secs: u32,
    /// 按住该修饰键时：穿透临时关闭、悬停隐藏暂停（逃逸死锁用）。
    /// "none" | "ShiftLeft" | "ShiftRight" | "ControlLeft" | "ControlRight" | "AltLeft" | "MetaLeft"
    pub hold_modifier: String,
    /// 按键音效
    pub sound_enabled: bool,
    pub sound_volume: f64,
    /// [已废弃] 保留字段以兼容旧配置文件；输入法徽章功能已移除
    pub input_source_enabled: bool,
    /// 番茄钟参数（分钟）
    pub pomodoro_work_min: u32,
    pub pomodoro_break_min: u32,
    /// 界面语言："zh-CN" | "en-US"
    pub language: String,
    /// 手柄输入
    pub gamepad_enabled: bool,
    /// 插件开关（id → enabled；缺省条目用插件默认值）
    pub plugin_states: std::collections::HashMap<String, bool>,
    /// 上下班作息
    pub work_enabled: bool,
    /// 上班时间 "HH:MM"
    pub work_start: String,
    /// 下班时间 "HH:MM"
    pub work_end: String,
    /// 工作日：1=周一 … 7=周日
    pub work_days: Vec<u8>,
    /// 提前提醒（分钟）：上班前 / 下班前各提前多少分钟提醒（0 = 不提醒）
    pub work_remind_early_min: u32,
    /// 微信消息提醒（监听系统通知）
    pub wechat_notify_enabled: bool,
    /// HUD 显示 AI 用量徽章（5 小时窗口 + 月度总量，Kimi For Coding）
    pub ai_usage_enabled: bool,
    /// 桌宠昵称（用于提示消息前缀、窗口标题、托盘提示）
    pub pet_name: String,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            active_model: "builtin:hiyori".into(),
            always_on_top: true,
            click_through: true,
            scale: 1.0,
            hover_hide: false,
            hover_hide_delay_secs: 10,
            hold_modifier: "ShiftLeft".into(),
            sound_enabled: false,
            sound_volume: 0.6,
            input_source_enabled: false,
            pomodoro_work_min: 25,
            pomodoro_break_min: 5,
            language: "zh-CN".into(),
            gamepad_enabled: false,
            plugin_states: Default::default(),
            work_enabled: false,
            work_start: "09:00".into(),
            work_end: "18:00".into(),
            work_days: vec![1, 2, 3, 4, 5],
            work_remind_early_min: 10,
            wechat_notify_enabled: false,
            ai_usage_enabled: false,
            pet_name: "桌宠".into(),
        }
    }
}

pub struct Store {
    path: PathBuf,
    inner: Mutex<AppConfig>,
}

impl Store {
    pub fn load(app: &AppHandle) -> Result<Self, String> {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("无法定位数据目录: {e}"))?;
        fs::create_dir_all(&dir).map_err(|e| format!("创建数据目录失败: {e}"))?;
        let path = dir.join("config.json");

        let cfg = match fs::read_to_string(&path) {
            Ok(text) => match serde_json::from_str::<AppConfig>(&text) {
                Ok(c) if c.schema_version == SCHEMA_VERSION => c,
                _ => {
                    // 损坏或旧版 schema：改名留档，回退默认
                    let _ = fs::rename(&path, dir.join("config.corrupt.json"));
                    AppConfig::default()
                }
            },
            Err(_) => AppConfig::default(),
        };

        let store = Self {
            path,
            inner: Mutex::new(cfg),
        };
        store.persist_locked()?; // 保证文件存在且合法
        Ok(store)
    }

    pub fn get(&self) -> AppConfig {
        self.inner.lock().unwrap().clone()
    }

    pub fn update<F: FnOnce(&mut AppConfig)>(&self, f: F) -> Result<AppConfig, String> {
        let mut cfg = self.inner.lock().unwrap();
        f(&mut cfg);
        write_atomic(&self.path, &*cfg)?;
        Ok(cfg.clone())
    }

    fn persist_locked(&self) -> Result<(), String> {
        write_atomic(&self.path, &self.get())
    }
}

fn write_atomic(path: &PathBuf, cfg: &AppConfig) -> Result<(), String> {
    let tmp = path.with_extension("json.tmp");
    let json =
        serde_json::to_string_pretty(cfg).map_err(|e| format!("配置序列化失败: {e}"))?;

    let mut f = File::create(&tmp).map_err(|e| format!("创建临时文件失败: {e}"))?;
    f.write_all(json.as_bytes())
        .and_then(|_| f.flush())
        .and_then(|_| f.sync_all())
        .map_err(|e| format!("写入配置失败: {e}"))?;

    fs::rename(&tmp, path).map_err(|e| format!("替换配置失败: {e}"))?;

    // 读回验证：写成功了但读出来是坏的，宁可当场报错
    let back = fs::read_to_string(path).map_err(|e| format!("配置读回失败: {e}"))?;
    serde_json::from_str::<AppConfig>(&back).map_err(|e| format!("配置读回校验失败: {e}"))?;
    Ok(())
}

// ---------- 窗口状态 ----------

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct WindowState {
    /// 逻辑坐标（跨 DPI 稳定）
    pub x: f64,
    pub y: f64,
}

pub fn window_state_path(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_data_dir().ok()?.join("window-state.json"))
}

pub fn load_window_state(app: &AppHandle) -> Option<WindowState> {
    let path = window_state_path(app)?;
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn save_window_state(app: &AppHandle, state: WindowState) -> Result<(), String> {
    let path = window_state_path(app).ok_or("无法定位数据目录")?;
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(&state).map_err(|e| e.to_string())?;
    fs::write(&tmp, json).map_err(|e| format!("写入窗口状态失败: {e}"))?;
    fs::rename(&tmp, &path).map_err(|e| format!("替换窗口状态失败: {e}"))?;
    Ok(())
}
