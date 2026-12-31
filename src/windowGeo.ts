/** 窗口几何状态：逻辑坐标原点、缩放因子、当前显示器逻辑矩形 */
import { currentMonitor } from '@tauri-apps/api/window'
import type { Window } from '@tauri-apps/api/window'

export const windowGeo = {
  scale: 1,
  /** 窗口左上角逻辑坐标（物理坐标 / scaleFactor） */
  winLogical: { x: 0, y: 0 },
  /** 当前显示器逻辑矩形（BongoCat 参数模型的全屏指针归一化基准） */
  monitorRect: { x: 0, y: 0, w: 1920, h: 1080 },
}

export async function syncWindowGeometry(petWindow: Window): Promise<void> {
  const pos = await petWindow.outerPosition()
  windowGeo.scale = await petWindow.scaleFactor()
  windowGeo.winLogical = { x: pos.x / windowGeo.scale, y: pos.y / windowGeo.scale }
}

export async function refreshMonitor(): Promise<void> {
  try {
    const mon = await currentMonitor()
    if (!mon) return
    const sf = mon.scaleFactor || 1
    windowGeo.monitorRect = {
      x: mon.position.x / sf,
      y: mon.position.y / sf,
      w: mon.size.width / sf,
      h: mon.size.height / sf,
    }
  } catch {
    // 保持默认值
  }
}
