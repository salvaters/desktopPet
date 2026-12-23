export const GITHUB_REPO = 'https://github.com/salvaters/desktopPet'
export const RELEASE_TAG = 'v0.1.2'
export const RELEASES_URL = `${GITHUB_REPO}/releases`

/** 把 public/ 下的相对资源拼成带 base 的路径（构建到子路径也能用） */
export function asset(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`
}

export interface Feature {
  icon: string
  title: string
  desc: string
  tint: 'accent' | 'teal'
}

export const FEATURES: Feature[] = [
  {
    icon: '🪞',
    title: 'Live2D 原生质感',
    desc: '物理摆动、呼吸、眨眼、眼神跟随全部由模型自带驱动，丝滑跟手。',
    tint: 'accent',
  },
  {
    icon: '🎭',
    title: '模型商店',
    desc: '安装包内置 5 个热门模型，模型商店另有 61 个可下载，导入即用、校准参数自动匹配。',
    tint: 'teal',
  },
  {
    icon: '⌨️',
    title: '逐键互动',
    desc: '你打字它就在键盘上敲，对应键帽弹出，不同模型各自的手型与键帽贴图。',
    tint: 'accent',
  },
  {
    icon: '🖱️',
    title: '鼠标手跟随',
    desc: '鼠标移到哪，它的手就滑到哪；左右键按下也有对应动作。',
    tint: 'teal',
  },
  {
    icon: '🖱️',
    title: '右键快捷菜单',
    desc: '右键宠物即刻切换模型、打开设置、隐藏或退出，不打断你的节奏。',
    tint: 'accent',
  },
  {
    icon: '🕘',
    title: '上下班作息',
    desc: '设置上下班时间与工作日，到点提醒、提前提醒，还能提前下班。',
    tint: 'teal',
  },
  {
    icon: '💬',
    title: '微信消息提醒',
    desc: '读取系统通知中心里的微信消息，在宠物旁弹出气泡提示。',
    tint: 'accent',
  },
  {
    icon: '🍅',
    title: '番茄钟与音效',
    desc: '内置番茄钟倒计时、按键音效、久坐提醒与按键统计等小工具。',
    tint: 'teal',
  },
  {
    icon: '🪟',
    title: '桌面级交互',
    desc: '透明置顶、点击穿透、悬停隐藏、自由拖拽，Windows 与 macOS 双平台一致体验。',
    tint: 'accent',
  },
]

export interface ModelCard {
  src: string
  name: string
}

export const MODELS: ModelCard[] = [
  { src: asset('covers/m01.png'), name: '恐龙流萤' },
  { src: asset('covers/m02.png'), name: '动力小猫' },
  { src: asset('covers/m03.png'), name: '镜流' },
  { src: asset('covers/m04.png'), name: '流萤' },
  { src: asset('covers/m05.png'), name: '银狼' },
  { src: asset('covers/m06.png'), name: '卡提' },
  { src: asset('covers/m07.png'), name: '莫宁' },
  { src: asset('covers/m08.png'), name: '守岸人' },
  { src: asset('covers/m09.png'), name: '菲比' },
  { src: asset('covers/m10.png'), name: '可莉' },
  { src: asset('covers/m11.png'), name: '珊瑚宫心海' },
  { src: asset('covers/m12.png'), name: '仇远' },
  { src: asset('covers/m13.png'), name: '送葬人' },
  { src: asset('covers/m14.png'), name: '塑心' },
  { src: asset('covers/m15.png'), name: '温迪' },
  { src: asset('covers/m16.png'), name: 'doro' },
  { src: asset('covers/m17.png'), name: 'RUPA' },
  { src: asset('covers/m18.png'), name: '千咲' },
]

export interface DownloadItem {
  os: 'mac-arm' | 'mac-intel' | 'windows'
  label: string
  file: string
  size: string
  href: string
}

const base = `${GITHUB_REPO}/releases/download/${RELEASE_TAG}`

export const DOWNLOADS: DownloadItem[] = [
  {
    os: 'mac-arm',
    label: 'macOS · Apple 芯片',
    file: `DesktopPet_0.1.2_aarch64.dmg`,
    size: '275 MB',
    href: `${base}/DesktopPet_0.1.2_aarch64.dmg`,
  },
  {
    os: 'mac-intel',
    label: 'macOS · Intel',
    file: `DesktopPet_0.1.2_x64.dmg`,
    size: '275 MB',
    href: `${base}/DesktopPet_0.1.2_x64.dmg`,
  },
  {
    os: 'windows',
    label: 'Windows · 64 位',
    file: `DesktopPet_0.1.2_x64-setup.exe`,
    size: '206 MB',
    href: `${base}/DesktopPet_0.1.2_x64-setup.exe`,
  },
]

export interface FaqItem {
  q: string
  a: string
}

export const FAQS: FaqItem[] = [
  {
    q: '安装后内置了哪些模型？',
    a: '安装包内置 Hiyori（官方示例）与 5 个热门参数驱动模型，首次启动自动释放。更多模型到本页「模型商店」下载 zip，在设置页「模型商店 → 导入」即可，方向/手型/键帽等校准参数随模型 id 自动生效。',
  },
  {
    q: 'macOS 提示「无法打开 / 无法验证开发者」怎么办？',
    a: '在「应用程序」里右键 DesktopPet → 打开 → 再点「打开」。如果提示「已损坏」，在终端执行 xattr -cr /Applications/DesktopPet.app 后再打开即可。',
  },
  {
    q: 'Windows 打开时有 SmartScreen 提示？',
    a: '这是未购买代码签名证书的常见提示：点击「更多信息」→「仍要运行」即可。',
  },
  {
    q: '为什么打字没有反应？',
    a: '请确认当前模型是参数驱动模型（设置页里带「参数驱动」标记的社区模型）；Hiyori、mark、wanko 是官方示例模型，只支持动作/表情。',
  },
  {
    q: '微信消息提醒怎么用？',
    a: '设置页打开「监听微信系统通知」。macOS 需要在 系统设置 → 隐私与安全性 → 完全磁盘访问权限 中授权本应用；Windows 首次会弹出系统授权框。',
  },
  {
    q: '桌宠挡住了我的窗口？',
    a: '默认已开启「鼠标穿透」：只有鼠标悬停在宠物身上时才会捕获点击，其余区域全部穿透。也可以在设置里关闭穿透，或开启「悬停隐藏」。',
  },
]