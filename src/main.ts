import './pixi' // 必须最先导入：先挂载 window.PIXI 再让 live2d 插件求值
import * as PIXI from 'pixi.js'
import { Cubism4ModelSettings, Live2DModel, MotionPriority } from 'pixi-live2d-display/cubism4'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { attachConsole } from '@tauri-apps/plugin-log'
import { StateMachine, HoverHide, type AppInfo } from './state'

void attachConsole() // webview console → 日志插件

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
  inputSourceEnabled: boolean
  pomodoroWorkMin: number
  pomodoroBreakMin: number
  language: string
  gamepadEnabled: boolean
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
  inputSourceEnabled: false,
  pomodoroWorkMin: 25,
  pomodoroBreakMin: 5,
  language: 'zh-CN',
  gamepadEnabled: false,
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
let loadSeq = 0 // 模型加载序号（防并发切换的旧结果覆盖新模型）

// ---------- M6：参数驱动爪动画 + 键帽贴图层 ----------

let currentParamDriven = false
let currentDirUrl = ''
let keycapLayer: PIXI.Container | null = null
const PAW_HOLD_MS = 180 // 一次按键对应爪子按下时长
const paw = { leftUntil: 0, rightUntil: 0 }

/** Web code → 键盘物理分区（左/右手） */
function pawSide(code: string): 'left' | 'right' | 'both' | null {
  if (code === 'Space') return 'both'
  if (code === 'PadLeft') return 'left'
  if (code === 'PadRight') return 'right'
  const left = [
    'Escape', 'Backquote', 'Tab', 'CapsLock', 'IntlBackslash',
    'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5',
    'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT',
    'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG',
    'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB',
    'ShiftLeft', 'ControlLeft', 'MetaLeft', 'AltLeft',
    'F1', 'F2', 'F3', 'F4', 'F5', 'F6',
  ]
  if (left.includes(code)) return 'left'
  // 其余常见键归右手；未识别的（媒体键等）忽略
  const right = [
    'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0',
    'Minus', 'Equal', 'Backspace',
    'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP',
    'BracketLeft', 'BracketRight', 'Backslash',
    'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Enter',
    'KeyN', 'KeyM', 'Comma', 'Period', 'Slash',
    'ShiftRight', 'ControlRight', 'MetaRight', 'AltRight',
    'Insert', 'Delete', 'PageUp', 'PageDown', 'End', 'Home',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'F7', 'F8', 'F9', 'F10', 'F11', 'F12', 'Numpad0', 'Numpad1',
  ]
  if (right.includes(code)) return 'right'
  return null
}

/** BongoCat 键帽资源命名兼容：精确 → 去左右后缀 → 别名 */
const KEY_ALIAS: Record<string, string[]> = {
  ControlLeft: ['Control'], ControlRight: ['Control'],
  AltLeft: ['Alt', 'Option'], AltRight: ['Alt', 'Option'],
  MetaLeft: ['Command', 'Win', 'Meta'], MetaRight: ['Command', 'Win', 'Meta'],
  ShiftLeft: ['Shift'], ShiftRight: ['Shift'],
  Enter: ['Enter', 'Return'], Escape: ['Esc', 'Escape'],
  Backquote: ['Backquote', 'Grave'],
}

function keycapCandidates(code: string): string[] {
  const stripped = code.replace(/(Left|Right)$/, '')
  return [...new Set([code, stripped, ...(KEY_ALIAS[code] ?? [])])]
}

const keycapTexCache = new Map<string, Promise<PIXI.Texture | null>>()

function keycapTex(code: string, side: 'left' | 'right'): Promise<PIXI.Texture | null> {
  const key = `${side}:${code}`
  let p = keycapTexCache.get(key)
  if (p) return p
  p = (async () => {
    if (!currentDirUrl) return null
    for (const name of keycapCandidates(code)) {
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

interface KeycapSprite {
  sp: PIXI.Sprite
  bornAt: number
}
const activeKeycaps: KeycapSprite[] = []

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
  if (!down) return
  sm.onKey()
  if (!currentParamDriven && sm.consumeTypingMotion()) playMotion('TapBody')

  const side = pawSide(code)
  if (side === 'left' || side === 'both') paw.leftUntil = Date.now() + PAW_HOLD_MS
  if (side === 'right' || side === 'both') paw.rightUntil = Date.now() + PAW_HOLD_MS

  if (!side || !currentParamDriven || !keycapLayer) return
  void (async () => {
    const tex = await keycapTex(code, side === 'both' ? 'right' : side)
    const m = model
    if (!tex || !keycapLayer || !m) return
    const sp = new PIXI.Sprite(tex)
    sp.scale.set(m.scale.x * 0.35)
    sp.anchor.set(0.5, 1)
    const zone = side === 'left' ? -0.16 : 0.16
    sp.x = m.x + m.width * zone
    sp.y = m.y - m.height * 0.1
    keycapLayer.addChild(sp)
    activeKeycaps.push({ sp, bornAt: Date.now() })
    if (activeKeycaps.length > 6) {
      const old = activeKeycaps.shift()
      old?.sp.destroy()
    }
  })()
}

// ---------- 窗口几何 ----------

async function syncWindowGeometry(): Promise<void> {
  const pos = await petWindow.outerPosition()
  scale = await petWindow.scaleFactor()
  winLogical = { x: pos.x / scale, y: pos.y / scale }
}

petWindow.onMoved(() => {
  void syncWindowGeometry()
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
  return (
    dirUrl.replace(/\/?$/, '/') +
    rel
      .split('/')
      .map(encodeURIComponent)
      .join('/')
  )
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
    const dirUrl =
      info.kind === 'builtin'
        ? info.modelPath.replace(/[^/]*$/, '') // /models/hiyori/
        : convertFileSrc(info.modelDir).replace(/\/?$/, '/')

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
    currentParamDriven = info.parameterDriven
    currentDirUrl = dirUrl
    petRoot.addChild(model)
    // 键帽层放模型之上
    if (!keycapLayer) keycapLayer = new PIXI.Container()
    petRoot.addChild(keycapLayer)
    fit()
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

function onMouseMove(x: number, y: number): void {
  sm.onActivity()
  const m = model
  if (!m) return
  const lx = x - winLogical.x
  const ly = y - winLogical.y
  cursorLocal = { x: lx, y: ly }

  const inside = hitPart(lx, ly) !== null
  cursorInside = inside
  hover.feed(inside, Date.now())
  // 穿透总开关关闭 → 永远可交互；开启 → 悬停宠物身上（或按住逃逸键）才接收鼠标
  const interactive =
    !cfg.clickThrough || ((inside || modifierActive()) && !hover.hidden)
  setIgnore(!interactive)

  // 眼神/头部跟随附近的光标（即使在窗口外）
  if (Math.abs(lx) < window.innerWidth * 3 && Math.abs(ly) < window.innerHeight * 3) {
    m.focus(lx, ly)
  }
}

function onMouseBtn(pressedDown: boolean, button: string): void {
  sm.onActivity()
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
  refreshHud()
})

// ---------- HUD 徽章（输入法 + 番茄钟） ----------

const hudEl = document.createElement('div')
hudEl.style.cssText =
  'position:fixed;left:6px;right:6px;top:8px;display:flex;flex-wrap:wrap;gap:4px;justify-content:space-between;align-items:flex-start;pointer-events:none;z-index:500;font:11px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif'
const pillCss =
  'background:rgba(20,20,24,0.72);color:#fff;padding:2px 8px;border-radius:999px;display:none'
const imeBadge = document.createElement('div')
imeBadge.style.cssText = pillCss
const pomoBadge = document.createElement('div')
pomoBadge.style.cssText = pillCss
const pluginBadge = document.createElement('div')
pluginBadge.style.cssText = pillCss + 'color:#ffd166'
hudEl.append(imeBadge, pluginBadge, pomoBadge)
document.body.appendChild(hudEl)

function refreshHud(): void {
  imeBadge.style.display = cfg.inputSourceEnabled && imeBadge.textContent ? 'block' : 'none'
}

function fmtSecs(s: number): string {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

listen<{ name: string }>('pet:input-source', ({ payload }) => {
  imeBadge.textContent = payload.name
  refreshHud()
})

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
listen<{ textKey: string; durationMs?: number }>('pet:plugin-hud', ({ payload }) => {
  pluginBadge.textContent =
    PLUGIN_HUD_TEXT[payload.textKey]?.[cfg.language] ?? payload.textKey
  pluginBadge.style.display = 'block'
  window.clearTimeout(pluginHideTimer)
  pluginHideTimer = window.setTimeout(() => {
    pluginBadge.style.display = 'none'
  }, payload.durationMs ?? 15000)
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
app.ticker.add(() => {
  const m = model
  if (!m) return
  const now = Date.now()

  hover.feed(cursorInside, now)
  petRoot.alpha = hover.tick(now)

  if (currentParamDriven) {
    const core = (
      m.internalModel as unknown as {
        coreModel?: { setParameterValueById: (id: string, v: number) => void }
      }
    ).coreModel
    const sleeping = sm.state === 'sleeping'
    core?.setParameterValueById('CatParamLeftHandDown', !sleeping && now < paw.leftUntil ? 1 : 0)
    core?.setParameterValueById('CatParamRightHandDown', !sleeping && now < paw.rightUntil ? 1 : 0)
  }
  for (let i = activeKeycaps.length - 1; i >= 0; i--) {
    const k = activeKeycaps[i]
    const age = now - k.bornAt
    if (age > 900) {
      k.sp.destroy()
      activeKeycaps.splice(i, 1)
      continue
    }
    if (age > 600) k.sp.alpha = 1 - (age - 600) / 300
  }
})

// ---------- 布局 ----------

/** 模型默认渲染尺寸：相对基准窗口（320×460）高度的占比 */
const FIT_RATIO = 0.45
const DESIGN_W = 320
const DESIGN_H = 460
/** 顶部留给 HUD 徽章的空间 */
const HUD_PAD = 40
const WINDOW_PAD_X = 16
const WINDOW_PAD_BOTTOM = 6

/** 把模型贴到当前窗口底边居中（窗口尺寸变化后调用） */
function layout(): void {
  const m = model
  if (!m) return
  m.anchor.set(0.5, 1)
  m.x = window.innerWidth / 2
  m.y = window.innerHeight - WINDOW_PAD_BOTTOM
}

function fit(): void {
  const m = model
  if (!m) return
  m.scale.set(1)
  const naturalH = m.height
  const naturalW = m.width
  const s = Math.min(
    (DESIGN_H * FIT_RATIO) / naturalH,
    (DESIGN_W * 0.98) / naturalW,
  )
  m.scale.set(s)
  layout()
  // 窗口随模型缩放：收紧到刚好的尺寸（底边中点锚定，宠物视觉位置不动）
  const w = Math.max(140, Math.ceil(naturalW * s + WINDOW_PAD_X))
  const h = Math.max(140, Math.ceil(naturalH * s + HUD_PAD + WINDOW_PAD_BOTTOM))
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
  try {
    cfg = await invoke<AppConfig>('get_config')
  } catch (e) {
    showFatal(`get_config 失败: ${String(e)}`)
    console.warn('[pet] 读取配置失败，使用默认值:', e)
  }
  await loadModel(cfg.activeModel)
  if (!model) showFatal('模型未加载（loadModel 内部失败，见上方/控制台日志）')
}

window.addEventListener('resize', () => {
  app.renderer.resize(window.innerWidth, window.innerHeight)
  layout()
})

void boot()
