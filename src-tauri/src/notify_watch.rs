//! 系统通知监听（微信消息提醒）。
//!
//! - macOS: 读取通知中心数据库 `~/Library/Group Containers/group.com.apple.usernoted/db2/db`
//!   （SQLite；需要「完全磁盘访问权限」）。轮询 `record` 表新增行，解析 NSKeyedArchiver plist，
//!   筛选出微信（com.tencent.xinWeChat）的通知。
//! - Windows: WinRT `UserNotificationListener`（首次会弹系统授权框），轮询当前通知列表。
//!
//! 事件：`pet:wechat` { title, body }

use serde_json::json;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

fn enabled(app: &AppHandle) -> bool {
    app.try_state::<crate::config::Store>()
        .map(|s| s.get().wechat_notify_enabled)
        .unwrap_or(false)
}

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        imp::run(app);
    });
}

// ======================================================================
// macOS：读通知中心数据库
// ======================================================================

#[cfg(target_os = "macos")]
mod imp {
    use super::*;
    use plist::Value;
    use std::io::Cursor;
    use std::path::PathBuf;

    fn db_path() -> PathBuf {
        let home = std::env::var("HOME").unwrap_or_default();
        PathBuf::from(home)
            .join("Library/Group Containers/group.com.apple.usernoted/db2/db")
    }

    /// 复制通知数据库（含 wal/shm）到临时目录并只读打开，避免锁表
    pub fn open_copy() -> Result<rusqlite::Connection, String> {
        let src = db_path();
        if !src.exists() {
            return Err("未找到系统通知数据库".into());
        }
        let tmp_dir = std::env::temp_dir().join("desktop-pet-notif");
        std::fs::create_dir_all(&tmp_dir).ok();
        let tmp = tmp_dir.join("db");
        std::fs::copy(&src, &tmp).map_err(|e| {
            format!("无法读取系统通知数据库（需在系统设置中授予「完全磁盘访问权限」）: {e}")
        })?;
        for suffix in ["-wal", "-shm"] {
            let s = PathBuf::from(format!("{}{}", src.display(), suffix));
            let d = PathBuf::from(format!("{}{}", tmp.display(), suffix));
            if s.exists() {
                let _ = std::fs::copy(&s, &d);
            } else {
                let _ = std::fs::remove_file(&d);
            }
        }
        rusqlite::Connection::open(&tmp).map_err(|e| e.to_string())
    }

    pub fn run(app: AppHandle) {
        let mut last_rec_id: Option<i64> = None;
        let mut warn_logged = false;
        loop {
            // 库很小（拷贝仅几毫秒），300ms 轮询让提醒接近实时
            std::thread::sleep(Duration::from_millis(300));
            if !enabled(&app) {
                last_rec_id = None;
                warn_logged = false;
                continue;
            }
            let conn = match open_copy() {
                Ok(c) => {
                    warn_logged = false;
                    c
                }
                Err(e) => {
                    if !warn_logged {
                        log::warn!("[notify] {e}");
                        warn_logged = true;
                        let _ = app.emit("pet:wechat-error", e.clone());
                    }
                    continue;
                }
            };
            // 首次成功读取：以当前最大 rec_id 为基线，不重放历史通知
            let baseline = match last_rec_id {
                Some(v) => v,
                None => {
                    let v = conn
                        .query_row("SELECT COALESCE(MAX(rec_id), 0) FROM record", [], |r| r.get(0))
                        .unwrap_or(0);
                    last_rec_id = Some(v);
                    let _ = app.emit("pet:wechat-access", json!({ "granted": true }));
                    continue;
                }
            };
            // record.app_id 是 app 表的外键（整数），必须 JOIN 出 bundle identifier 再匹配
            let Ok(mut stmt) = conn.prepare(
                "SELECT r.rec_id, a.identifier, r.data FROM record r \
                 JOIN app a ON a.app_id = r.app_id \
                 WHERE r.rec_id > ?1 ORDER BY r.rec_id ASC LIMIT 30",
            ) else {
                continue;
            };
            let Ok(rows) = stmt.query_map([baseline], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, String>(1).unwrap_or_default(),
                    row.get::<_, Vec<u8>>(2).unwrap_or_default(),
                ))
            }) else {
                continue;
            };
            let mut newest = baseline;
            for row in rows.flatten() {
                let (rec_id, app_id, data) = row;
                if rec_id > newest {
                    newest = rec_id;
                }
                let lower = app_id.to_lowercase();
                if !(lower.contains("xinwechat") || lower.contains("wechat")) {
                    continue;
                }
                if let Some((title, body)) = parse_notification(&data) {
                    if title.is_empty() && body.is_empty() {
                        continue;
                    }
                    let _ = app.emit("pet:wechat", json!({ "title": title, "body": body }));
                }
            }
            last_rec_id = Some(newest);
        }
    }

    // ---------- NSKeyedArchiver plist 解析 ----------

    #[derive(Debug, Clone)]
    enum AVal {
        Str(String),
        Arr(Vec<AVal>),
        Dict(Vec<(String, AVal)>),
        Other,
    }

    fn uid_of(v: &Value) -> Option<usize> {
        match v {
            Value::Uid(u) => Some(u.get() as usize),
            Value::Dictionary(d) if d.len() == 1 => d
                .get("CF$UID")
                .and_then(|x| x.as_unsigned_integer())
                .map(|x| x as usize),
            _ => None,
        }
    }

    fn resolve(obj: &Value, objects: &[Value], depth: u32) -> AVal {
        if depth > 24 {
            return AVal::Other;
        }
        match obj {
            Value::String(s) => {
                if s == "$null" {
                    AVal::Other
                } else {
                    AVal::Str(s.clone())
                }
            }
            Value::Uid(u) => {
                let idx = u.get() as usize;
                match objects.get(idx) {
                    Some(o) => resolve(o, objects, depth + 1),
                    None => AVal::Other,
                }
            }
            Value::Array(a) => AVal::Arr(
                a.iter()
                    .map(|x| resolve(x, objects, depth + 1))
                    .collect(),
            ),
            Value::Dictionary(d) => {
                // XML 形式的 UID：{ CF$UID: n }
                if d.len() == 1 {
                    if let Some(idx) = uid_of(obj) {
                        return match objects.get(idx) {
                            Some(o) => resolve(o, objects, depth + 1),
                            None => AVal::Other,
                        };
                    }
                }
                // NSKeyedArchiver 字典：NS.keys + NS.objects
                if let (Some(keys), Some(vals)) = (d.get("NS.keys"), d.get("NS.objects")) {
                    if let (Value::Array(ks), Value::Array(vs)) = (keys, vals) {
                        let mut out = Vec::new();
                        for (k, v) in ks.iter().zip(vs.iter()) {
                            if let AVal::Str(ks) = resolve(k, objects, depth + 1) {
                                out.push((ks, resolve(v, objects, depth + 1)));
                            }
                        }
                        return AVal::Dict(out);
                    }
                }
                // NS.string 包装
                if let Some(Value::String(s)) = d.get("NS.string") {
                    return AVal::Str(s.clone());
                }
                let mut out = Vec::new();
                for (k, v) in d {
                    out.push((k.clone(), resolve(v, objects, depth + 1)));
                }
                AVal::Dict(out)
            }
            _ => AVal::Other,
        }
    }

    fn find_fields(v: &AVal) -> Option<(String, String)> {
        fn walk(v: &AVal, best: &mut Option<(String, String)>) {
            match v {
                AVal::Dict(kv) => {
                    let get = |k: &str| {
                        kv.iter().find(|(kk, _)| kk == k).and_then(|(_, vv)| match vv {
                            AVal::Str(s) => Some(s.clone()),
                            _ => None,
                        })
                    };
                    if best.is_none() {
                        let titl = get("titl");
                        let body = get("body").or_else(|| get("subt"));
                        if titl.is_some() || body.is_some() {
                            *best = Some((titl.unwrap_or_default(), body.unwrap_or_default()));
                        }
                    }
                    for (_, vv) in kv {
                        walk(vv, best);
                    }
                }
                AVal::Arr(a) => {
                    for x in a {
                        walk(x, best);
                    }
                }
                _ => {}
            }
        }
        let mut best = None;
        walk(v, &mut best);
        best
    }

    /// 从 record.data 提取 (title, body)。
    /// 两种格式：NSKeyedArchiver（$objects/$top）；或普通 plist 字典（直接含 req.titl/req.body）。
    pub fn parse_notification(data: &[u8]) -> Option<(String, String)> {
        if data.is_empty() {
            return None;
        }
        let val = Value::from_reader(Cursor::new(data)).ok()?;
        let dict = val.as_dictionary()?;
        if let (Some(objects), Some(top)) = (
            dict.get("$objects").and_then(|v| v.as_array()),
            dict.get("$top").and_then(|v| v.as_dictionary()),
        ) {
            // NSKeyedArchiver：经 UID 表还原对象图
            let root = top.get("root")?;
            let root_idx = uid_of(root)?;
            let root_obj = objects.get(root_idx)?;
            let av = resolve(root_obj, objects, 0);
            return find_fields(&av);
        }
        // 普通字典：无 UID 引用，直接展开（UID 解析用空表，遇到即视为 Other）
        let av = resolve(&val, &[], 0);
        find_fields(&av)
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use plist::{Dictionary, Uid};

        fn dict(pairs: Vec<(&str, Value)>) -> Value {
            let mut d = Dictionary::new();
            for (k, v) in pairs {
                d.insert(k.to_string(), v);
            }
            Value::Dictionary(d)
        }

        #[test]
        fn parses_keyed_archive_dict() {
            // $objects: [ $null, NSDict{titl: UID(2), body: UID(3)}, "titl", "body", "张三", "你好" ]
            let objects = Value::Array(vec![
                Value::String("$null".into()),
                dict(vec![
                    ("NS.keys", Value::Array(vec![Value::Uid(Uid::new(2)), Value::Uid(Uid::new(3))])),
                    ("NS.objects", Value::Array(vec![Value::Uid(Uid::new(4)), Value::Uid(Uid::new(5))])),
                ]),
                Value::String("titl".into()),
                Value::String("body".into()),
                Value::String("张三".into()),
                Value::String("你好".into()),
            ]);
            let root = dict(vec![
                ("$version", Value::Integer(100000.into())),
                ("$archiver", Value::String("NSKeyedArchiver".into())),
                ("$top", dict(vec![("root", Value::Uid(Uid::new(1)))])),
                ("$objects", objects),
            ]);
            let mut buf = Vec::new();
            root.to_writer_binary(&mut buf).unwrap();
            let (title, body) = parse_notification(&buf).expect("should parse");
            assert_eq!(title, "张三");
            assert_eq!(body, "你好");
        }
    }
}

// ======================================================================
// Windows：WinRT UserNotificationListener
// ======================================================================

#[cfg(target_os = "windows")]
mod imp {
    use super::*;
    use std::collections::HashSet;

    pub fn run(app: AppHandle) {
        use windows::UI::Notifications::Management::{
            UserNotificationListener, UserNotificationListenerAccessStatus,
        };
        use windows::UI::Notifications::NotificationKinds;

        let listener = match UserNotificationListener::Current() {
            Ok(l) => l,
            Err(e) => {
                log::warn!("[notify] 通知监听初始化失败: {e:?}");
                return;
            }
        };
        loop {
            if !enabled(&app) {
                std::thread::sleep(Duration::from_secs(1));
                continue;
            }
            // 请求用户授权（首次会弹系统对话框）
            let status = listener
                .RequestAccessAsync()
                .and_then(|op| op.get());
            match status {
                Ok(UserNotificationListenerAccessStatus::Allowed) => {}
                other => {
                    log::warn!("[notify] 未获得通知访问授权: {other:?}");
                    let _ = app.emit("pet:wechat-access", json!({ "granted": false }));
                    std::thread::sleep(Duration::from_secs(5));
                    continue;
                }
            }
            let _ = app.emit("pet:wechat-access", json!({ "granted": true }));

            let mut seen: HashSet<u32> = HashSet::new();
            let mut baseline = true;
            loop {
                std::thread::sleep(Duration::from_secs(1));
                if !enabled(&app) {
                    break;
                }
                let notifs = match listener
                    .GetNotificationsAsync(NotificationKinds::Toast)
                    .and_then(|op| op.get())
                {
                    Ok(v) => v,
                    Err(_) => continue,
                };
                let len = notifs.Size().unwrap_or(0);
                for i in 0..len {
                    let Ok(n) = notifs.GetAt(i) else { continue };
                    let id = n.Id().unwrap_or(0);
                    if baseline {
                        seen.insert(id);
                        continue;
                    }
                    if seen.contains(&id) {
                        continue;
                    }
                    seen.insert(id);
                    // 应用显示名（微信 / WeChat）
                    let app_name = n
                        .AppInfo()
                        .ok()
                        .and_then(|a| a.DisplayInfo().ok())
                        .and_then(|d| d.DisplayName().ok())
                        .map(|s| s.to_string())
                        .unwrap_or_default();
                    let lower = app_name.to_lowercase();
                    if !(app_name.contains("微信") || lower.contains("wechat")) {
                        continue;
                    }
                    // 取通知文本元素：第一个是标题，其余拼成正文
                    let mut title = String::new();
                    let mut body = String::new();
                    if let Ok(visual) = n.Notification().and_then(|x| x.Visual()) {
                        if let Ok(bindings) = visual.Bindings() {
                            if let Ok(b) = bindings.GetAt(0) {
                                if let Ok(elems) = b.GetTextElements() {
                                    let elen = elems.Size().unwrap_or(0);
                                    for j in 0..elen {
                                        if let Ok(e) = elems.GetAt(j) {
                                            if let Ok(t) = e.Text() {
                                                let s = t.to_string();
                                                if j == 0 {
                                                    title = s;
                                                } else {
                                                    if !body.is_empty() {
                                                        body.push(' ');
                                                    }
                                                    body.push_str(&s);
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if title.is_empty() && body.is_empty() {
                        continue;
                    }
                    let _ = app.emit("pet:wechat", json!({ "title": title, "body": body }));
                }
                baseline = false;
                if seen.len() > 500 {
                    seen.clear();
                }
            }
        }
    }
}

// ======================================================================
// 命令：权限检查 / 打开系统设置
// ======================================================================

/// 是否已获得通知读取权限（macOS：能否读取通知数据库；Windows：由系统授权框决定）
#[tauri::command]
pub fn check_notify_access() -> bool {
    #[cfg(target_os = "macos")]
    {
        imp::open_copy().is_ok()
    }
    #[cfg(target_os = "windows")]
    {
        use windows::UI::Notifications::Management::{
            UserNotificationListener, UserNotificationListenerAccessStatus,
        };
        UserNotificationListener::Current()
            .ok()
            .and_then(|l| l.GetAccessStatus().ok())
            .map(|s| s == UserNotificationListenerAccessStatus::Allowed)
            .unwrap_or(false)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        false
    }
}

/// 打开系统对应隐私设置页
#[tauri::command]
pub fn open_notification_settings() {
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")
            .spawn();
    }
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("cmd")
            .args(["/C", "start", "ms-settings:privacy-notifications"])
            .spawn();
    }
}