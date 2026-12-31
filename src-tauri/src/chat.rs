//! Claude 对话：复用 Claude Code 的 API 配置，应用本身不存 key。
//!
//! 配置解析顺序（与 Claude Code 行为一致）：
//! 1. 进程环境变量（终端启动时直接继承）
//! 2. `~/.claude/settings.json` 的 `env` 块（Finder 启动的 GUI 应用兜底）
//!
//! - Key：`ANTHROPIC_AUTH_TOKEN` → `ANTHROPIC_API_KEY`
//! - Base：`ANTHROPIC_BASE_URL`（默认 https://api.anthropic.com）
//! - 模型：`ANTHROPIC_DEFAULT_HAIKU_MODEL` → `ANTHROPIC_MODEL`（默认 claude-haiku-5-5）

use serde::{Deserialize, Serialize};
use serde_json::json;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Deserialize, Clone)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Serialize)]
struct MessagesRequest<'a> {
    model: &'a str,
    max_tokens: u32,
    system: &'a str,
    messages: &'a [ChatMessage],
}

#[derive(Deserialize)]
struct MessagesResponse {
    content: Vec<ContentBlock>,
}

#[derive(Deserialize)]
struct ContentBlock {
    #[serde(rename = "type")]
    kind: Option<String>,
    text: Option<String>,
}

pub struct ChatConfig {
    pub api_key: String,
    pub base_url: String,
    pub model: String,
}

fn claude_settings_path() -> PathBuf {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_default()
        .join(".claude/settings.json")
}

/// 从 settings.json 提取 env 块中的字符串值（纯函数，便于测试）
fn settings_env<'v>(settings: &'v serde_json::Value, key: &str) -> Option<&'v str> {
    settings.get("env")?.get(key)?.as_str()
}

/// Claude Code 同款配置读取：环境变量优先，settings.json env 块兜底
fn claude_env(key: &str) -> Option<String> {
    if let Ok(v) = std::env::var(key) {
        if !v.is_empty() {
            return Some(v);
        }
    }
    let text = std::fs::read_to_string(claude_settings_path()).ok()?;
    let json: serde_json::Value = serde_json::from_str(&text).ok()?;
    settings_env(&json, key).map(str::to_string)
}

pub fn resolve_config() -> Result<ChatConfig, String> {
    let api_key = claude_env("ANTHROPIC_AUTH_TOKEN")
        .or_else(|| claude_env("ANTHROPIC_API_KEY"))
        .filter(|v| !v.is_empty())
        .ok_or_else(|| {
            "未找到 API Key：请配置 ANTHROPIC_AUTH_TOKEN 环境变量（或 Claude Code 的 ~/.claude/settings.json）".to_string()
        })?;
    let base_url = claude_env("ANTHROPIC_BASE_URL")
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "https://api.anthropic.com".to_string());
    // 桌宠闲聊用便宜快速的模型；代理（如 ANTHROPIC_BASE_URL 指向 Kimi 等）时
    // ANTHROPIC_DEFAULT_HAIKU_MODEL / ANTHROPIC_MODEL 会覆盖为代理模型名
    let model = claude_env("ANTHROPIC_DEFAULT_HAIKU_MODEL")
        .or_else(|| claude_env("ANTHROPIC_MODEL"))
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "claude-haiku-5-5".to_string());
    Ok(ChatConfig {
        api_key,
        base_url,
        model,
    })
}

fn system_prompt(language: &str, pet_name: &str) -> String {
    let name = pet_name.trim();
    let name = if name.is_empty() { "桌宠" } else { name };
    if language == "en-US" {
        format!(
            "You are the chat brain of a desktop pet named \"{name}\". Rules: you ARE the pet — never mention being an AI model, an API, or a developer. Keep replies short (under 40 words), playful and natural like casual chat, occasional emoji ok, no markdown headings or lists, always reply in the user's language."
        )
    } else {
        format!(
            "你是桌面宠物「{name}」本人，不是 AI 助手——绝不提及自己是 AI 模型、API 或开发者。回复要求：简短口语化，一般不超过60字；活泼可爱，可以偶尔用 emoji；像聊天一样自然，不要用 markdown 标题或列表；用户用什么语言你就用什么语言。"
        )
    }
}

/// 发送对话（Messages API），返回助手的纯文本回复。
/// 同时带 `x-api-key`（Anthropic 官方）与 `Authorization: Bearer`（常见代理网关）头，互不冲突。
#[tauri::command]
pub async fn chat_send(
    app: AppHandle,
    messages: Vec<ChatMessage>,
    language: Option<String>,
    pet_name: Option<String>,
) -> Result<String, String> {
    // AI 状态广播：宠物 HUD 显示「思考中/已回复/出错」，聊天窗口关闭时也能看到
    let _ = app.emit("pet:ai-state", json!({ "phase": "thinking" }));
    let result = chat_send_inner(messages, language, pet_name).await;
    let phase = if result.is_ok() { "done" } else { "error" };
    let _ = app.emit("pet:ai-state", json!({ "phase": phase }));
    result
}

async fn chat_send_inner(
    messages: Vec<ChatMessage>,
    language: Option<String>,
    pet_name: Option<String>,
) -> Result<String, String> {
    let config = resolve_config()?;
    let system = system_prompt(
        language.as_deref().unwrap_or("zh-CN"),
        pet_name.as_deref().unwrap_or("桌宠"),
    );
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| format!("HTTP 客户端初始化失败: {e}"))?;
    let url = format!("{}/v1/messages", config.base_url.trim_end_matches('/'));
    let resp = client
        .post(&url)
        .header("x-api-key", &config.api_key)
        .header(
            "Authorization",
            format!("Bearer {}", config.api_key),
        )
        .header("anthropic-version", "2023-06-01")
        .json(&MessagesRequest {
            model: &config.model,
            // 代理网关（如 Kimi）可能默认返回 thinking 块，预算要给思考+正文留足余量
            max_tokens: 800,
            system: &system,
            messages: &messages,
        })
        .send()
        .await
        .map_err(|e| format!("网络请求失败: {e}"))?;
    let status = resp.status();
    if !status.is_success() {
        let body = resp.text().await.unwrap_or_default();
        let brief: String = body.chars().take(300).collect();
        return Err(format!("API 错误 {status}: {brief}"));
    }
    let parsed: MessagesResponse = resp.json().await.map_err(|e| format!("响应解析失败: {e}"))?;
    parsed
        .content
        .into_iter()
        .find(|b| b.kind.as_deref() == Some("text"))
        .and_then(|b| b.text)
        .ok_or_else(|| "响应中没有文本内容".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_env_reads_env_block() {
        let json: serde_json::Value = serde_json::json!({
            "env": { "ANTHROPIC_BASE_URL": "https://example.com/", "OTHER": 1 }
        });
        assert_eq!(
            settings_env(&json, "ANTHROPIC_BASE_URL"),
            Some("https://example.com/")
        );
        assert_eq!(settings_env(&json, "MISSING"), None);
        // env 块缺失或非字符串值时安全返回 None
        let no_env: serde_json::Value = serde_json::json!({});
        assert_eq!(settings_env(&no_env, "ANTHROPIC_BASE_URL"), None);
        let bad_type: serde_json::Value = serde_json::json!({ "env": "oops" });
        assert_eq!(settings_env(&bad_type, "ANTHROPIC_BASE_URL"), None);
    }

    #[test]
    fn system_prompt_localized_and_named() {
        let zh = system_prompt("zh-CN", "小喵");
        assert!(zh.contains("小喵") && zh.contains("60字"));
        let en = system_prompt("en-US", "Mochi");
        assert!(en.contains("Mochi") && en.contains("40 words"));
        // 空昵称回退默认名
        let fallback = system_prompt("zh-CN", "  ");
        assert!(fallback.contains("桌宠"));
    }
}
