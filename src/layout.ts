/**
 * 布局适配：把模型按内容包围盒适配到窗口（底边居中），
 * 窗口尺寸随模型缩放收紧；聊天打开时向上扩展 CHAT_ZONE_H 给对话面板。
 */
import { invoke } from '@tauri-apps/api/core'
import type { Live2DModel } from 'pixi-live2d-display/cubism4'
import { CHAT_ZONE_H } from './chat'

/** 模型默认渲染尺寸：相对基准窗口（320×460）高度的占比 */
const FIT_RATIO = 0.45
const DESIGN_W = 320
const DESIGN_H = 460
/** 顶部留给 HUD 徽章的空间 */
const HUD_PAD = 52
const WINDOW_PAD_X = 16
const WINDOW_PAD_BOTTOM = 6

export interface LayoutDeps {
  getModel: () => Live2DModel | null
  realignOverlays: (m: Live2DModel) => void
  realignBackground: (m: Live2DModel) => void
  isChatOpen: () => boolean
}

export function createLayout(deps: LayoutDeps) {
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
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity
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

  /** 把模型内容贴到窗口底边居中；fit() 传目标尺寸预排版，其余调用用当前窗口尺寸 */
  function layout(w?: number, h?: number): void {
    const m = deps.getModel()
    if (!m) return
    const b = fitBox
    const s = m.scale.x
    const boxW = b.maxX - b.minX
    const vw = w ?? window.innerWidth
    const vh = h ?? window.innerHeight
    m.anchor.set(0, 0)
    m.x = (vw - boxW * s) / 2 - b.minX * s
    m.y = vh - WINDOW_PAD_BOTTOM - b.maxY * s
    deps.realignOverlays(m)
    deps.realignBackground(m)
  }

  /** 包围盒与缩放按模型实例缓存：眨眼/呼吸会改变可见 drawable，
   *  每次 fit() 重算会让窗口尺寸抖动 ±1~2px，聊天开合时底边锚定被放大成可见偏移 */
  let cacheFor: Live2DModel | null = null
  let cachedS = 1

  function fit(): void {
    const m = deps.getModel()
    if (!m) return
    if (m !== cacheFor) {
      m.scale.set(1)
      computeContentBox(m)
      const b = contentBounds(m)
      fitBox.minX = b.minX
      fitBox.minY = b.minY
      fitBox.maxX = b.maxX
      fitBox.maxY = b.maxY
      const bw = Math.max(1, b.maxX - b.minX)
      const bh = Math.max(1, b.maxY - b.minY)
      cachedS = Math.min((DESIGN_H * FIT_RATIO) / bh, (DESIGN_W * 0.98) / bw)
      cacheFor = m
    }
    const s = cachedS
    m.scale.set(s)
    // 窗口随模型缩放：收紧到刚好的尺寸（底边中点锚定，宠物视觉位置不动）。
    // 聊天打开时额外向上扩展 CHAT_ZONE_H 给对话面板专用区域，并保证面板最小宽度。
    const chatOpen = deps.isChatOpen()
    const chatExtra = chatOpen ? CHAT_ZONE_H : 0
    const bw = Math.max(1, fitBox.maxX - fitBox.minX)
    const bh = Math.max(1, fitBox.maxY - fitBox.minY)
    let w = Math.max(chatOpen ? 264 : 140, Math.ceil(bw * s + WINDOW_PAD_X))
    // 偶数宽度：fit_window 水平居中锚定要除以 2，奇数宽度会产生 0.5px 亚像素漂移
    if (w % 2 !== 0) w += 1
    const h = Math.max(140, Math.ceil(bh * s + HUD_PAD + WINDOW_PAD_BOTTOM + chatExtra))
    // 先按目标尺寸预排版：setFrame 一步到位时模型已经在正确位置，没有中间跳变
    layout(w, h)
    if (Math.abs(window.innerWidth - w) > 1 || Math.abs(window.innerHeight - h) > 1) {
      void invoke('fit_window', { width: w, height: h }).catch(() => {})
    }
  }

  return { layout, fit }
}
