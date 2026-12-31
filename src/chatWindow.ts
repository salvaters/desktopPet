/**
 * AI 聊天窗口页面（chat.html）：独立窗口，屏幕居中，由 main.rs open_chat 创建。
 * 窗口关闭按钮只隐藏不销毁，对话历史保留在本页面内。
 * API key 不出现在前端：由 Rust 侧从 Claude Code 配置解析。
 */
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

/** 本地保留的最大消息数（超出裁剪最旧的） */
const HISTORY_LIMIT = 40
/** 输入框自动长高的上限（约 3 行） */
const MAX_INPUT_H = 60

const chatHistory: ChatMessage[] = []
let sending = false
let language = 'zh'
let petName = '桌宠'

// ---------- 布局：标题行 / 消息区 / 输入行 ----------

const header = document.createElement('div')
const titleEl = document.createElement('div')
const msgs = document.createElement('div')
const inputRow = document.createElement('div')
const input = document.createElement('textarea')
const sendBtn = document.createElement('div')

header.style.cssText =
  'display:flex;align-items:center;padding:10px 14px 8px;flex:0 0 auto'
titleEl.style.cssText = 'font-size:11px;opacity:0.55;letter-spacing:1px'
msgs.style.cssText =
  'flex:1 1 auto;overflow-y:auto;padding:6px 12px 10px;display:flex;flex-direction:column;gap:8px;scrollbar-width:thin'
const scrollStyle = document.createElement('style')
scrollStyle.textContent =
  '.chat-msgs::-webkit-scrollbar{width:4px}.chat-msgs::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.18);border-radius:2px}'
document.head.appendChild(scrollStyle)
msgs.className = 'chat-msgs'
inputRow.style.cssText =
  'display:flex;align-items:flex-end;gap:8px;padding:10px 12px 12px;border-top:1px solid rgba(255,255,255,0.08);flex:0 0 auto'
input.placeholder = '说点什么，回车发送～'
input.rows = 1
input.style.cssText = [
  'flex:1 1 auto',
  'resize:none',
  'border:none',
  'outline:none',
  'background:rgba(255,255,255,0.1)',
  'color:#fff',
  'border-radius:12px',
  'padding:8px 12px',
  'font:inherit',
  'line-height:1.5',
  'height:auto',
  `max-height:${MAX_INPUT_H}px`,
  'overflow-y:auto',
  'user-select:text',
  '-webkit-user-select:text',
].join(';')
sendBtn.textContent = '➤'
sendBtn.style.cssText =
  'flex:0 0 auto;cursor:pointer;background:rgba(255,255,255,0.16);border-radius:999px;padding:7px 11px;line-height:1;font-size:11px'

header.append(titleEl)
inputRow.append(input, sendBtn)
const root = document.createElement('div')
root.style.cssText = 'height:100vh;display:flex;flex-direction:column'
root.append(header, msgs, inputRow)
document.body.append(root)

function renderTitle(): void {
  titleEl.textContent = `💬 和 ${petName} 聊天`
}

function addBubble(role: 'user' | 'assistant', text: string): HTMLDivElement {
  const bubble = document.createElement('div')
  const user = role === 'user'
  bubble.textContent = text
  bubble.style.cssText = [
    'max-width:82%',
    'white-space:pre-wrap',
    'word-break:break-word',
    'padding:8px 12px',
    'border-radius:14px',
    'line-height:1.55',
    user
      ? 'align-self:flex-end;background:linear-gradient(135deg,#7c5cff,#5a8bff);color:#fff;border-bottom-right-radius:4px;box-shadow:0 2px 8px rgba(103,110,255,0.3)'
      : 'align-self:flex-start;background:#fff;color:#2b2b2b;border-bottom-left-radius:4px;box-shadow:0 2px 8px rgba(0,0,0,0.18)',
  ].join(';')
  msgs.appendChild(bubble)
  msgs.scrollTop = msgs.scrollHeight
  return bubble
}

/** 输入框随内容自动长高，触顶后内部滚动 */
function autoGrow(): void {
  input.style.height = 'auto'
  input.style.height = `${Math.min(input.scrollHeight, MAX_INPUT_H)}px`
}

async function send(): Promise<void> {
  const text = input.value.trim()
  if (!text || sending) return
  chatHistory.push({ role: 'user', content: text })
  if (chatHistory.length > HISTORY_LIMIT) {
    chatHistory.splice(0, chatHistory.length - HISTORY_LIMIT)
  }
  addBubble('user', text)
  input.value = ''
  autoGrow()

  sending = true
  sendBtn.style.opacity = '0.4'
  input.disabled = true
  const thinking = addBubble('assistant', '…')
  try {
    const reply = await invoke<string>('chat_send', {
      messages: chatHistory,
      language,
      petName,
    })
    thinking.textContent = reply
    chatHistory.push({ role: 'assistant', content: reply })
  } catch (e) {
    thinking.textContent = `⚠️ ${e instanceof Error ? e.message : String(e)}`
    thinking.style.color = '#ff8a80'
  } finally {
    sending = false
    sendBtn.style.opacity = '1'
    input.disabled = false
    input.focus()
    msgs.scrollTop = msgs.scrollHeight
  }
}

sendBtn.addEventListener('click', () => void send())
input.addEventListener('input', autoGrow)
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    void send()
  } else if (e.key === 'Escape') {
    void getCurrentWindow().hide()
  }
})

// ---------- 配置（语言 / 宠物名）----------

async function boot(): Promise<void> {
  renderTitle()
  try {
    const cfg = await invoke<{ language?: string; petName?: string }>('get_config')
    if (cfg.language) language = cfg.language
    if (cfg.petName) petName = cfg.petName
    renderTitle()
  } catch {
    // 配置读取失败用默认值，不阻塞聊天
  }
  // 设置页改名/换语言后同步
  void listen<{ language?: string; petName?: string }>('pet:config-changed', ({ payload }) => {
    if (payload.language) language = payload.language
    if (payload.petName) petName = payload.petName
    renderTitle()
  })
  // 窗口每次重新显示时聚焦输入框
  void getCurrentWindow().onFocusChanged(({ payload: focused }) => {
    if (focused) input.focus()
  })
  input.focus()
}

void boot()
