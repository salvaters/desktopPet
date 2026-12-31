/**
 * 桌宠底部工具条（窗口左下角，横向排列；后续新按钮直接 append 进容器）。
 * AI 聊天是独立窗口（main.rs open_chat 创建，屏幕居中、浮动层级），
 * 宠物窗口不参与聊天布局，零跳变。
 */
import { invoke } from '@tauri-apps/api/core'

/** 暴露给主窗口穿透判定：光标是否悬停在工具条上 */
export interface ChatApi {
  isHovering: (x: number, y: number) => boolean
}

export function initChat(): ChatApi {
  const toolbar = document.createElement('div')
  toolbar.style.cssText =
    'position:fixed;left:6px;bottom:8px;z-index:500;display:flex;gap:6px;pointer-events:none'

  // AI 聊天按钮（sparkles 图标）：打开独立聊天窗口
  const btn = document.createElement('div')
  btn.title = 'AI 聊天'
  btn.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/><path d="M5 3v4"/><path d="M19 17v4"/><path d="M3 5h4"/><path d="M17 19h4"/></svg>'
  btn.style.cssText =
    'width:26px;height:26px;display:flex;align-items:center;justify-content:center;' +
    'background:rgba(20,20,24,0.72);color:#fff;border-radius:999px;cursor:pointer;' +
    'pointer-events:auto;box-shadow:0 2px 8px rgba(0,0,0,0.25);transition:background 0.15s'
  btn.addEventListener('click', () => void invoke('open_chat_window').catch(() => {}))
  toolbar.appendChild(btn)
  document.body.appendChild(toolbar)

  // 穿透窗口上，工具条区域本身要视为"可交互"（模型 hitTest 覆盖不到这里）。
  // 判定用整个容器矩形：之后追加的按钮自动获得悬停可交互 + 拖拽豁免。
  const inRect = (el: HTMLElement, x: number, y: number): boolean => {
    const r = el.getBoundingClientRect()
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }
  return { isHovering: (x, y) => inRect(toolbar, x, y) }
}
