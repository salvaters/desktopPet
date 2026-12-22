/**
 * 宠物状态机：把底层输入事件（键盘 / 前台应用 / 拖拽 / 空闲）
 * 翻译成宠物状态，再由渲染层映射为 Live2D 动作与 FPS 分档。
 */
export type PetState = 'idle' | 'typing' | 'working' | 'sleeping' | 'dragging'

export interface AppInfo {
  /** 前台应用显示名，如 "Code"、"Xcode" */
  name: string
  /** 包标识 / 进程名，如 "com.microsoft.VSCode" */
  bundleId: string
}

/** 判定"工作"状态的 IDE 关键词（小写匹配 bundleId 或名称） */
const IDE_PATTERNS = [
  'xcode', 'code', 'vscode', 'idea', 'jetbrains', 'webstorm',
  'pycharm', 'goland', 'clion', 'rider', 'sublime', 'neovim',
]

const SLEEP_AFTER_MS = 10 * 60 * 1000 // 空闲 10 分钟入睡
const TYPING_HOLD_MS = 600 // 停止输入 600ms 后退出打字态
const TYPING_MOTION_INTERVAL = 700 // 打字动作节流

export class StateMachine {
  state: PetState = 'idle'

  private lastInputAt = Date.now()
  private typingUntil = 0
  private lastTypingMotionAt = 0
  private lastApp: AppInfo | null = null
  private preDrag: PetState = 'idle'

  /** 当前前台应用是否是 IDE（→ working 态） */
  get isIdeTask(): boolean {
    if (!this.lastApp) return false
    const id = this.lastApp.bundleId.toLowerCase()
    const name = this.lastApp.name.toLowerCase()
    return IDE_PATTERNS.some((p) => id.includes(p) || name.includes(p))
  }

  /** 任意全局输入活动（含鼠标），睡梦中会被唤醒 */
  onActivity(): void {
    this.lastInputAt = Date.now()
    if (this.state === 'sleeping') this.wake()
  }

  onKey(): void {
    this.onActivity()
    this.typingUntil = Date.now() + TYPING_HOLD_MS
    if (this.state === 'idle' || this.state === 'working') this.state = 'typing'
  }

  /** 打字态期间按节流间隔索取一次动画播放许可 */
  consumeTypingMotion(): boolean {
    const now = Date.now()
    if (now >= this.typingUntil) return false
    if (now - this.lastTypingMotionAt < TYPING_MOTION_INTERVAL) return false
    this.lastTypingMotionAt = now
    return true
  }

  onApp(info: AppInfo): void {
    this.lastApp = info
    if (this.state === 'idle') this.state = this.isIdeTask ? 'working' : 'idle'
  }

  onDragStart(): void {
    if (this.state !== 'dragging') this.preDrag = this.state
    this.state = 'dragging'
  }

  onDragEnd(): void {
    if (this.state !== 'dragging') return
    this.state = this.preDrag === 'sleeping' ? 'idle' : this.preDrag
  }

  wake(): void {
    if (this.state === 'sleeping') this.state = 'idle'
    this.lastInputAt = Date.now()
  }

  /** 定时巡检状态转移，返回当前 FPS 上限（渲染层用它做分档） */
  tick(now: number): number {
    if (this.state === 'dragging') return this.fps()
    if (now - this.lastInputAt >= SLEEP_AFTER_MS) {
      this.state = 'sleeping'
    } else if (this.state === 'typing' && now >= this.typingUntil) {
      this.state = this.isIdeTask ? 'working' : 'idle'
    } else if (this.state === 'working' && !this.isIdeTask) {
      this.state = 'idle'
    } else if (this.state === 'idle' && this.isIdeTask) {
      this.state = 'working'
    }
    return this.fps()
  }

  fps(): number {
    switch (this.state) {
      case 'sleeping':
        return 12
      case 'working':
        return 30
      default:
        return 60
    }
  }
}

/** 淡出时长（ms），参照 BongoCat HOVER_FADE_DURATION */
const HOVER_FADE_MS = 300

/**
 * 悬停隐藏控制器（参照 BongoCat hover.rs 行为契约）：
 * - 悬停 N 秒 → 隐藏（hide 开始即穿透，不等淡出结束）
 * - 鼠标离开 → 立即恢复
 * - 交互逃逸键按住 → 永远可见可交互
 * - fade 是绝对经过时间的函数，与帧率无关
 */
export class HoverHide {
  hidden = false
  alpha = 1

  private hoverStart: number | null = null
  private fadeStart = 0
  private fadeDir: 'in' | 'out' | null = null

  constructor(
    private enabled: () => boolean,
    private delaySecs: () => number,
    private modifierActive: () => boolean,
    private onHiddenChanged: (hidden: boolean) => void,
  ) {}

  /** 鼠标在宠物身上时喂 inside=true */
  feed(inside: boolean, now: number): void {
    if (this.modifierActive() || !this.enabled() || !inside) {
      this.hoverStart = null
      if (this.hidden) this.setHidden(false, now)
      return
    }
    if (this.hoverStart === null) this.hoverStart = now
    if (!this.hidden && now - this.hoverStart >= this.delaySecs() * 1000) {
      this.setHidden(true, now)
    }
  }

  /** 每帧推进淡出，返回当前 alpha */
  tick(now: number): number {
    if (this.fadeDir !== null) {
      const t = Math.min(1, (now - this.fadeStart) / HOVER_FADE_MS)
      this.alpha = this.fadeDir === 'out' ? 1 - t : t
      if (t >= 1) this.fadeDir = null
    }
    return this.alpha
  }

  /** 交互逃逸键按下时：立即恢复可见 */
  forceVisible(now: number): void {
    this.hoverStart = null
    if (this.hidden) this.setHidden(false, now)
  }

  private setHidden(h: boolean, now: number): void {
    if (this.hidden === h) return
    this.hidden = h
    this.fadeStart = now
    this.fadeDir = h ? 'out' : 'in'
    this.onHiddenChanged(h)
  }
}
