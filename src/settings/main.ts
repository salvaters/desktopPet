import { createApp } from 'vue'
import { attachConsole } from '@tauri-apps/plugin-log'
import App from './App.vue'

// ---- 调试：可见错误横幅（定位黑屏后删除）----
const dbg = document.createElement('div')
dbg.style.cssText =
  'position:fixed;left:8px;top:8px;right:8px;z-index:99999;color:#ff5252;background:rgba(0,0,0,0.8);font:12px monospace;padding:8px;border-radius:6px;white-space:pre-wrap'
dbg.textContent = 'BOOT: main.ts 开始执行'
document.body.appendChild(dbg)

window.addEventListener('error', (e) => {
  dbg.textContent += `\n[error] ${e.message} @ ${e.filename}:${e.lineno}`
})
window.addEventListener('unhandledrejection', (e) => {
  dbg.textContent += `\n[rejection] ${String(e.reason)}`
})

try {
  void attachConsole()
  createApp(App).mount('#app')
  dbg.textContent += '\nmount() 已调用'
} catch (e) {
  dbg.textContent += `\n[mount 抛错] ${String(e)}`
}
// ---- 调试结束 ----

