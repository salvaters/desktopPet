/**
 * 全局配置：`cfg` 用 live binding 导出，各模块 import 后始终读到最新值；
 * 只有 setCfg 能整体替换（pet:config-changed / boot 两条路径）。
 * 类型定义统一放在 ./types，这里 re-export 保持既有 import 路径不变。
 */
import type { AppConfig } from './types'

export type { AppConfig, ModelInfo, QuotaInfo } from './types'

export const DEFAULT_CONFIG: AppConfig = {
  schemaVersion: 1,
  activeModel: 'builtin:hiyori',
  alwaysOnTop: true,
  clickThrough: true,
  hoverHide: false,
  hoverHideDelaySecs: 10,
  holdModifier: 'ShiftLeft',
  soundEnabled: false,
  soundVolume: 0.6,
  pomodoroWorkMin: 25,
  pomodoroBreakMin: 5,
  language: 'zh-CN',
  gamepadEnabled: false,
  workEnabled: false,
  workStart: '09:00',
  workEnd: '18:00',
  workDays: [1, 2, 3, 4, 5],
  workRemindEarlyMin: 10,
  wechatNotifyEnabled: false,
  aiUsageEnabled: false,
  petName: '桌宠',
}

export let cfg: AppConfig = DEFAULT_CONFIG

export function setCfg(next: AppConfig): void {
  cfg = next
}
