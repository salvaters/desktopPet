import * as PIXI from 'pixi.js'

// pixi-live2d-display 通过全局 PIXI 获取 Ticker / InteractionManager，
// 必须在本模块（先于 live2d 插件）求值时挂载。
;(window as unknown as Record<string, unknown>).PIXI = PIXI

export { PIXI }
