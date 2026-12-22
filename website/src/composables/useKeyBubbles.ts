import { onBeforeUnmount, onMounted, ref } from 'vue'

export interface KeyBubble {
  id: number
  label: string
}

const LABEL_MAP: Record<string, string> = {
  Space: '␣',
  Enter: '↵',
  Backspace: '⌫',
  Tab: '⇥',
  Escape: 'Esc',
}

function keyLabel(code: string): string {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (LABEL_MAP[code]) return LABEL_MAP[code]
  return code.slice(0, 2)
}

/**
 * 模拟桌宠的按键气泡：监听键盘，生成短暂停留的气泡。
 * 生命周期随宿主组件：挂载时监听、卸载时清理监听与定时器。
 */
export function useKeyBubbles(max = 8, lifetimeMs = 1600) {
  const bubbles = ref<KeyBubble[]>([])
  let nextId = 1
  const timers = new Set<ReturnType<typeof setTimeout>>()

  function push(label: string): void {
    const id = nextId++
    bubbles.value = [...bubbles.value.slice(-(max - 1)), { id, label }]
    const timer = setTimeout(() => {
      timers.delete(timer)
      bubbles.value = bubbles.value.filter((b) => b.id !== id)
    }, lifetimeMs)
    timers.add(timer)
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const el = e.target as HTMLElement | null
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
    push(keyLabel(e.code))
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeydown)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown)
    timers.forEach((t) => clearTimeout(t))
    timers.clear()
  })

  return { bubbles, push }
}