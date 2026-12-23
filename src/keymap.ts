/**
 * 键码映射（纯函数，无副作用）：
 * - handSide  Web code → 左/右手（BongoCat 约定：主键盘区 → left-keys，
 *   方向键簇 → right-keys，左右手爪分别跟随）
 * - keyNames  Web code → 键图文件名候选（兼容 BongoCat 资源命名表）
 * - keyLabel  Web code → 合成气泡显示文字
 * - MODIFIER_CODES  修饰键集合（M7 hold-modifier 交互逃逸用）
 */

export const MODIFIER_CODES = new Set([
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
  'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight',
])

export function handSide(code: string): 'left' | 'right' | null {
  if (code === 'PadLeft') return 'left'
  if (code === 'PadRight') return 'right'
  if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
    return 'right'
  }
  if (/^(Key[A-Z]|Digit[0-9]|F([1-9]|1[0-2])|Numpad[0-9])$/.test(code)) return 'left'
  if (
    [
      'Escape', 'Backquote', 'Tab', 'CapsLock', 'IntlBackslash', 'Minus', 'Equal',
      'Backspace', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote',
      'Enter', 'Comma', 'Period', 'Slash', 'Space', 'Insert', 'Delete', 'Home',
      'End', 'PageUp', 'PageDown',
      'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
      'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight',
    ].includes(code)
  ) {
    return 'left'
  }
  return null
}

/** Web code → 模型键图文件名候选（按优先级，兼容 BongoCat 资源命名表） */
const KEY_NAME_ALIASES: Record<string, string[]> = {
  Digit1: ['Num1', 'Digit1'], Digit2: ['Num2', 'Digit2'], Digit3: ['Num3', 'Digit3'],
  Digit4: ['Num4', 'Digit4'], Digit5: ['Num5', 'Digit5'], Digit6: ['Num6', 'Digit6'],
  Digit7: ['Num7', 'Digit7'], Digit8: ['Num8', 'Digit8'], Digit9: ['Num9', 'Digit9'],
  Digit0: ['Num0', 'Digit0'],
  BracketLeft: ['LeftBracket', 'BracketLeft'], BracketRight: ['RightBracket', 'BracketRight'],
  Backslash: ['BackSlash', 'Backslash'], Period: ['Dot', 'Period'],
  Backquote: ['BackQuote', 'Backquote', 'Grave'],
  Semicolon: ['SemiColon', 'Semicolon'],
  Enter: ['Enter', 'Return'], Escape: ['Escape', 'Esc'],
  ArrowUp: ['UpArrow'], ArrowDown: ['DownArrow'], ArrowLeft: ['LeftArrow'], ArrowRight: ['RightArrow'],
  ShiftLeft: ['ShiftLeft', 'Shift'], ShiftRight: ['ShiftRight', 'Shift'],
  ControlLeft: ['ControlLeft', 'Control'], ControlRight: ['ControlRight', 'Control'],
  AltLeft: ['AltLeft', 'Alt'], AltRight: ['AltRight', 'AltGr', 'Alt'],
  MetaLeft: ['MetaLeft', 'Meta', 'Command', 'Win'], MetaRight: ['MetaRight', 'Meta', 'Command', 'Win'],
}

export function keyNames(code: string): string[] {
  const alias = KEY_NAME_ALIASES[code]
  if (alias) return alias
  if (/^Numpad[0-9]$/.test(code)) {
    return [`Kp${code.slice(-1)}`, code]
  }
  const stripped = code.replace(/(Left|Right)$/, '')
  return [...new Set([code, stripped])]
}

/** Web code → 气泡显示的文字 */
export function keyLabel(code: string): string {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  const map: Record<string, string> = {
    Space: '␣', Enter: '↵', Backspace: '⌫', Tab: '⇥', Escape: 'Esc', CapsLock: 'Caps',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
    Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`',
  }
  if (map[code]) return map[code]
  if (code.startsWith('Shift')) return '⇧'
  if (code.startsWith('Control')) return 'Ctrl'
  if (code.startsWith('Alt')) return 'Alt'
  if (code.startsWith('Meta')) return '⌘'
  if (/^Numpad[0-9]$/.test(code)) return code.slice(6)
  return code.replace(/^(F\d+|.*)$/, (x) => (x.length > 4 ? x.slice(0, 4) : x))
}
