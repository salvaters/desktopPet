import './pixi' // 必须最先导入：先挂载 window.PIXI 再让 live2d 插件求值
import * as PIXI from 'pixi.js'
import { Cubism4ModelSettings, Live2DModel, MotionPriority } from 'pixi-live2d-display/cubism4'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { currentMonitor, getCurrentWindow } from '@tauri-apps/api/window'
import { attachConsole } from '@tauri-apps/plugin-log'
import { StateMachine, HoverHide, type AppInfo } from './state'
import { initChat, CHAT_ZONE_H } from './chat'
import { MODEL_CALIB } from './modelCalibration'

void attachConsole() // webview console → 日志插件
// 禁用 WebView 默认右键菜单（右键由原生菜单接管：切换模型 / 设置…）
window.addEventListener('contextmenu', (e) => e.preventDefault())

const petWindow = getCurrentWindow()
const sm = new StateMachine()

interface AppConfig {
  schemaVersion: number
  activeModel: string
  alwaysOnTop: boolean
  clickThrough: boolean
  hoverHide: boolean
  hoverHideDelaySecs: number
  holdModifier: string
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

interface ModelInfo {
  id: string
  name: string
  kind: 'builtin' | 'installed'
  active: boolean
  cover: string | null
  modelPath: string
  modelDir: string
  parameterDriven: boolean
}

let cfg: AppConfig = {
  schemaVersion: 1,
  activeModel: 'builtin:hiyori',
  alwaysOnTop: true,
  clickThrough: true,
  hoverHide: false,
  hoverHideDelaySecs: 10,
  holdModifier: 'ShiftLeft',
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

let model: Live2DModel | null = null
let winLogical = { x: 0, y: 0 }
let scale = 1
let cursorLocal: { x: number; y: number } | null = null
let press: { x: number; y: number; t: number; part: string | null } | null = null
let ignoreCursor = false // 当前原生层的穿透状态
let chatWantsInteractive = false // 对话面板打开期间窗口强制可交互（面板在模型包围盒外）
let chatOpen = false // 对话面板打开期间窗口向上扩展 CHAT_ZONE_H 像素
let loadSeq = 0 // 模型加载序号（防并发切换的旧结果覆盖新模型）

// ---------- 参数驱动爪动画 + 键覆盖贴图层（BongoCat 模型） ----------

let currentModelId = ''
let currentParamDriven = false
let currentDirUrl = ''
let overlayLayer: PIXI.Container | null = null
const PAW_HOLD_MS = 180 // 非参数驱动模型的 motion 节奏用；参数驱动由键图跟随按压
const paw = { leftUntil: 0, rightUntil: 0 } // 参数驱动爪参数按下时长（与键图同步）

/**
 * Web code → 爪/键图目录。BongoCat 约定：
 * 主键盘区所有键（字母/数字/修饰键/功能键/空格…）→ left-keys（左手爪）；
 * 方向键簇 → right-keys（右手爪）。
 */
function handSide(code: string): 'left' | 'right' | null {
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

function keyNames(code: string): string[] {
  const alias = KEY_NAME_ALIASES[code]
  if (alias) return alias
  if (/^Numpad[0-9]$/.test(code)) {
    return [`Kp${code.slice(-1)}`, code]
  }
  const stripped = code.replace(/(Left|Right)$/, '')
  return [...new Set([code, stripped])]
}

const keycapTexCache = new Map<string, Promise<PIXI.Texture | null>>()

function keycapTex(code: string, side: 'left' | 'right'): Promise<PIXI.Texture | null> {
  const key = `${side}:${code}`
  let p = keycapTexCache.get(key)
  if (p) return p
  p = (async () => {
    if (!currentDirUrl) return null
    for (const name of keyNames(code)) {
      const url = `${currentDirUrl}resources/${side}-keys/${encodeURIComponent(name)}.png`
      try {
        return await PIXI.Texture.fromURL(url)
      } catch {
        // 模型没提供这个键的贴图，试下一个候选名
      }
    }
    return null
  })()
  keycapTexCache.set(key, p)
  return p
}

/**
 * 键图是整帧画布尺寸（1400×1400）的透明贴图：键气泡 + 按在键盘上的手都画在
 * 画面里的正确位置。所以必须与模型同变换叠加（不能缩放/挪位）。
 */
interface ActiveOverlay {
  sp: PIXI.Sprite
  releasedAt: number | null
}
const activeOverlays = new Map<string, ActiveOverlay>()

/**
 * 把整帧贴图（background.png / 键覆盖层）拉伸对齐到模型画布帧：
 * 这些贴图的自然尺寸原本等于画布尺寸，但导入时大图（>2048）会被降采样，
 * 所以按 canvasW/canvasH 归一化缩放，而不是直接用 m.scale。
 */
function alignToCanvas(sp: PIXI.Sprite, m: Live2DModel): void {
  const tw = sp.texture.width
  const th = sp.texture.height
  if (!tw || !th) return
  const sx = m.scale.x
  const sy = m.scale.y
  const canvasW = m.width / sx
  const canvasH = m.height / sy
  sp.anchor.set(0, 0)
  sp.scale.set((sx * canvasW) / tw, (sy * canvasH) / th)
  sp.position.set(m.x, m.y)
}

/** 兼容旧调用名 */
function alignOverlay(sp: PIXI.Sprite, m: Live2DModel): void {
  alignToCanvas(sp, m)
}

// ---------- 合成字母气泡（模型键贴图无气泡 / 缺键贴图时兜底） ----------

interface ActiveBubble {
  node: PIXI.Container
  fx: number
  fy: number
  releasedAt: number | null
}
const activeBubbles = new Map<string, ActiveBubble>()
/** 气泡在画布中的锚点（0-1，与其他模型自带的气泡位置一致：头部左上方） */
const BUBBLE_FX = 0.155
const BUBBLE_FY = 0.225

/** Web code → 气泡显示的文字 */
function keyLabel(code: string): string {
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

function placeBubble(b: ActiveBubble, m: Live2DModel): void {
  const sx = m.scale.x
  const sy = m.scale.y
  const canvasW = m.width / sx
  const canvasH = m.height / sy
  b.node.scale.set(sx)
  b.node.position.set(m.x + b.fx * canvasW * sx, m.y + b.fy * canvasH * sy)
}

function showBubble(code: string, m: Live2DModel): void {
  if (!overlayLayer) return
  const existing = activeBubbles.get(code)
  if (existing) {
    existing.releasedAt = null
    return
  }
  const canvasW = m.width / m.scale.x
  const canvasH = m.height / m.scale.y
  const R = Math.min(canvasW, canvasH) * 0.075
  const node = new PIXI.Container()
  const g = new PIXI.Graphics()
  g.beginFill(0xffffff, 1).lineStyle(R * 0.09, 0x2b2b2b, 1).drawCircle(0, 0, R).endFill()
  node.addChild(g)
  const label = keyLabel(code)
  const fs =
    label.length <= 1 ? R * 1.15 : label.length === 2 ? R * 0.95 : label.length === 3 ? R * 0.75 : R * 0.6
  const t = new PIXI.Text(label, {
    fontFamily: '-apple-system, "Helvetica Neue", "PingFang SC", Arial, sans-serif',
    fontSize: fs,
    fontWeight: '700',
    fill: 0x2b2b2b,
  })
  t.anchor.set(0.5, 0.5)
  node.addChild(t)
  overlayLayer.addChild(node)
  const b: ActiveBubble = { node, fx: BUBBLE_FX, fy: BUBBLE_FY, releasedAt: null }
  placeBubble(b, m)
  activeBubbles.set(code, b)
}

// 模型背景层（resources/background.png：键盘/鼠标垫底图，绘制在模型下方）
let bgSprite: PIXI.Sprite | null = null

// ---------- M7：修饰键跟踪 + 悬停隐藏 ----------

const MODIFIER_CODES = new Set([
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
  'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight',
])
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

function onKey(code: string, down: boolean): void {
  if (MODIFIER_CODES.has(code)) {
    if (down) pressedModifiers.add(code)
    else pressedModifiers.delete(code)
    // 逃逸键按下时强制恢复可见可交互
    if (modifierActive()) hover.forceVisible(Date.now())
  }

  if (down) {
    sm.onKey()
    if (!currentParamDriven && sm.consumeTypingMotion()) playMotion('TapBody')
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
  if (!currentParamDriven) return

  if (!overlayLayer) return
  const key = `${side}:${code}`

  if (down) {
    const existing = activeOverlays.get(key)
    if (existing) {
      existing.releasedAt = null
      return
    }
    void (async () => {
      const m = model
      if (!m || !overlayLayer) return
      const cal = MODEL_CALIB[currentModelId]
      const tex = await keycapTex(code, side)
      if (model !== m) return
      let spriteTex: PIXI.Texture | null = tex
      // 缺键贴图：借本模型的无气泡手图兜底（仅无气泡模型，避免把别的键气泡带进来）
      if (!spriteTex && cal?.bubble === false && cal.handFallback) {
        try {
          spriteTex = await PIXI.Texture.fromURL(
            `${currentDirUrl}resources/${side}-keys/${encodeURIComponent(cal.handFallback)}`,
          )
        } catch {
          spriteTex = null
        }
      }
      if (model !== m) return
      if (spriteTex && overlayLayer) {
        const sp = new PIXI.Sprite(spriteTex)
        alignOverlay(sp, m)
        overlayLayer.addChild(sp)
        const prev = activeOverlays.get(key)
        if (prev) prev.sp.destroy()
        activeOverlays.set(key, { sp, releasedAt: null })
      }
      // 模型自带贴图没有字母气泡、或整张键图缺失 → 合成一个字母气泡
      if (cal?.bubble === false || !tex) {
        showBubble(code, m)
      }
    })()
    return
  }

  // 抬起：短暂淡出后移除
  const existing = activeOverlays.get(key)
  if (existing && existing.releasedAt === null) {
    existing.releasedAt = Date.now()
  }
  const bubble = activeBubbles.get(code)
  if (bubble && bubble.releasedAt === null) {
    bubble.releasedAt = Date.now()
  }
}

// ---------- 窗口几何 ----------

async function syncWindowGeometry(): Promise<void> {
  const pos = await petWindow.outerPosition()
  scale = await petWindow.scaleFactor()
  winLogical = { x: pos.x / scale, y: pos.y / scale }
}

petWindow.onMoved(() => {
  void syncWindowGeometry()
  void refreshMonitor()
})
petWindow.onScaleChanged(() => {
  void syncWindowGeometry()
})

// ---------- 点击穿透 & 命中 ----------

function setIgnore(v: boolean): void {
  if (v === ignoreCursor) return
  ignoreCursor = v
  void invoke('set_ignore_cursor_events', { ignore: v }).catch(() => {})
}

/** 命中检测：优先用模型 HitAreas，退化到包围盒 */
function hitPart(x: number, y: number): string | null {
  const m = model
  if (!m) return null
  const hits = m.hitTest(x, y)
  if (hits.length > 0) return hits[0]
  const b = m.getBounds()
  return b.contains(x, y) ? 'Body' : null
}

// ---------- 模型加载（motion 驱动 / 参数驱动统一入口） ----------

function modelUrl(info: ModelInfo): string {
  return info.kind === 'builtin' ? info.modelPath : convertFileSrc(info.modelPath)
}

/**
 * 关键修复：convertFileSrc 把整条路径编码成 asset URL 的单一段，
 * pixi-live2d-display 以 model3.json URL 为基准做相对解析会推出错误路径
 * （asset://localhost/cat.8192/texture_00 → scope 403）。
 * 所以加载前把 model3.json 里所有文件引用重写成绝对 URL。
 */
function joinUrl(dirUrl: string, rel: string): string {
  const parts = rel
    .replace(/\\/g, '/')
    .split('/')
    .filter((p) => p !== '' && p !== '.')
  return dirUrl.replace(/\/?$/, '/') + parts.map(encodeURIComponent).join('/')
}

const ABSOLUTE_URL_RE = /^(https?|asset|data|blob):/

function absolutizeFileRefs(node: unknown, dirUrl: string): void {
  if (Array.isArray(node)) {
    node.forEach((item, i) => {
      if (typeof item === 'string' && !ABSOLUTE_URL_RE.test(item)) node[i] = joinUrl(dirUrl, item)
      else if (item && typeof item === 'object') absolutizeFileRefs(item, dirUrl)
    })
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (typeof v === 'string' && !ABSOLUTE_URL_RE.test(v)) {
        ;(node as Record<string, unknown>)[k] = joinUrl(dirUrl, v)
      } else if (v && typeof v === 'object') {
        absolutizeFileRefs(v, dirUrl)
      }
    }
  }
}

async function loadModel(id: string): Promise<void> {
  const seq = ++loadSeq
  try {
    const models = await invoke<ModelInfo[]>('list_models')
    const info = models.find((m) => m.id === id)
    if (!info) throw new Error(`模型不存在: ${id}`)

    const url = modelUrl(info)
    // 引用基准目录 = model3.json 所在目录（导入的 zip 常带一层嵌套子目录，
    // 不能用模型根目录 modelDir，否则相对路径解析出的资源 404）
    const model3Dir = info.modelPath.replace(/[^/]*$/, '').replace(/\/+$/, '')
    const dirUrl =
      info.kind === 'builtin'
        ? info.modelPath.replace(/[^/]*$/, '') // /models/hiyori/
        : convertFileSrc(model3Dir).replace(/\/?$/, '/')

    const json = (await (await fetch(url)).json()) as Record<string, unknown>
    if (json.FileReferences) absolutizeFileRefs(json.FileReferences, dirUrl)
    // Cubism4ModelSettings 构造校验要求 settings 自带 url 字段（用于文件解析基准）
    json.url = url

    const settings = new Cubism4ModelSettings(json as never)

    const next = await Live2DModel.from(settings, {
      autoInteract: false, // 交互全部走全局输入流，禁用 PIXI 内建交互避免双通道
    })
    if (seq !== loadSeq) {
      next.destroy({ children: true, texture: true, baseTexture: true }) // 已有更新的加载请求，丢弃本结果
      return
    }
    const old = model
    model = next
    currentModelId = info.id
    currentParamDriven = info.parameterDriven
    currentDirUrl = dirUrl
    petRoot.addChild(model)
    // 背景层（BongoCat 约定：resources/background.png 绘于模型下方，键盘/鼠标垫在此）
    void (async () => {
      try {
        const tex = await PIXI.Texture.fromURL(joinUrl(dirUrl, 'resources/background.png'))
        if (seq !== loadSeq || model !== next) {
          tex.destroy(true)
          return
        }
        const sp = new PIXI.Sprite(tex)
        alignToCanvas(sp, next)
        petRoot.addChildAt(sp, 0)
        bgSprite?.destroy()
        bgSprite = sp
      } catch {
        // 无背景图（如内置 Hiyori / 官方示例模型）：忽略
      }
    })()
    // 键帽层放模型之上
    clearOverlays()
    if (!overlayLayer) overlayLayer = new PIXI.Container()
    petRoot.addChild(overlayLayer)
    fit()
    // 首帧更新后再按真实顶点包围盒校准一次（加载瞬间顶点可能尚未求值）
    requestAnimationFrame(() => {
      if (model === next) fit()
    })
    console.log('[pet] model loaded:', info.id, 'parameterDriven =', info.parameterDriven)
    old?.destroy({ children: true, texture: true, baseTexture: true })
  } catch (e) {
    if (seq === loadSeq) {
      console.error('[pet] 模型加载失败:', e)
      showFatal(`loadModel(${id}) 失败: ${String(e)}`)
    }
  }
}

// ---------- 输入事件（来自 Rust 全局轮询，坐标已归一化为逻辑像素） ----------

// 全局鼠标状态（供 BongoCat 参数模型的鼠标手：ParamMouseX/Y + 左右键）
const cursorGlobal = { x: 0, y: 0 }
const mouseBtn = { left: false, right: false }
let monitorRect = { x: 0, y: 0, w: 1920, h: 1080 }
/** 平滑后的指针值 [-1,1]（BongoCat 约定：左/上 = +1，右/下 = -1） */
const pointer = { x: 0, y: 0, inited: false }

async function refreshMonitor(): Promise<void> {
  try {
    const mon = await currentMonitor()
    if (!mon) return
    const sf = mon.scaleFactor || 1
    monitorRect = {
      x: mon.position.x / sf,
      y: mon.position.y / sf,
      w: mon.size.width / sf,
      h: mon.size.height / sf,
    }
  } catch {
    // 保持默认值
  }
}

function onMouseMove(x: number, y: number): void {
  sm.onActivity()
  cursorGlobal.x = x
  cursorGlobal.y = y
  const m = model
  if (!m) return
  const lx = x - winLogical.x
  const ly = y - winLogical.y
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
  if (!currentParamDriven && Math.abs(lx) < window.innerWidth * 3 && Math.abs(ly) < window.innerHeight * 3) {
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
    const part = hitPart(cursorLocal.x, cursorLocal.y)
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
  if (!model || sm.state === 'sleeping') return
  const index = Math.floor(Math.random() * 3)
  model.motion(group, index, MotionPriority.NORMAL).catch(() => {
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
  cfg = payload
  fit() // 缩放等立即生效
  updateWorkSchedule(new Date())
  void refreshAiQuota() // AI 用量开关切换立即生效
})

// ---------- HUD 徽章（番茄钟 + 插件通知） ----------

const hudEl = document.createElement('div')
hudEl.style.cssText =
  'position:fixed;left:6px;right:6px;top:4px;display:flex;flex-wrap:wrap;gap:4px;justify-content:space-between;align-items:flex-start;pointer-events:none;z-index:500;font:11px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif'
const pillCss =
  'background:rgba(20,20,24,0.72);color:#fff;padding:2px 8px;border-radius:999px;display:none'
const pomoBadge = document.createElement('div')
pomoBadge.style.cssText = pillCss
const workBadge = document.createElement('div')
workBadge.style.cssText = pillCss + ';color:#7ee787'
// AI 用量徽章（设置里开启）：与工作徽章同款展示，点击手动刷新
const aiBadge = document.createElement('div')
aiBadge.style.cssText = pillCss + ';color:#7ee787;cursor:pointer;display:none'
const pluginBadge = document.createElement('div')
pluginBadge.style.cssText = pillCss + ';color:#ffd166'
hudEl.append(workBadge, aiBadge, pluginBadge, pomoBadge)
document.body.appendChild(hudEl)

// 对话面板（Claude）：打开时窗口向上扩展出聊天区（fit 内读 chatOpen），
// 面板占据扩展区域不遮挡模型；徽章在面板打开时收纳进其状态行（setBadgesVisible）
const hudBadges = [workBadge, aiBadge, pluginBadge, pomoBadge]
const badgeDisplayCache = new Map<HTMLElement, string>()
const chat = initChat({
  hud: hudEl,
  language: () => cfg.language,
  petName: () => cfg.petName,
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
  setBadgesVisible: (visible) => {
    for (const b of hudBadges) {
      if (visible) {
        b.style.display = badgeDisplayCache.get(b) ?? ''
        badgeDisplayCache.delete(b)
      } else {
        badgeDisplayCache.set(b, b.style.display)
        b.style.display = 'none'
      }
    }
  },
  getStatusText: () => {
    // 徽章被面板临时隐藏时，真实可见性以暂存的 display 为准（当前 style 已被置为 none）
    const isVisible = (b: HTMLElement): boolean =>
      badgeDisplayCache.has(b)
        ? (badgeDisplayCache.get(b) ?? 'none') !== 'none'
        : b.style.display !== 'none'
    const parts: string[] = []
    if (isVisible(workBadge) && workBadge.textContent) parts.push(workBadge.textContent)
    if (isVisible(aiBadge) && aiBadge.textContent) parts.push(aiBadge.textContent)
    return parts.length > 0 ? parts.join('　') : null
  },
})

function fmtSecs(s: number): string {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

listen<{ phase: string; remaining?: number }>('pet:pomodoro', ({ payload }) => {
  if (payload.phase === 'idle' || payload.remaining === undefined) {
    pomoBadge.style.display = 'none'
    return
  }
  pomoBadge.textContent = `${
    cfg.language === 'en-US'
      ? payload.phase === 'work'
        ? 'Focus'
        : 'Break'
      : payload.phase === 'work'
        ? '专注'
        : '休息'
  } ${fmtSecs(payload.remaining!)}`
  pomoBadge.style.display = 'block'
})

// 插件 HUD 通知（文案 key → 前端 i18n）
const PLUGIN_HUD_TEXT: Record<string, Record<string, string>> = {
  takeBreak: {
    'zh-CN': '该休息一下啦，喝口水吧 ~',
    'en-US': 'Time for a break — hydrate!',
  },
}
let pluginHideTimer = 0
function showNotice(text: string, durationMs = 12000): void {
  // 带桌宠昵称前缀：如「小喵：上班啦！…」
  const name = (cfg.petName ?? '').trim()
  pluginBadge.textContent = name ? `${name}${cfg.language === 'en-US' ? ': ' : '：'}${text}` : text
  pluginBadge.style.display = 'block'
  window.clearTimeout(pluginHideTimer)
  pluginHideTimer = window.setTimeout(() => {
    pluginBadge.style.display = 'none'
  }, durationMs)
}
listen<{ textKey: string; durationMs?: number }>('pet:plugin-hud', ({ payload }) => {
  showNotice(
    PLUGIN_HUD_TEXT[payload.textKey]?.[cfg.language] ?? payload.textKey,
    payload.durationMs ?? 15000,
  )
})

// 微信消息提醒（系统通知监听）
listen<{ title: string; body: string }>('pet:wechat', ({ payload }) => {
  const zh = cfg.language !== 'en-US'
  const title = (payload.title ?? '').trim()
  const body = (payload.body ?? '').trim()
  const text = [title, body].filter(Boolean).join(zh ? '：' : ': ')
  if (text) showNotice(`💬 ${text}`, 15000)
})
listen<string>('pet:input-error', ({ payload }) => {
  console.warn('[pet] 全局输入监听失败:', payload)
})

// ---------- 上下班作息（工作时段提醒 / 状态徽章 / 提前下班） ----------

const WORK_EARLY_OFF_KEY = 'workEarlyOffDate'
const workSeen = new Set<string>() // `${date}:${event}` 每日去重

function workTodayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function parseHm(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim())
  if (!m) return null
  const h = Number(m[1])
  const mm = Number(m[2])
  if (h > 23 || mm > 59) return null
  return h * 60 + mm
}

function fmtRemain(mins: number): string {
  const zh = cfg.language !== 'en-US'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (zh) return h > 0 ? `${h}小时${m}分` : `${m}分`
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function updateWorkSchedule(now: Date): void {
  const zh = cfg.language !== 'en-US'
  const start = parseHm(cfg.workStart)
  const end = parseHm(cfg.workEnd)
  if (!cfg.workEnabled || start === null || end === null || start >= end) {
    workBadge.style.display = 'none'
    return
  }
  const date = workTodayKey(now)
  for (const k of [...workSeen]) if (!k.startsWith(`${date}:`)) workSeen.delete(k)
  const markOnce = (k: string): boolean => {
    const key = `${date}:${k}`
    if (workSeen.has(key)) return false
    workSeen.add(key)
    return true
  }
  const setBadge = (text: string): void => {
    workBadge.textContent = text
    workBadge.style.display = 'block'
  }
  const day = ((now.getDay() + 6) % 7) + 1 // 1=周一 … 7=周日
  if (!cfg.workDays.includes(day)) {
    setBadge(zh ? '今日休息日' : 'Day off')
    return
  }
  if (localStorage.getItem(WORK_EARLY_OFF_KEY) === date) {
    setBadge(zh ? '已提前下班' : 'Left early')
    return
  }
  const t = now.getHours() * 60 + now.getMinutes()
  const early = cfg.workRemindEarlyMin
  if (t < start) {
    setBadge((zh ? '距上班 ' : 'Work in ') + fmtRemain(start - t))
    if (early > 0 && t >= start - early && markOnce('soon-start')) {
      showNotice(
        zh
          ? `还有 ${start - t} 分钟上班，准备开工啦`
          : `${start - t} min until work starts`,
      )
    }
  } else if (t < end) {
    setBadge((zh ? '工作中 · 距下班 ' : 'Working · ends in ') + fmtRemain(end - t))
    if (markOnce('start')) {
      showNotice(zh ? '上班啦！今天也加油 ☕' : 'Work time — let’s go ☕')
    }
    if (early > 0 && t >= end - early && markOnce('soon-end')) {
      showNotice(
        zh
          ? `还有 ${end - t} 分钟下班，准备收尾`
          : `${end - t} min until work ends`,
      )
    }
  } else {
    setBadge(zh ? '已下班' : 'Off work')
    if (markOnce('end')) {
      showNotice(zh ? '下班啦！好好休息 🎉' : 'Work’s done — enjoy your evening 🎉')
    }
  }
}

listen<{ action: string }>('pet:work-action', ({ payload }) => {
  const date = workTodayKey()
  const zh = cfg.language !== 'en-US'
  if (payload.action === 'early-off') {
    localStorage.setItem(WORK_EARLY_OFF_KEY, date)
    showNotice(zh ? '已提前下班，今天辛苦啦 ~' : 'Left work early — rest well!')
  } else if (payload.action === 'resume') {
    localStorage.removeItem(WORK_EARLY_OFF_KEY)
    showNotice(zh ? '已恢复上下班作息' : 'Today’s schedule resumed')
  }
  updateWorkSchedule(new Date())
})

setInterval(() => updateWorkSchedule(new Date()), 1000)

// ---------- AI 用量徽章（设置开启后显示，5 分钟自动刷新 + 点击手动刷新） ----------

interface QuotaInfo {
  fiveHourUsedRatio: number
  fiveHourResetInSecs: number
  monthUsedRatio: number
  monthResetInSecs: number
}

const AI_QUOTA_REFRESH_MS = 5 * 60 * 1000

function fmtCountdown(secs: number): string {
  const zh = cfg.language !== 'en-US'
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  if (h > 0) return zh ? `${h}小时${m}分` : `${h}h${m}m`
  return zh ? `${Math.max(1, m)}分` : `${Math.max(1, m)}m`
}

function renderAiQuota(q: QuotaInfo): void {
  const zh = cfg.language !== 'en-US'
  const remain = Math.round((1 - q.fiveHourUsedRatio) * 100)
  aiBadge.textContent = zh
    ? `⚡ 5h窗余${remain}% · ${fmtCountdown(q.fiveHourResetInSecs)}重置`
    : `⚡ 5h left ${remain}% · resets ${fmtCountdown(q.fiveHourResetInSecs)}`
  // 余量告急时橙色警示
  aiBadge.style.color = remain <= 20 ? '#ff9f43' : '#7ee787'
  const days = Math.floor(q.monthResetInSecs / 86400)
  aiBadge.title = zh
    ? `月度总量已用 ${Math.round(q.monthUsedRatio * 100)}%（${Math.max(1, days)} 天后重置）· 点击刷新`
    : `Month total ${Math.round(q.monthUsedRatio * 100)}% used (resets in ${Math.max(1, days)}d) · click to refresh`
  aiBadge.style.display = 'block'
}

async function refreshAiQuota(): Promise<void> {
  if (!cfg.aiUsageEnabled) {
    aiBadge.style.display = 'none'
    return
  }
  try {
    const q = await invoke<QuotaInfo>('query_ai_quota')
    renderAiQuota(q)
  } catch {
    // 查询失败（非 Kimi 代理/网络问题）降级显示，不打扰
    aiBadge.textContent = '⚡ --'
    aiBadge.style.color = '#fff'
    aiBadge.title = cfg.language !== 'en-US' ? '用量查询不可用（仅支持 Kimi For Coding）' : 'Quota unavailable (Kimi For Coding only)'
    aiBadge.style.display = 'block'
  }
}

aiBadge.addEventListener('click', () => void refreshAiQuota())
setInterval(() => void refreshAiQuota(), AI_QUOTA_REFRESH_MS)

// FPS 分档巡检
setInterval(() => {
  app.ticker.maxFPS = sm.tick(Date.now())
}, 500)

// 每帧：悬停隐藏推进 + 爪参数写入（evaluate 顺序契约：在模型自身 update 前写入输入意图，
// motion/breath 不触碰 CatParam* 参数，不会被覆盖）+ 键帽淡出
let cursorInside = false // 由 onMouseMove 更新，ticker 里持续喂给 hover（鼠标静止时也要计时）
let lastTickAt = Date.now()

const HEAD_FOLLOW_GAIN = 3 // 头部跟随增益：放大偏转幅度，约 1/3 屏处走满量程
function clamp1(v: number): number {
  return Math.max(-1, Math.min(1, v))
}

/** pixi-live2d-display 的 Cubism4 核心模型参数接口（按需取用） */
interface CoreModel {
  getParameterIndex(id: string): number
  getParameterCount(): number
  getParameterMaximumValue(i: number): number
  getParameterMinimumValue(i: number): number
  getParameterDefaultValue(i: number): number
  setParameterValueById(id: string, value: number): void
}

/**
 * BongoCat 的归一化参数写入：输入 [-1,1] 按参数自身范围映射到
 * [default+(min-default)*n, default+(max-default)*n]（不同模型参数范围差异很大，
 * 如 ParamMouseX 是 -30..30，直接写 -1..1 会几乎看不见效果）。
 * 未知参数直接忽略（pixi 会为未知 id 分配越界索引）。
 */
function setNormalizedParam(core: CoreModel, id: string, value: number): void {
  const idx = core.getParameterIndex(id)
  if (idx < 0 || idx >= core.getParameterCount()) return
  const def = core.getParameterDefaultValue(idx)
  const max = core.getParameterMaximumValue(idx)
  const min = core.getParameterMinimumValue(idx)
  const n = clamp1(value)
  const mapped = n >= 0 ? def + (max - def) * n : def + (def - min) * n
  core.setParameterValueById(id, mapped)
}
app.ticker.add(() => {
  const m = model
  if (!m) return
  const now = Date.now()

  hover.feed(cursorInside, now)
  petRoot.alpha = hover.tick(now)

  if (currentParamDriven) {
    const core = (m.internalModel as unknown as { coreModel?: CoreModel }).coreModel
    if (core) {
      // 逐模型校准参数（见 modelCalibration.ts：方向系数 / 手位置 / 键盘手参数）
      const cal = MODEL_CALIB[currentModelId]
      const sleeping = sm.state === 'sleeping'
      // 键盘按压手：按模型校准（keyParam 默认 left；主键区→主参数，方向键→另一只）
      const keySide = cal?.keyParam ?? 'left'
      const primaryDown = keySide === 'right' ? 'CatParamRightHandDown' : 'CatParamLeftHandDown'
      const secondaryDown = keySide === 'right' ? 'CatParamLeftHandDown' : 'CatParamRightHandDown'
      setNormalizedParam(core, primaryDown, !sleeping && now < paw.leftUntil ? 1 : 0)
      setNormalizedParam(core, secondaryDown, !sleeping && now < paw.rightUntil ? 1 : 0)

      // 鼠标手跟随全局指针（BongoCat 归一化：左/上 = +1，右/下 = -1），带阻尼平滑
      const nx = clamp1(1 - 2 * ((cursorGlobal.x - monitorRect.x) / monitorRect.w))
      const ny = clamp1(1 - 2 * ((cursorGlobal.y - monitorRect.y) / monitorRect.h))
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
  // 键覆盖层：抬起后 150ms 淡出移除
  for (const [key, o] of activeOverlays) {
    if (o.releasedAt === null) continue
    const age = now - o.releasedAt
    if (age > 150) {
      o.sp.destroy()
      activeOverlays.delete(key)
    } else {
      o.sp.alpha = 1 - age / 150
    }
  }
  for (const [code, b] of activeBubbles) {
    if (b.releasedAt === null) continue
    const age = now - b.releasedAt
    if (age > 150) {
      b.node.destroy({ children: true })
      activeBubbles.delete(code)
    } else {
      b.node.alpha = 1 - age / 150
    }
  }
})

function clearOverlays(): void {
  for (const o of activeOverlays.values()) o.sp.destroy()
  activeOverlays.clear()
  for (const b of activeBubbles.values()) b.node.destroy({ children: true })
  activeBubbles.clear()
  // 键覆盖贴图缓存是跨模型共享的（键名相同），切模型时必须清空，否则会用上一个模型的贴图
  keycapTexCache.clear()
}

// ---------- 布局 ----------

/** 模型默认渲染尺寸：相对基准窗口（320×460）高度的占比 */
const FIT_RATIO = 0.45
const DESIGN_W = 320
const DESIGN_H = 460
/** 顶部留给 HUD 徽章的空间 */
const HUD_PAD = 52
const WINDOW_PAD_X = 16
const WINDOW_PAD_BOTTOM = 6

/**
 * 内容包围盒（模型局部坐标 = 画布坐标）：只统计可见 drawable 的顶点。
 * 部分模型美术超出画布（moc 画布是裁切过的），按画布适配会把超出部分裁掉。
 */
const contentBox = { minX: 0, minY: 0, maxX: 1, maxY: 1, valid: false }
/** fit() 时算好的适配包围盒（画布帧 ∪ 可见内容，模型局部坐标），layout 复用 */
const fitBox = { minX: 0, minY: 0, maxX: 1, maxY: 1 }

function computeContentBox(m: Live2DModel): boolean {
  contentBox.valid = false // 先重置，避免沿用上一个模型的包围盒
  try {
    const core = (m.internalModel as unknown as {
      coreModel?: {
        getDrawableCount?: () => number
        getDrawableOpacity?: (i: number) => number
      }
      getDrawableVertices?: (i: number) => ArrayLike<number>
    }).coreModel
    const im = m.internalModel as unknown as {
      getDrawableVertices?: (i: number) => ArrayLike<number>
    }
    const n = core?.getDrawableCount?.() ?? 0
    if (!n || !im.getDrawableVertices) return false
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (let i = 0; i < n; i++) {
      // 跳过不可见部件（透明度为 0 的备用部件常放在画布远处）
      const op = core?.getDrawableOpacity?.(i)
      if (op !== undefined && op <= 0.001) continue
      const v = im.getDrawableVertices(i)
      if (!v || !v.length) continue
      for (let k = 0; k < v.length; k += 2) {
        if (v[k] < minX) minX = v[k]
        if (v[k] > maxX) maxX = v[k]
        if (v[k + 1] < minY) minY = v[k + 1]
        if (v[k + 1] > maxY) maxY = v[k + 1]
      }
    }
    if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return false
    contentBox.minX = minX
    contentBox.minY = minY
    contentBox.maxX = maxX
    contentBox.maxY = maxY
    contentBox.valid = true
    return true
  } catch {
    return false
  }
}

function contentBounds(m: Live2DModel): { minX: number; minY: number; maxX: number; maxY: number } {
  const cw = m.width
  const ch = m.height
  if (!contentBox.valid) return { minX: 0, minY: 0, maxX: cw, maxY: ch }
  // 画布帧 ∪ 可见内容：键帽/爪覆盖层贴图以画布帧对齐叠加，取并集保证两者都不被窗口裁切
  return {
    minX: Math.min(0, contentBox.minX),
    minY: Math.min(0, contentBox.minY),
    maxX: Math.max(cw, contentBox.maxX),
    maxY: Math.max(ch, contentBox.maxY),
  }
}

/** 把模型内容贴到窗口底边居中（窗口尺寸变化后调用） */
function layout(): void {
  const m = model
  if (!m) return
  const b = fitBox
  const s = m.scale.x
  const boxW = b.maxX - b.minX
  m.anchor.set(0, 0)
  m.x = (window.innerWidth - boxW * s) / 2 - b.minX * s
  m.y = window.innerHeight - WINDOW_PAD_BOTTOM - b.maxY * s
  for (const o of activeOverlays.values()) alignOverlay(o.sp, m)
  for (const b of activeBubbles.values()) placeBubble(b, m)
  if (bgSprite) alignToCanvas(bgSprite, m)
}

function fit(): void {
  const m = model
  if (!m) return
  m.scale.set(1)
  computeContentBox(m)
  const b = contentBounds(m)
  fitBox.minX = b.minX
  fitBox.minY = b.minY
  fitBox.maxX = b.maxX
  fitBox.maxY = b.maxY
  const bw = Math.max(1, b.maxX - b.minX)
  const bh = Math.max(1, b.maxY - b.minY)
  const s = Math.min(
    (DESIGN_H * FIT_RATIO) / bh,
    (DESIGN_W * 0.98) / bw,
  )
  m.scale.set(s)
  layout()
  // 窗口随模型缩放：收紧到刚好的尺寸（底边中点锚定，宠物视觉位置不动）。
  // 聊天打开时额外向上扩展 CHAT_ZONE_H 给对话面板专用区域，并保证面板最小宽度。
  const chatExtra = chatOpen ? CHAT_ZONE_H : 0
  const w = Math.max(chatOpen ? 264 : 140, Math.ceil(bw * s + WINDOW_PAD_X))
  const h = Math.max(140, Math.ceil(bh * s + HUD_PAD + WINDOW_PAD_BOTTOM + chatExtra))
  if (Math.abs(window.innerWidth - w) > 1 || Math.abs(window.innerHeight - h) > 1) {
    void invoke('fit_window', { width: w, height: h }).catch(() => {})
  }
}

// ---------- 调试可见化：页面级错误直接画在窗口里 ----------

let fatalCount = 0
function showFatal(msg: string): void {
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

window.addEventListener('error', (e) => showFatal(`error: ${e.message}`))
window.addEventListener('unhandledrejection', (e) =>
  showFatal(`rejection: ${String(e.reason)}`),
)

async function boot(): Promise<void> {
  await syncWindowGeometry()
  await refreshMonitor()
  try {
    cfg = await invoke<AppConfig>('get_config')
  } catch (e) {
    showFatal(`get_config 失败: ${String(e)}`)
    console.warn('[pet] 读取配置失败，使用默认值:', e)
  }
  await loadModel(cfg.activeModel)
  if (!model) showFatal('模型未加载（loadModel 内部失败，见上方/控制台日志）')
  updateWorkSchedule(new Date())
  void refreshAiQuota()
}

window.addEventListener('resize', () => {
  app.renderer.resize(window.innerWidth, window.innerHeight)
  layout()
})

void boot()
