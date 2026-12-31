/**
 * Live2D（Cubism4）参数写入工具。
 * BongoCat 的归一化参数写入：输入 [-1,1] 按参数自身范围映射到
 * [default+(min-default)*n, default+(max-default)*n]（不同模型参数范围差异很大，
 * 如 ParamMouseX 是 -30..30，直接写 -1..1 会几乎看不见效果）。
 */

/** pixi-live2d-display 的 Cubism4 核心模型参数接口（按需取用） */
export interface CoreModel {
  getParameterIndex(id: string): number
  getParameterCount(): number
  getParameterMaximumValue(i: number): number
  getParameterMinimumValue(i: number): number
  getParameterDefaultValue(i: number): number
  setParameterValueById(id: string, value: number): void
}

/** 头部跟随增益：放大偏转幅度，约 1/3 屏处走满量程 */
export const HEAD_FOLLOW_GAIN = 3

export function clamp1(v: number): number {
  return Math.max(-1, Math.min(1, v))
}

/** 未知参数直接忽略（pixi 会为未知 id 分配越界索引） */
export function setNormalizedParam(core: CoreModel, id: string, value: number): void {
  const idx = core.getParameterIndex(id)
  if (idx < 0 || idx >= core.getParameterCount()) return
  const def = core.getParameterDefaultValue(idx)
  const max = core.getParameterMaximumValue(idx)
  const min = core.getParameterMinimumValue(idx)
  const n = clamp1(value)
  const mapped = n >= 0 ? def + (max - def) * n : def + (def - min) * n
  core.setParameterValueById(id, mapped)
}
