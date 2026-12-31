/**
 * 全局配置：Rust 侧 AppConfig 的镜像 + 前端共享的 ModelInfo/QuotaInfo 类型。
 * `cfg` 用 live binding 导出，各模块 import 后始终读到最新值；
 * 只有 setCfg 能整体替换（pet:config-changed / boot 两条路径）。
 */

export interface AppConfig {
  schemaVersion: number
  activeModel: string
  alwaysOnTop: boolean
  clickThrough: boolean
  hoverHide: boolean
  hoverHideDelaySecs: number
  holdModifier: string
  soundEnabled: boolean
  soundVolume: number
  pomodoroWorkMin: number
  pomodoroBreakMin: number
  language: string
  gamepadEnabled: boolean
  workEnabled: boolean
  workStart: string
  workEnd: string
  workDays: number[]
  workRemindEarlyMin: number
  wechatNotifyEnabled: boolean
  aiUsageEnabled: boolean
  petName: string
}

export interface ModelInfo {
  id: string
  name: string
  kind: 'builtin' | 'installed'
  active: boolean
  cover: string | null
  modelPath: string
  modelDir: string
  parameterDriven: boolean
}

export interface QuotaInfo {
  fiveHourUsedRatio: number
  fiveHourResetInSecs: number
  monthUsedRatio: number
  monthResetInSecs: number
}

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
