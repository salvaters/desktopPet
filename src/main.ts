import './pixi' // 必须最先导入：先挂载 window.PIXI 再让 live2d 插件求值
import * as PIXI from 'pixi.js'
import { MotionPriority } from 'pixi-live2d-display/cubism4'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { attachConsole } from '@tauri-apps/plugin-log'
import { StateMachine, HoverHide, type AppInfo } from './state'
import { MODEL_CALIB } from './modelCalibration'
import { cfg, setCfg, type AppConfig } from './config'
import { MODIFIER_CODES, handSide } from './keymap'
import { showFatal } from './fatal'
import { initOverlays, handleOverlayKey, tickOverlayFade, realignOverlays } from './overlays'
import {
  initModel,
  getModel,
  getModelId,
  isParamDriven,
  getDirUrl,
  loadModel,
  realignBackground,
} from './model'
import { initHud, updateWorkSchedule, refreshAiQuota } from './hud'
import { clamp1, setNormalizedParam, HEAD_FOLLOW_GAIN, type CoreModel } from './live2dParams'
import { windowGeo, syncWindowGeometry, refreshMonitor } from './windowGeo'
import { createLayout } from './layout'

void attachConsole() // webview console → 日志插件
// 禁用 WebView 默认右键菜单（右键由原生菜单接管：切换模型 / 设置…）
window.addEventListener('contextmenu', (e) => e.preventDefault())

const petWindow = getCurrentWindow()
const sm = new StateMachine()

const app = new PIXI.Application({
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundAlpha: 0, // 透明窗口的关键
  antialias: true,
  autoDensity: true,
  resolution: window.devicePixelRatio || 1,
})
document.body.appendChild(app.view as HTMLCanvasElement)
app.ticker.maxFPS = 60

// 模型 + 键帽层的共同根容器（悬停隐藏时整体淡出）
const petRoot = new PIXI.Container()
app.stage.addChild(petRoot)

let cursorLocal: { x: number; y: number } | null = null
let press: { x: number; y: number; t: number; part: string | null } | null = null
let ignoreCursor = false // 当前原生层的穿透状态
let chatWantsInteractive = false // 对话面板打开期间窗口强制可交互（面板在模型包围盒外）
let chatOpen = false // 对话面板打开期间窗口向上扩展 CHAT_ZONE_H 像素

const PAW_HOLD_MS = 180 // 非参数驱动模型的 motion 节奏用；参数驱动由键图跟随按压
const paw = { leftUntil: 0, rightUntil: 0 } // 参数驱动爪参数按下时长（与键图同步）

// ---------- 布局适配（layout.ts：包围盒 + 窗口收紧） ----------

const { layout, fit } = createLayout({
  getModel,
  realignOverlays,
  realignBackground,
  isChatOpen: () => chatOpen,
})

// ---------- M7：修饰键跟踪 + 悬停隐藏 ----------

const pressedModifiers = new Set<string>()

function modifierActive(): boolean {
  return cfg.holdModifier !== 'none' && pressedModifiers.has(cfg.holdModifier)
}

// 隐藏中穿透保持开启；交互逃逸键按住时永远可见可交互
const hover = new HoverHide(
  () => cfg.hoverHide && sm.state !== 'sleeping',
  () => cfg.hoverHideDelaySecs,
  modifierActive,
  (hidden) => {
    if (hidden) setIgnore(true) // hide 开始即穿透，不等淡出
  },
)

// ---------- 模块接线（单向依赖：main → model/overlays/hud） ----------

initOverlays({ getModel, getModelId, getDirUrl })
initModel({ getRoot: () => petRoot, fit })
const chat = initHud({
  setInteractive: (v) => {
    chatWantsInteractive = v
    if (v) {
      setIgnore(false)
      return
    }
    onMouseMove(cursorGlobal.x, cursorGlobal.y)
  },
  onOpenChange: (open) => {
    chatOpen = open
    fit() // 扩展/收回窗口空间
  },
})

// ---------- 窗口几何（windowGeo.ts） ----------

petWindow.onMoved(() => {
  void syncWindowGeometry(petWindow)
  void refreshMonitor()
})
petWindow.onScaleChanged(() => {
  void syncWindowGeometry(petWindow)
})

// ---------- 点击穿透 & 命中 ----------

function setIgnore(v: boolean): void {
  if (v === ignoreCursor) return
  ignoreCursor = v
  void invoke('set_ignore_cursor_events', { ignore: v }).catch(() => {})
}

/** 命中检测：优先用模型 HitAreas，退化到包围盒 */
function hitPart(x: number, y: number): string | null {
  const m = getModel()
  if (!m) return null
  const hits = m.hitTest(x, y)
  if (hits.length > 0) return hits[0]
  const b = m.getBounds()
  return b.contains(x, y) ? 'Body' : null
}

// ---------- 输入事件（来自 Rust 全局轮询，坐标已归一化为逻辑像素） ----------

// 全局鼠标状态（供 BongoCat 参数模型的鼠标手：ParamMouseX/Y + 左右键）
const cursorGlobal = { x: 0, y: 0 }
const mouseBtn = { left: false, right: false }
/** 平滑后的指针值 [-1,1]（BongoCat 约定：左/上 = +1，右/下 = -1） */
const pointer = { x: 0, y: 0, inited: false }

function onKey(code: string, down: boolean): void {
  if (MODIFIER_CODES.has(code)) {
    if (down) pressedModifiers.add(code)
    else pressedModifiers.delete(code)
    // 逃逸键按下时强制恢复可见可交互
    if (modifierActive()) hover.forceVisible(Date.now())
  }

  if (down) {
    sm.onKey()
    if (!isParamDriven() && sm.consumeTypingMotion()) playMotion('TapBody')
  }

  const side = handSide(code)
  if (!side) return

  // 爪子按下计时（参数驱动模型 → CatParamLeft/RightHandDown；motion 模型节奏用）
  if (down) {
    const until = Date.now() + PAW_HOLD_MS
    if (side === 'left') paw.leftUntil = until
    else paw.rightUntil = until
  }

  // motion 驱动模型（Hiyori 等）：无键覆盖层，到此为止
  if (!isParamDriven()) return

  handleOverlayKey(code, side, down)
}

function onMouseMove(x: number, y: number): void {
  sm.onActivity()
  cursorGlobal.x = x
  cursorGlobal.y = y
  const m = getModel()
  if (!m) return
  const lx = x - windowGeo.winLogical.x
  const ly = y - windowGeo.winLogical.y
  cursorLocal = { x: lx, y: ly }

  const inside = hitPart(lx, ly) !== null
  cursorInside = inside
  hover.feed(inside, Date.now())
  // 穿透总开关关闭 → 永远可交互；开启 → 悬停宠物身上 / 对话 UI 上（或按住逃逸键）才接收鼠标
  const interactive =
    chatWantsInteractive || chat.isHovering(lx, ly) || !cfg.clickThrough || ((inside || modifierActive()) && !hover.hidden)
  setIgnore(!interactive)

  // motion 驱动模型（Hiyori 等）用库内建的 focus 跟随附近光标；
  // 参数驱动模型在 ticker 里用全屏归一化指针直接写角度参数（见下方）
  if (!isParamDriven() && Math.abs(lx) < window.innerWidth * 3 && Math.abs(ly) < window.innerHeight * 3) {
    m.focus(lx, ly)
  }
}

function onMouseBtn(pressedDown: boolean, button: string): void {
  sm.onActivity()
  if (button === 'Left') mouseBtn.left = pressedDown
  else if (button === 'Right') mouseBtn.right = pressedDown
  if (button === 'Right') {
    // 右键点在宠物身上 → 弹出原生菜单（切换模型 / 设置 / 隐藏 / 退出）
    if (pressedDown && cursorLocal && hitPart(cursorLocal.x, cursorLocal.y) !== null) {
      void invoke('show_pet_menu')
    }
    return
  }
  if (button !== 'Left' || !cursorLocal) return
  const now = Date.now()
  if (pressedDown) {
    // 对话 UI（按钮/面板）上的按下不触发拖拽与拍一拍，让 DOM click 正常派发给按钮
    const part = chat.isHovering(cursorLocal.x, cursorLocal.y)
      ? null
      : hitPart(cursorLocal.x, cursorLocal.y)
    if (part) {
      press = { x: cursorLocal.x, y: cursorLocal.y, t: now, part }
      void invoke('start_window_drag').catch(() => {})
      sm.onDragStart()
    }
  } else if (press) {
    const dx = cursorLocal.x - press.x
    const dy = cursorLocal.y - press.y
    // 快速按下且几乎没移动 → 视为点击（拍拍宠物）
    if (now - press.t < 300 && Math.hypot(dx, dy) < 8) tap()
    press = null
    sm.onDragEnd()
  }
}

function tap(): void {
  if (sm.state === 'sleeping') sm.wake()
  playMotion('TapBody')
}

function playMotion(group: string): void {
  const m = getModel()
  if (!m || sm.state === 'sleeping') return
  const index = Math.floor(Math.random() * 3)
  m.motion(group, index, MotionPriority.NORMAL).catch(() => {
    // 参数驱动模型没有动作组等情况，静默忽略（M6 接参数驱动）
  })
}

// ---------- 事件桥接 ----------

interface MouseEvt {
  x: number
  y: number
}
interface BtnEvt {
  pressed: boolean
  button: string
}

listen<MouseEvt>('pet:mouse', ({ payload }) => onMouseMove(payload.x, payload.y))
listen<BtnEvt>('pet:mouse-btn', ({ payload }) => onMouseBtn(payload.pressed, payload.button))
listen<{ key: string }>('pet:key', () => {
  sm.onKey()
  if (sm.consumeTypingMotion()) playMotion('TapBody')
})
listen<{ code: string; down: boolean }>('pet:key-event', ({ payload }) =>
  onKey(payload.code, payload.down),
)
listen<AppInfo>('pet:app', ({ payload }) => sm.onApp(payload))
listen<string>('pet:model-changed', ({ payload }) => {
  void loadModel(String(payload))
})
listen<AppConfig>('pet:config-changed', ({ payload }) => {
  setCfg(payload)
  fit() // 缩放等立即生效
  updateWorkSchedule(new Date())
  void refreshAiQuota() // AI 用量开关切换立即生效
})
listen<string>('pet:input-error', ({ payload }) => {
  console.warn('[pet] 全局输入监听失败:', payload)
})

// FPS 分档巡检
setInterval(() => {
  app.ticker.maxFPS = sm.tick(Date.now())
}, 500)

// 每帧：悬停隐藏推进 + 爪参数写入（evaluate 顺序契约：在模型自身 update 前写入输入意图，
// motion/breath 不触碰 CatParam* 参数，不会被覆盖）+ 键帽淡出
let cursorInside = false // 由 onMouseMove 更新，ticker 里持续喂给 hover（鼠标静止时也要计时）
let lastTickAt = Date.now()

app.ticker.add(() => {
  const m = getModel()
  if (!m) return
  const now = Date.now()

  hover.feed(cursorInside, now)
  petRoot.alpha = hover.tick(now)

  if (isParamDriven()) {
    const core = (m.internalModel as unknown as { coreModel?: CoreModel }).coreModel
    if (core) {
      // 逐模型校准参数（见 modelCalibration.ts：方向系数 / 手位置 / 键盘手参数）
      const cal = MODEL_CALIB[getModelId()]
      const sleeping = sm.state === 'sleeping'
      // 键盘按压手：按模型校准（keyParam 默认 left；主键区→主参数，方向键→另一只）
      const keySide = cal?.keyParam ?? 'left'
      const primaryDown = keySide === 'right' ? 'CatParamRightHandDown' : 'CatParamLeftHandDown'
      const secondaryDown = keySide === 'right' ? 'CatParamLeftHandDown' : 'CatParamRightHandDown'
      setNormalizedParam(core, primaryDown, !sleeping && now < paw.leftUntil ? 1 : 0)
      setNormalizedParam(core, secondaryDown, !sleeping && now < paw.rightUntil ? 1 : 0)

      // 鼠标手跟随全局指针（BongoCat 归一化：左/上 = +1，右/下 = -1），带阻尼平滑
      const rect = windowGeo.monitorRect
      const nx = clamp1(1 - 2 * ((cursorGlobal.x - rect.x) / rect.w))
      const ny = clamp1(1 - 2 * ((cursorGlobal.y - rect.y) / rect.h))
      if (!pointer.inited) {
        pointer.x = nx
        pointer.y = ny
        pointer.inited = true
      } else {
        const dt = Math.min(100, now - lastTickAt)
        const k = 1 - Math.pow(0.75, dt / 16.67) // 60fps 时每帧 25% 收敛
        pointer.x += (nx - pointer.x) * k
        pointer.y += (ny - pointer.y) * k
      }
      setNormalizedParam(core, 'ParamMouseX', (cal?.mx ?? -1) * pointer.x)
      setNormalizedParam(core, 'ParamMouseY', (cal?.my ?? 1) * pointer.y)
      setNormalizedParam(core, 'ParamMouseLeftDown', mouseBtn.left ? 1 : 0)
      setNormalizedParam(core, 'ParamMouseRightDown', mouseBtn.right ? 1 : 0)

      // 头部/眼睛跟随全屏指针（BongoCat 同款思路 + 增益放大偏转幅度）
      // 该素材头部 X 方向与归一化约定相反（+ 值头往左看），取反
      const hx = clamp1(-pointer.x * HEAD_FOLLOW_GAIN)
      const hy = clamp1(pointer.y * HEAD_FOLLOW_GAIN)
      setNormalizedParam(core, 'ParamAngleX', hx)
      setNormalizedParam(core, 'ParamAngleY', hy)
      setNormalizedParam(core, 'ParamAngleZ', -hx * hy)
      setNormalizedParam(core, 'ParamEyeBallX', hx)
      setNormalizedParam(core, 'ParamEyeBallY', hy)
    }
  }
  lastTickAt = now
  tickOverlayFade(now)
})

// ---------- 页面级错误可视化 ----------

window.addEventListener('error', (e) => showFatal(`error: ${e.message}`))
window.addEventListener('unhandledrejection', (e) =>
  showFatal(`rejection: ${String(e.reason)}`),
)

async function boot(): Promise<void> {
  await syncWindowGeometry(petWindow)
  await refreshMonitor()
  try {
    setCfg(await invoke<AppConfig>('get_config'))
  } catch (e) {
    showFatal(`get_config 失败: ${String(e)}`)
    console.warn('[pet] 读取配置失败，使用默认值:', e)
  }
  await loadModel(cfg.activeModel)
  if (!getModel()) showFatal('模型未加载（loadModel 内部失败，见上方/控制台日志）')
  updateWorkSchedule(new Date())
  void refreshAiQuota()
}

window.addEventListener('resize', () => {
  app.renderer.resize(window.innerWidth, window.innerHeight)
  layout()
})

void boot()
