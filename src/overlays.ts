/**
 * 键帽覆盖层 + 合成字母气泡（BongoCat 参数驱动模型）。
 *
 * 键图是整帧画布尺寸（1400×1400）的透明贴图：键气泡 + 按在键盘上的手都画在
 * 画面里的正确位置，所以必须与模型同变换叠加（不能缩放/挪位）。
 * 模型键贴图无气泡 / 缺键贴图时，运行时在头部左上方合成一个字母气泡兜底。
 *
 * 模型状态（当前模型 / 模型 id / 资源目录 URL）由 initOverlays 注入访问器，
 * 本模块不反向依赖 model.ts，保持单向依赖：model.ts → overlays.ts。
 */
import * as PIXI from 'pixi.js'
import type { Live2DModel } from 'pixi-live2d-display/cubism4'
import { MODEL_CALIB } from './modelCalibration'
import { keyNames, keyLabel } from './keymap'

export interface OverlayDeps {
  getModel: () => Live2DModel | null
  getModelId: () => string
  getDirUrl: () => string
}

let deps: OverlayDeps

export function initOverlays(d: OverlayDeps): void {
  deps = d
}

let overlayLayer: PIXI.Container | null = null

/** 把整帧贴图（background.png / 键覆盖层）拉伸对齐到模型画布帧：
 * 这些贴图的自然尺寸原本等于画布尺寸，但导入时大图（>2048）会被降采样，
 * 所以按 canvasW/canvasH 归一化缩放，而不是直接用 m.scale。
 */
export function alignToCanvas(sp: PIXI.Sprite, m: Live2DModel): void {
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

/** 键帽层放模型之上（loadModel 在 addChild(model) 之后调用） */
export function attachOverlayLayer(root: PIXI.Container): void {
  if (!overlayLayer) overlayLayer = new PIXI.Container()
  root.addChild(overlayLayer)
}

// ---------- 键覆盖贴图层 ----------

const keycapTexCache = new Map<string, Promise<PIXI.Texture | null>>()

function keycapTex(code: string, side: 'left' | 'right'): Promise<PIXI.Texture | null> {
  const key = `${side}:${code}`
  let p = keycapTexCache.get(key)
  if (p) return p
  p = (async () => {
    const dirUrl = deps.getDirUrl()
    if (!dirUrl) return null
    for (const name of keyNames(code)) {
      const url = `${dirUrl}resources/${side}-keys/${encodeURIComponent(name)}.png`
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

interface ActiveOverlay {
  sp: PIXI.Sprite
  releasedAt: number | null
}
const activeOverlays = new Map<string, ActiveOverlay>()

// ---------- 合成字母气泡 ----------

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

// ---------- 按键事件（main.ts 的 onKey 在参数驱动模型上转发到这里） ----------

export function handleOverlayKey(code: string, side: 'left' | 'right', down: boolean): void {
  if (!overlayLayer) return
  const key = `${side}:${code}`

  if (down) {
    const existing = activeOverlays.get(key)
    if (existing) {
      existing.releasedAt = null
      return
    }
    void (async () => {
      const m = deps.getModel()
      if (!m || !overlayLayer) return
      const cal = MODEL_CALIB[deps.getModelId()]
      const tex = await keycapTex(code, side)
      if (deps.getModel() !== m) return
      let spriteTex: PIXI.Texture | null = tex
      // 缺键贴图：借本模型的无气泡手图兜底（仅无气泡模型，避免把别的键气泡带进来）
      if (!spriteTex && cal?.bubble === false && cal.handFallback) {
        try {
          spriteTex = await PIXI.Texture.fromURL(
            `${deps.getDirUrl()}resources/${side}-keys/${encodeURIComponent(cal.handFallback)}`,
          )
        } catch {
          spriteTex = null
        }
      }
      if (deps.getModel() !== m) return
      if (spriteTex && overlayLayer) {
        const sp = new PIXI.Sprite(spriteTex)
        alignToCanvas(sp, m)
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

  // 抬起：短暂淡出后移除（ticker 的 tickOverlayFade 负责）
  const existing = activeOverlays.get(key)
  if (existing && existing.releasedAt === null) {
    existing.releasedAt = Date.now()
  }
  const bubble = activeBubbles.get(code)
  if (bubble && bubble.releasedAt === null) {
    bubble.releasedAt = Date.now()
  }
}

// ---------- 每帧 / 布局 / 生命周期 ----------

/** 键覆盖层 + 气泡：抬起后 150ms 淡出移除（主 ticker 每帧调用） */
export function tickOverlayFade(now: number): void {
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
}

/** 窗口尺寸/模型变换变化后，覆盖层重新对齐模型（layout 调用） */
export function realignOverlays(m: Live2DModel): void {
  for (const o of activeOverlays.values()) alignToCanvas(o.sp, m)
  for (const b of activeBubbles.values()) placeBubble(b, m)
}

/** 切模型时清空覆盖层；键覆盖贴图缓存是跨模型共享的（键名相同），
 * 必须一并清空，否则会用上一个模型的贴图 */
export function resetOverlays(): void {
  for (const o of activeOverlays.values()) o.sp.destroy()
  activeOverlays.clear()
  for (const b of activeBubbles.values()) b.node.destroy({ children: true })
  activeBubbles.clear()
  keycapTexCache.clear()
}
