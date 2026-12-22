// 逐模型校准参数（由冻结动画的顶点位移测量自动生成，可手工微调）
//   mx / my : 指针归一化值写入 ParamMouseX/ParamMouseY 时的系数
//             （默认 ParamMouseX = -pointer.x，ParamMouseY = +pointer.y）
//   mouseHand: 鼠标手在画布中的位置（0-1，来自 ParamMouseX 位移顶点重心）
//   keyHand  : 键覆盖层手部贴图的位置（0-1，来自 resources/left-keys 贴图）
//   keyParam : 键盘按压手对应的参数（left → CatParamLeftHandDown，right → CatParamRightHandDown）
export interface ModelCalib {
  mx: number
  my: number
  mouseHand?: [number, number]
  keyHand?: [number, number]
  keyParam?: "left" | "right"
  /** 模型键覆盖贴图是否自带字母气泡（false → 运行时合成气泡） */
  bubble?: boolean
  /** 缺键贴图时借用的本模型手图（left-keys 内文件名） */
  handFallback?: string
}
export const MODEL_CALIB: Record<string, ModelCalib> = {
  "RUPA · 标准模式-0c6440d5": { mx: -1, my: -1, mouseHand: [0.38, 0.84], keyHand: [0.57, 0.86], bubble: false, handFallback: "Alt.png" },
  "builtin:hiyori": { mx: -1, my: 1 },
  "doro · 标准模式-2ebde08a": { mx: -1, my: -1, mouseHand: [0.37, 0.73], keyHand: [0.58, 0.69], keyParam: "left" },
  "mark_zh-Hans-2ba63b69": { mx: -1, my: 1 },
  "test-cat": { mx: -1, my: 1, mouseHand: [0.37, 0.7], keyHand: [0.65, 0.74], keyParam: "left" },
  "wanko_ja-18d8a2f8": { mx: -1, my: 1 },
  "乃琳 · 标准模式-16249aad": { mx: -1, my: -1, mouseHand: [0.34, 0.55], keyHand: [0.72, 0.68], keyParam: "left", bubble: false, handFallback: "KeyA.png" },
  "乃琳 · 键盘模式-6de9e800": { mx: -1, my: 1, keyHand: [0.75, 0.69], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "井芹仁菜 · 标准模式-49edd387": { mx: -1, my: -1, mouseHand: [0.48, 0.77], keyHand: [0.64, 0.85], bubble: false, handFallback: "Alt.png" },
  "仇远 · 标准模式-a03e15e1": { mx: -1, my: 1, mouseHand: [0.37, 0.7], keyHand: [0.65, 0.74], keyParam: "left" },
  "动力小猫 · 标准模式-75232daa": { mx: -1, my: -1, mouseHand: [0.57, 0.51], keyHand: [0.58, 0.61], keyParam: "left", bubble: false, handFallback: "Control.png" },
  "千咲 · 标准模式-53703e1c": { mx: -1, my: 1, mouseHand: [0.38, 0.68], keyHand: [0.66, 0.71], keyParam: "left" },
  "卡提 · 标准模式-024fd027": { mx: -1, my: 1, mouseHand: [0.44, 0.66], keyHand: [0.69, 0.73], keyParam: "left" },
  "可莉 · 标准模式-e7f63a78": { mx: -1, my: -1, mouseHand: [0.36, 0.63], keyHand: [0.63, 0.63], keyParam: "left", bubble: false, handFallback: "KeyA.png" },
  "园丁 · 标准模式-98e76e1b": { mx: -1, my: 1, mouseHand: [0.37, 0.79], keyHand: [0.63, 0.79], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "塑心 · 标准模式-08ad6823": { mx: -1, my: -1, mouseHand: [0.26, 0.49], keyHand: [0.73, 0.65], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "大傻椿 · 标准模式-d04b8d4c": { mx: -1, my: -1, mouseHand: [0.38, 0.71], keyHand: [0.58, 0.71], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "大月下 · 标准模式-637b2478": { mx: -1, my: 1, mouseHand: [0.37, 0.69], keyHand: [0.64, 0.69], keyParam: "left" },
  "子音 · 标准模式-366ca2cd": { mx: -1, my: -1, mouseHand: [0.26, 0.53], keyHand: [0.73, 0.68], bubble: false, handFallback: "KeyA.png" },
  "孽蜥 · 标准模式-d1051be2": { mx: -1, my: 1, mouseHand: [0.37, 0.73], keyHand: [0.64, 0.72], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "守夜人 · 标准模式-9a23aa30": { mx: -1, my: 1, mouseHand: [0.4, 0.71], keyHand: [0.57, 0.7], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "守岸人 · 标准模式-d7d9a226": { mx: -1, my: 1, mouseHand: [0.44, 0.65], keyHand: [0.71, 0.72], keyParam: "left" },
  "安和昴 · 标准模式-36872709": { mx: -1, my: -1, mouseHand: [0.43, 0.73], keyHand: [0.64, 0.81], bubble: false, handFallback: "Alt.png" },
  "小女孩 · 标准模式-9d11b79d": { mx: -1, my: -1, mouseHand: [0.35, 0.85], keyHand: [0.63, 0.81], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "小熊猫昊昊 · 标准模式-4088c79e": { mx: -1, my: -1, mouseHand: [0.38, 0.54], keyHand: [0.72, 0.68], keyParam: "left", bubble: false, handFallback: "KeyA.png" },
  "小熊猫昊昊 · 键盘模式-dbe5752f": { mx: -1, my: 1, keyHand: [0.75, 0.69], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "弗洛洛 · 标准模式-a79a4acb": { mx: -1, my: 1, mouseHand: [0.42, 0.63], keyHand: [0.67, 0.73], keyParam: "left" },
  "归终 · 标准模式-164ac27f": { mx: -1, my: -1, mouseHand: [0.41, 0.72], keyParam: "left" },
  "恐龙流萤 · 标准模式-34f6c812": { mx: -1, my: 1, mouseHand: [0.35, 0.77], keyHand: [0.62, 0.75], keyParam: "left" },
  "悠米 · 标准模式-2c524a50": { mx: -1, my: -1, mouseHand: [0.3, 0.6], keyHand: [0.61, 0.61], keyParam: "left", bubble: false, handFallback: "KeyA.png" },
  "愚人金 · 标准模式-f70da3f9": { mx: -1, my: 1, mouseHand: [0.43, 0.65], keyHand: [0.59, 0.62], keyParam: "left" },
  "星见雅 · 标准模式-7a96acbe": { mx: -1, my: 1, mouseHand: [0.38, 0.77], keyHand: [0.6, 0.76], keyParam: "left" },
  "暴富喵 · 标准模式-220b923e": { mx: -1, my: -1, mouseHand: [0.26, 0.53], keyHand: [0.73, 0.65], keyParam: "left", bubble: false, handFallback: "AltLeft.png" },
  "枫原万叶 · 标准模式-448543a5": { mx: -1, my: 1, mouseHand: [0.4, 0.58], keyHand: [0.74, 0.52], keyParam: "left", bubble: false, handFallback: "Control.png" },
  "梦之女巫 · 标准模式-9c6d22ee": { mx: -1, my: 1, mouseHand: [0.39, 0.71], keyHand: [0.62, 0.69], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "河原木桃香 · 标准模式-b577aa36": { mx: -1, my: -1, mouseHand: [0.4, 0.78], keyHand: [0.61, 0.84], bubble: false, handFallback: "Alt.png" },
  "流萤 · 标准模式-614f0540": { mx: -1, my: 1, mouseHand: [0.41, 0.66], keyHand: [0.69, 0.74], keyParam: "left" },
  "海老塚智 · 标准模式-3ac4ce9c": { mx: -1, my: -1, mouseHand: [0.44, 0.76], keyHand: [0.61, 0.85], bubble: false, handFallback: "Alt.png" },
  "温蒂 · 标准模式-2245c5c5": { mx: -1, my: 1, mouseHand: [0.4, 0.57], keyHand: [0.68, 0.63], keyParam: "left", bubble: false, handFallback: "KeyA.png" },
  "温迪 · 标准模式-882b9bc8": { mx: -1, my: -1, mouseHand: [0.52, 0.52], keyHand: [0.61, 0.69], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "满穗 · 标准模式-7ffb28ac": { mx: -1, my: -1, mouseHand: [0.38, 0.71], keyHand: [0.58, 0.7], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "爱莉希雅 · 标准模式-23b004c3": { mx: -1, my: 1, mouseHand: [0.38, 0.68], keyHand: [0.63, 0.73], keyParam: "left" },
  "珂莱塔 · 标准模式-809a32db": { mx: -1, my: -1, mouseHand: [0.38, 0.68], keyHand: [0.58, 0.7], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "珊瑚宫心海 · 标准模式-9879f170": { mx: -1, my: 1, mouseHand: [0.31, 0.61], keyHand: [0.63, 0.63], keyParam: "left", bubble: false, handFallback: "KeyA.png" },
  "皮蛋 · 标准模式-5b3f0dec": { mx: 1, my: -1, mouseHand: [0.24, 0.66], keyHand: [0.62, 0.66], keyParam: "left", bubble: false, handFallback: "BackQuote.png" },
  "籽岷 · 标准模式-5b7b5147": { mx: -1, my: -1, mouseHand: [0.26, 0.53], keyHand: [0.73, 0.68], keyParam: "left", bubble: false, handFallback: "KeyA.png" },
  "粉红天使 · 标准模式-4caa28ac": { mx: -1, my: 1, mouseHand: [0.33, 0.49], keyHand: [0.52, 0.62], keyParam: "left", bubble: false, handFallback: "KeyA.png" },
  "经典小键盘 · 标准模式-3acb6368": { mx: -1, my: -1, mouseHand: [0.26, 0.53], keyHand: [0.73, 0.68], keyParam: "left", bubble: false, handFallback: "KeyA.png" },
  "经典小键盘 · 键盘模式-d168f46c": { mx: -1, my: 1, keyHand: [0.69, 0.71], keyParam: "left", bubble: false, handFallback: "Control.png" },
  "绪山真寻 · 标准模式-c3f9d83a": { mx: -1, my: -1, mouseHand: [0.4, 0.65], keyHand: [0.68, 0.71], keyParam: "left" },
  "罗小黑 · 标准模式-7cce4278": { mx: 1, my: -1, mouseHand: [0.27, 0.67], keyHand: [0.75, 0.92], bubble: false, handFallback: "Control.png" },
  "艾瑟雅 · 标准模式-b4113818": { mx: -1, my: -1, mouseHand: [0.37, 0.65], keyHand: [0.6, 0.65], keyParam: "left", bubble: false, handFallback: "Control.png" },
  "莫宁 · 标准模式-2b5d8f48": { mx: -1, my: -1, mouseHand: [0.36, 0.77], keyHand: [0.58, 0.71], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "菲比 · 标准模式-fa50fc51": { mx: -1, my: 1, mouseHand: [0.4, 0.67], keyHand: [0.68, 0.72], keyParam: "left" },
  "送葬人 · 标准模式-16b9c6e1": { mx: -1, my: -1, mouseHand: [0.25, 0.5], keyHand: [0.73, 0.65], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "逍遥散人 · 标准模式-7bd1c9d2": { mx: -1, my: -1, mouseHand: [0.34, 0.59], keyHand: [0.63, 0.65], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "逍遥散人 · 键盘模式-ae48aefa": { mx: -1, my: 1, keyHand: [0.57, 0.65], keyParam: "left", bubble: false, handFallback: "KeyP.png" },
  "邦布 · 标准模式-bbad00a0": { mx: -1, my: -1, mouseHand: [0.31, 0.53], keyHand: [0.68, 0.59], bubble: false, handFallback: "DownArrow.png" },
  "银狼 · 标准模式-e2d33ebb": { mx: -1, my: 1, mouseHand: [0.56, 0.5], keyHand: [0.67, 0.75], keyParam: "left" },
  "镜流 · 手柄模式-1a8cfd13": { mx: -1, my: 1, keyHand: [0.61, 0.68], keyParam: "left" },
  "镜流 · 标准模式-4d57ee6a": { mx: -1, my: 1, mouseHand: [0.34, 0.7], keyHand: [0.67, 0.73], keyParam: "left" },
  "阮梅 · 手柄模式-d67633e1": { mx: -1, my: 1, keyHand: [0.6, 0.67], keyParam: "left" },
  "阮梅 · 标准模式-2d151035": { mx: -1, my: 1, mouseHand: [0.37, 0.68], keyHand: [0.69, 0.73], keyParam: "left" },
  "阮梅 · 键盘模式-7c5061f6": { mx: -1, my: 1, keyHand: [0.65, 0.71], keyParam: "left" },
  "魈二代 · 标准模式-6f5899d8": { mx: -1, my: -1, mouseHand: [0.37, 0.63], keyHand: [0.64, 0.66], keyParam: "left", bubble: false, handFallback: "24.png" },
  "鹿头 · 标准模式-58804431": { mx: -1, my: 1, mouseHand: [0.34, 0.77], keyHand: [0.64, 0.72], keyParam: "left", bubble: false, handFallback: "Alt.png" },
  "黄衣之主 · 标准模式-a214c765": { mx: -1, my: 1, mouseHand: [0.4, 0.73], keyHand: [0.64, 0.74], bubble: false, handFallback: "Alt.png" },
}
