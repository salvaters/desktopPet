/**
 * 桌宠对话面板：窗口左下角工具条里的 sparkles 圆形按钮唤起。
 * 布局约定：打开时窗口向上扩展 CHAT_ZONE_H 像素（main.ts 的 fit() 负责），
 * 面板占据扩展出的顶部区域，与底部模型互不遮挡。
 * 样式：毛玻璃深色面板；用户渐变气泡 / 宠物白底气泡。
 * API key 不出现在前端：由 Rust 侧从 Claude Code 配置解析。
 */
import { invoke } from '@tauri-apps/api/core'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface ChatDeps {
  language: () => string
  petName: () => string
  /** 面板位于模型包围盒之外，打开期间需要窗口强制可交互（否则穿透吃不到点击） */
  setInteractive: (interactive: boolean) => void
  /** 面板开/关状态变化：主窗口据此向上扩展/收回空间（先扩展再显示面板） */
  onOpenChange: (open: boolean) => void
  /**
   * 面板打开时 HUD 徽章（工作/AI 用量等）会被面板遮挡，
   * 由主窗口暂存显隐状态并隐藏，同时通过 getStatusText 把摘要显示在面板状态行。
   */
  setBadgesVisible: (visible: boolean) => void
  /** HUD 徽章摘要（工作倒计时 + AI 用量），面板状态行用；无内容返回 null */
  getStatusText: () => string | null
}

/** 暴露给主窗口穿透判定：光标是否悬停在对话 UI 上 */
export interface ChatApi {
  isHovering: (x: number, y: number) => boolean
}

/** 聊天打开时窗口向上扩展的总高度（面板 236 + 顶部让位 HUD 34 + 底部间隙 10） */
export const CHAT_ZONE_H = 280
/** 面板固定高度，消息过多时内部滚动 */
const PANEL_H = 236
/** 输入框自动长高的上限（约 3 行） */
const MAX_INPUT_H = 60
/** 本地保留的最大消息数（超出裁剪最旧的） */
const HISTORY_LIMIT = 40
/** 聊天打开期间状态行同步 HUD 摘要的间隔 */
const STATUS_SYNC_MS = 15 * 1000

export function initChat(deps: ChatDeps): ChatApi {
  const chatHistory: ChatMessage[] = []
  let sending = false
  let statusTimer = 0

  // ---- 底部工具条（窗口左下角，横向排列；后续新按钮直接 append 进容器） ----
  const toolbar = document.createElement('div')
  toolbar.style.cssText =
    'position:fixed;left:6px;bottom:8px;z-index:500;display:flex;gap:6px;pointer-events:none'
  // AI 聊天按钮（sparkles 图标）
  const btn = document.createElement('div')
  btn.title = 'AI 聊天'
  btn.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/><path d="M5 3v4"/><path d="M19 17v4"/><path d="M3 5h4"/><path d="M17 19h4"/></svg>'
  btn.style.cssText =
    'width:26px;height:26px;display:flex;align-items:center;justify-content:center;' +
    'background:rgba(20,20,24,0.72);color:#fff;border-radius:999px;cursor:pointer;' +
    'pointer-events:auto;box-shadow:0 2px 8px rgba(0,0,0,0.25);transition:background 0.15s'
  toolbar.appendChild(btn)
  document.body.appendChild(toolbar)

  // ---- 面板 ----
  const panel = document.createElement('div')
  const header = document.createElement('div')
  const title = document.createElement('div')
  const closeBtn = document.createElement('div')
  const statusLine = document.createElement('div')
  const msgs = document.createElement('div')
  const inputRow = document.createElement('div')
  const input = document.createElement('textarea')
  const sendBtn = document.createElement('div')

  panel.style.cssText = [
    'position:fixed',
    'left:8px',
    'right:8px',
    'top:34px',
    `height:${PANEL_H}px`,
    'z-index:600',
    'display:none',
    'flex-direction:column',
    'background:rgba(24,24,30,0.66)',
    '-webkit-backdrop-filter:blur(24px) saturate(1.5)',
    'backdrop-filter:blur(24px) saturate(1.5)',
    'border:1px solid rgba(255,255,255,0.14)',
    'border-radius:16px',
    'box-shadow:0 8px 28px rgba(0,0,0,0.3)',
    'color:#fff',
    'font:12.5px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif',
    'overflow:hidden',
  ].join(';')
  header.style.cssText =
    'display:flex;align-items:center;justify-content:space-between;padding:9px 12px 5px;flex:0 0 auto'
  title.textContent = '💬 聊天'
  title.style.cssText = 'font-size:11px;opacity:0.55;letter-spacing:1px'
  closeBtn.textContent = '✕'
  closeBtn.title = '关闭'
  closeBtn.style.cssText =
    'cursor:pointer;opacity:0.6;padding:2px 6px;border-radius:6px;line-height:1;font-size:11px'
  closeBtn.addEventListener('mouseenter', () => (closeBtn.style.opacity = '1'))
  closeBtn.addEventListener('mouseleave', () => (closeBtn.style.opacity = '0.6'))
  // 状态行：收纳聊天打开时被遮挡的 HUD 徽章摘要（工作倒计时 / AI 用量）
  statusLine.style.cssText =
    'flex:0 0 auto;padding:0 12px 5px;font-size:10.5px;line-height:1.4;opacity:0.55;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'
  msgs.style.cssText =
    'flex:1 1 auto;overflow-y:auto;padding:4px 10px 8px;display:flex;flex-direction:column;gap:8px;scrollbar-width:thin'
  // 细滚动条（WebKit）
  const scrollStyle = document.createElement('style')
  scrollStyle.textContent =
    '.chat-msgs::-webkit-scrollbar{width:4px}.chat-msgs::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.18);border-radius:2px}'
  document.head.appendChild(scrollStyle)
  msgs.className = 'chat-msgs'
  inputRow.style.cssText =
    'display:flex;align-items:flex-end;gap:8px;padding:8px 10px 10px;border-top:1px solid rgba(255,255,255,0.08);flex:0 0 auto'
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
    'padding:7px 11px',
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
    'flex:0 0 auto;cursor:pointer;background:rgba(255,255,255,0.16);border-radius:999px;padding:6px 10px;line-height:1;font-size:11px'

  header.append(title, closeBtn)
  inputRow.append(input, sendBtn)
  panel.append(header, statusLine, msgs, inputRow)
  document.body.append(panel)

  function addBubble(role: 'user' | 'assistant', text: string): HTMLDivElement {
    const bubble = document.createElement('div')
    const user = role === 'user'
    bubble.textContent = text
    bubble.style.cssText = [
      'max-width:82%',
      'white-space:pre-wrap',
      'word-break:break-word',
      'padding:7px 11px',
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

  function setOpen(open: boolean): void {
    panel.style.display = open ? 'flex' : 'none'
    btn.style.background = open ? 'rgba(76,139,245,0.9)' : 'rgba(20,20,24,0.72)'
    deps.setInteractive(open)
    deps.onOpenChange(open)
    if (open) {
      // 徽章收纳进面板状态行（原位置会被面板遮挡）
      deps.setBadgesVisible(false)
      syncStatus()
      window.clearInterval(statusTimer)
      statusTimer = window.setInterval(syncStatus, STATUS_SYNC_MS)
      msgs.scrollTop = msgs.scrollHeight
      input.focus()
    } else {
      window.clearInterval(statusTimer)
      deps.setBadgesVisible(true)
    }
  }

  /** 状态行同步：HUD 徽章摘要（无内容时隐藏该行） */
  function syncStatus(): void {
    const text = deps.getStatusText()
    statusLine.textContent = text ?? ''
    statusLine.style.display = text ? 'block' : 'none'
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
        language: deps.language(),
        petName: deps.petName(),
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

  btn.addEventListener('click', () => setOpen(panel.style.display === 'none'))
  closeBtn.addEventListener('click', () => setOpen(false))
  sendBtn.addEventListener('click', () => void send())
  input.addEventListener('input', autoGrow)
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void send()
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  })

  // 穿透窗口上，工具条/面板区域本身要视为"可交互"（模型 hitTest 覆盖不到这里）。
  // 判定用整个工具条容器：之后追加的按钮自动获得悬停可交互 + 拖拽豁免。
  const inRect = (el: HTMLElement, x: number, y: number): boolean => {
    const r = el.getBoundingClientRect()
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }
  return {
    isHovering: (x, y) =>
      inRect(toolbar, x, y) || (panel.style.display !== 'none' && inRect(panel, x, y)),
  }
}
