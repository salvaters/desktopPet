/**
 * 调试可见化：页面级错误直接画在窗口里。
 * 透明无框窗口里没有 DevTools 快捷键的场景下，这是最后的错误通道
 * （同时 webview console 已由 attachConsole 接到日志插件）。
 */

let fatalCount = 0

export function showFatal(msg: string): void {
  const el = document.createElement('div')
  el.textContent = msg
  Object.assign(el.style, {
    position: 'fixed',
    left: '8px',
    top: `${8 + fatalCount * 90}px`,
    right: '8px',
    maxHeight: '84px',
    overflow: 'hidden',
    color: '#ff5252',
    background: 'rgba(0,0,0,0.75)',
    font: '12px monospace',
    padding: '8px',
    borderRadius: '6px',
    whiteSpace: 'pre-wrap',
    zIndex: '9999',
  } satisfies Partial<CSSStyleDeclaration>)
  fatalCount++
  document.body.appendChild(el)
}
