/**
 * Live2D 模型加载与当前模型状态（motion 驱动 / 参数驱动统一入口）。
 *
 * 关键修复：convertFileSrc 把整条路径编码成 asset URL 的单一段，
 * pixi-live2d-display 以 model3.json URL 为基准做相对解析会推出错误路径
 * （asset://localhost/cat.8192/texture_00 → scope 403）。
 * 所以加载前把 model3.json 里所有文件引用重写成绝对 URL。
 *
 * 挂载点（petRoot）与布局回调（fit）由 initModel 注入；
 * 键帽覆盖层委托 overlays.ts（依赖方向：model.ts → overlays.ts）。
 */
import * as PIXI from 'pixi.js'
import { Cubism4ModelSettings, Live2DModel } from 'pixi-live2d-display/cubism4'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { alignToCanvas, attachOverlayLayer, resetOverlays } from './overlays'
import { showFatal } from './fatal'
import type { ModelInfo } from './config'

export interface ModelDeps {
  /** 模型 + 背景层 + 键帽层的共同根容器（悬停隐藏时整体淡出） */
  getRoot: () => PIXI.Container
  /** 布局适配（main.ts 的 fit：缩放 + 窗口尺寸跟随） */
  fit: () => void
}

let deps: ModelDeps

export function initModel(d: ModelDeps): void {
  deps = d
}

// ---------- 当前模型状态 ----------

let model: Live2DModel | null = null
let currentModelId = ''
let currentParamDriven = false
let currentDirUrl = ''
/** 模型背景层（resources/background.png：键盘/鼠标垫底图，绘制在模型下方） */
let bgSprite: PIXI.Sprite | null = null
let loadSeq = 0 // 模型加载序号（防并发切换的旧结果覆盖新模型）

export const getModel = (): Live2DModel | null => model
export const getModelId = (): string => currentModelId
export const isParamDriven = (): boolean => currentParamDriven
export const getDirUrl = (): string => currentDirUrl

/** 背景层重新对齐模型（layout 调用） */
export function realignBackground(m: Live2DModel): void {
  if (bgSprite) alignToCanvas(bgSprite, m)
}

// ---------- 路径重写 ----------

function modelUrl(info: ModelInfo): string {
  return info.kind === 'builtin' ? info.modelPath : convertFileSrc(info.modelPath)
}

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

// ---------- 加载 ----------

export async function loadModel(id: string): Promise<void> {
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
    const root = deps.getRoot()
    root.addChild(model)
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
        root.addChildAt(sp, 0)
        bgSprite?.destroy()
        bgSprite = sp
      } catch {
        // 无背景图（如内置 Hiyori / 官方示例模型）：忽略
      }
    })()
    // 键帽层放模型之上
    resetOverlays()
    attachOverlayLayer(root)
    deps.fit()
    // 首帧更新后再按真实顶点包围盒校准一次（加载瞬间顶点可能尚未求值）
    requestAnimationFrame(() => {
      if (model === next) deps.fit()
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
