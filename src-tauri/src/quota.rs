//! AI 用量查询：Kimi For Coding 额度端点（未文档化，参照 cc-switch 的实现）。
//!
//! `GET {host}/coding/v1/usages`，Bearer 鉴权（与对话同一个 key）。
//! 响应含两类配额：
//! - `limits[]`：5 小时窗口，带绝对值（limit/used/remaining 为字符串数字）+ resetTime
//! - `usages.limit_month_total`：月度总量，只有比例 + 重置时间
//! 官方 Anthropic 端点没有对应接口，非 Kimi 代理时命令返回错误，徽章降级显示 "--"。

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuotaInfo {
    /// 5 小时窗口已用比例 0..1
    pub five_hour_used_ratio: f64,
    /// 5 小时窗口重置倒计时（秒）
    pub five_hour_reset_in_secs: i64,
    /// 月度总量已用比例 0..1
    pub month_used_ratio: f64,
    /// 月度总量重置倒计时（秒）
    pub month_reset_in_secs: i64,
}

/// base_url → 额度端点：仅允许 Kimi 官方区域站，避免把其他服务的凭证发给 Kimi。
/// kimi.com（国内站）与 kimi.ai（海外站）账号体系不互通，必须跟随 key 所属区域。
fn quota_endpoint(base_url: &str) -> Result<String, String> {
    const UNSUPPORTED: &str = "当前 AI 服务不支持用量查询（仅支持 Kimi For Coding）";
    let parsed = reqwest::Url::parse(base_url).map_err(|_| UNSUPPORTED.to_string())?;
    match parsed.host_str() {
        Some("api.kimi.com") => Ok("https://api.kimi.com/coding/v1/usages".into()),
        Some("api.kimi.ai") => Ok("https://api.kimi.ai/coding/v1/usages".into()),
        _ => Err(UNSUPPORTED.into()),
    }
}

/// "2026-12-22T08:12:27.375622Z" → Unix 秒（UTC）。解析失败返回 None。
fn parse_iso_utc(s: &str) -> Option<i64> {
    if s.len() < 20 {
        return None;
    }
    let num = |r: std::ops::Range<usize>| s.get(r)?.parse::<i64>().ok();
    let y = num(0..4)?;
    let mo = num(5..7)?;
    let d = num(8..10)?;
    let h = num(11..13)?;
    let mi = num(14..16)?;
    let sec = num(17..19)?;
    Some(days_from_civil(y, mo, d) * 86400 + h * 3600 + mi * 60 + sec)
}

/// Howard Hinnant 的 days_from_civil 算法：公元纪年月日 → 1970-01-01 起的天数
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn json_f64(v: Option<&serde_json::Value>) -> Option<f64> {
    v.and_then(|x| x.as_f64().or_else(|| x.as_str()?.parse().ok()))
}

fn reset_in_secs(v: Option<&serde_json::Value>, now: i64) -> i64 {
    v.and_then(|x| x.get("reset_time").or_else(|| x.get("resetTime")))
        .and_then(|x| x.as_str())
        .and_then(parse_iso_utc)
        .map(|t| (t - now).max(0))
        .unwrap_or(0)
}

/// 从 /usages 响应解析配额（纯函数，便于测试）
fn parse_quota(body: &serde_json::Value, now: i64) -> Result<QuotaInfo, String> {
    // 5 小时窗口：优先 limits[] 的绝对值（used/limit），兜底 usages.limit_5h 的比例
    let (mut five_used_ratio, mut five_reset) = (None, None);
    if let Some(limits) = body.get("limits").and_then(|v| v.as_array()) {
        for item in limits {
            let Some(detail) = item.get("detail") else { continue };
            let limit = json_f64(detail.get("limit")).unwrap_or(0.0);
            let used = json_f64(detail.get("used"))
                .or_else(|| json_f64(detail.get("remaining")).map(|r| (limit - r).max(0.0)))
                .unwrap_or(0.0);
            if limit > 0.0 {
                five_used_ratio = Some((used / limit).clamp(0.0, 1.0));
                five_reset = Some(reset_in_secs(Some(detail), now));
                break;
            }
        }
    }
    if five_used_ratio.is_none() {
        if let Some(l5) = body.pointer("/usages/limit_5h") {
            five_used_ratio = json_f64(l5.get("used_ratio")).map(|r| r.clamp(0.0, 1.0));
            five_reset = Some(reset_in_secs(Some(l5), now));
        }
    }
    let five_hour_used_ratio = five_used_ratio.ok_or("响应中没有 5 小时窗口配额")?;

    // 月度总量（可能缺失——宽松处理为 0）
    let month = body.pointer("/usages/limit_month_total");
    let month_used_ratio = month
        .and_then(|m| json_f64(m.get("used_ratio")))
        .unwrap_or(0.0)
        .clamp(0.0, 1.0);
    let month_reset_in_secs = month
        .map(|m| reset_in_secs(Some(m), now))
        .unwrap_or(0);

    Ok(QuotaInfo {
        five_hour_used_ratio,
        five_hour_reset_in_secs: five_reset.unwrap_or(0),
        month_used_ratio,
        month_reset_in_secs,
    })
}

/// 查询当前 Claude 配置的 AI 用量（账号级真实数据）
#[tauri::command]
pub async fn query_ai_quota() -> Result<QuotaInfo, String> {
    let config = crate::chat::resolve_config()?;
    // 非 Kimi 服务必须在创建 HTTP 客户端前拒绝，不能向其他域名转发其 API Key。
    let url = quota_endpoint(&config.base_url)?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("HTTP 客户端初始化失败: {e}"))?;
    let resp = client
        .get(&url)
        .header("Authorization", format!("Bearer {}", config.api_key))
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("用量查询请求失败: {e}"))?;
    let status = resp.status();
    if !status.is_success() {
        let brief: String = resp.text().await.unwrap_or_default().chars().take(200).collect();
        return Err(format!("用量查询失败 {status}: {brief}"));
    }
    let body: serde_json::Value = resp.json().await.map_err(|e| format!("用量响应解析失败: {e}"))?;
    parse_quota(&body, unix_now())
}

fn unix_now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_iso_utc_epoch_boundaries() {
        assert_eq!(parse_iso_utc("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(parse_iso_utc("1970-01-02T00:00:00Z"), Some(86400));
        // 2024-01-01T00:00:00Z = 1704067200
        assert_eq!(parse_iso_utc("2024-01-01T00:00:00.000Z"), Some(1704067200));
        assert_eq!(parse_iso_utc("bad"), None);
    }

    #[test]
    fn parse_quota_from_real_response_shape() {
        let body: serde_json::Value = serde_json::json!({
            "limits": [{
                "window": {"duration": 300, "timeUnit": "TIME_UNIT_MINUTE"},
                "detail": {"limit": "100", "used": "40", "remaining": "60",
                           "resetTime": "1970-01-02T01:00:00Z"}
            }],
            "usages": {
                "limit_5h": {"used_ratio": 0.4004, "reset_time": "1970-01-02T01:00:00Z"},
                "limit_month_total": {"used_ratio": 0.3477, "resetTime": "1970-01-11T00:00:00Z"}
            }
        });
        let q = parse_quota(&body, 0).unwrap();
        assert!((q.five_hour_used_ratio - 0.4).abs() < 1e-9);
        assert_eq!(q.five_hour_reset_in_secs, 90000); // 1天1小时
        assert!((q.month_used_ratio - 0.3477).abs() < 1e-9);
        assert_eq!(q.month_reset_in_secs, 864000); // 10 天
    }

    #[test]
    fn parse_quota_fallback_to_used_ratio_and_missing_month() {
        let body: serde_json::Value = serde_json::json!({
            "usages": {"limit_5h": {"used_ratio": 0.75, "reset_time": "1970-01-01T02:00:00Z"}}
        });
        let q = parse_quota(&body, 0).unwrap();
        assert!((q.five_hour_used_ratio - 0.75).abs() < 1e-9);
        assert_eq!(q.five_hour_reset_in_secs, 7200);
        assert_eq!(q.month_used_ratio, 0.0);
    }

    #[test]
    fn quota_endpoint_follows_region() {
        assert_eq!(
            quota_endpoint("https://api.kimi.com/coding/").unwrap(),
            "https://api.kimi.com/coding/v1/usages"
        );
        assert_eq!(
            quota_endpoint("https://api.kimi.ai/coding/v1").unwrap(),
            "https://api.kimi.ai/coding/v1/usages"
        );
        // Url 会规范化 host 大小写，不能用字符串 contains 代替精确匹配。
        assert_eq!(
            quota_endpoint("https://API.KIMI.COM/coding").unwrap(),
            "https://api.kimi.com/coding/v1/usages"
        );
    }

    #[test]
    fn quota_endpoint_rejects_non_kimi_and_lookalike_hosts() {
        for base_url in [
            "https://api.anthropic.com",
            "https://proxy.example.com/coding",
            "https://proxy.example.com/api.kimi.com/coding",
            "https://api.kimi.com.evil.example/coding",
            "https://api.kimi.ai.evil.example/coding",
            "https://api.kimi.com@evil.example/coding",
            "not a url",
        ] {
            let err = quota_endpoint(base_url)
                .expect_err(&format!("非 Kimi 地址必须被拒绝: {base_url}"));
            assert!(err.contains("不支持用量查询"), "{base_url}: {err}");
        }
    }
}
