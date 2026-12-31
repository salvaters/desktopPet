/**
 * 前后端共享的数据类型（Rust 侧 AppConfig/list_models/list_plugins/pomodoro 的镜像）。
 * pet 主窗口与 settings 设置窗口都从这里取，避免两处重复定义漂移。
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
  language: string // 已废弃（仅中文），保留字段兼容旧配置文件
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

export interface PluginInfo {
  id: string
  enabled: boolean
}

export interface PomodoroStatus {
  phase: 'work' | 'break' | 'idle'
  remaining?: number
}
