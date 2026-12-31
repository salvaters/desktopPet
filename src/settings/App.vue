<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { convertFileSrc } from '@tauri-apps/api/core'
import { listen, emit } from '@tauri-apps/api/event'
import { attachConsole } from '@tauri-apps/plugin-log'
import { enable, disable, isEnabled } from '@tauri-apps/plugin-autostart'
import { check } from '@tauri-apps/plugin-updater'
import { getVersion } from '@tauri-apps/api/app'

void attachConsole()

// ---------- i18n ----------
const MESSAGES = {
  'zh-CN': {
    title: '桌宠设置',
    models: '模型',
    switchFail: '切换失败：',
    removeFail: '删除失败：',
    inUse: '使用中',
    paramDriven: '参数驱动',
    builtinSuffix: '（内置示例）',
    use: '启用',
    remove: '删除',
    importModel: '导入模型 zip',
    importOk: (name: string) => `已导入：${name}，校准参数已随模型 id 自动生效`,
    importFail: '导入失败：',
    modelStore: '模型商店 ↗',
    importHint: '在模型商店下载 zip 后直接导入，方向/手型/键帽等校准参数随模型 id 自动匹配',
    windowSection: '窗口',
    petName: '桌宠昵称',
    petNamePlaceholder: '例如：小喵',
    alwaysOnTop: '窗口置顶',
    clickThrough: '鼠标穿透（宠物以外区域）',
    hoverHide: (s: number) => `悬停隐藏（鼠标停在宠物上 ${s}s 后淡出）`,
    hoverDelay: '悬停隐藏延迟',
    sec3: '3 秒',
    sec10: '10 秒',
    sec30: '30 秒',
    sec60: '60 秒',
    escapeKey: '交互逃逸键（按住可拖动/点击宠物）',
    escNone: '无',
    escShiftL: '左 Shift',
    escShiftR: '右 Shift',
    escCtrlL: '左 Ctrl',
    escCtrlR: '右 Ctrl',
    escAltL: '左 Option/Alt',
    escMetaL: '左 Command/Win',
    sound: '按键音效',
    volume: (v: number) => `音量（${Math.round(v * 100)}%）`,
    autoStart: '开机自启',
    autoStartFail: '开机自启设置失败：',
    wechatSection: '微信消息提醒',
    wechatEnabled: '监听微信系统通知',
    wechatHint: '读取系统通知中心里的微信消息并在宠物窗口弹出提示（macOS 需授予「完全磁盘访问权限」）',
    wechatCheck: '检查权限',
    wechatOpenSettings: '打开系统权限设置',
    wechatGranted: '权限正常 ✓ 可以监听微信通知',
    wechatDenied: '尚未授权：macOS 请在 系统设置 → 隐私与安全性 → 完全磁盘访问权限 中勾选本应用/终端',
    aiSection: 'AI 用量',
    aiUsageEnabled: '显示 AI 用量徽章',
    aiUsageHint: '在宠物窗口显示 5 小时限额窗口的余量与重置倒计时（Kimi For Coding，悬停徽章可见月度总量，点击手动刷新）',
    workSection: '上下班作息',
    workEnabled: '启用上下班提醒',
    workStart: '上班时间',
    workEnd: '下班时间',
    workDays: '工作日',
    workEarly: '提前提醒（分钟）',
    workEarlyHint: '上下班前提前 N 分钟提醒（0 = 不提醒）',
    workDaysShort: ['一', '二', '三', '四', '五', '六', '日'],
    workNow: '今日操作',
    workEarlyOffBtn: '提前下班（今天）',
    workResumeBtn: '恢复今日作息',
    workEarlyOffDone: '已提前下班（今日生效）',
    workResumed: '已恢复今日作息',
    pomoSection: '番茄钟',
    workMin: '专注时长（分钟）',
    breakMin: '休息时长（分钟）',
    status: '状态：',
    idle: '未开始',
    working: '专注中',
    breaking: '休息中',
    minSec: (m: number, s: number) => `${m}分${s}秒`,
    start: '开始',
    stop: '停止',
    gamepad: '手柄输入（方向键/按钮控制爪子）',
    pluginsSection: '插件',
    keysTyped: (n: number) => `本会话已敲 ${n} 键`,
    language: '语言 / Language',
    updateCheck: '检查更新',
    updateChecking: '检查中…',
    updateNone: '已是最新版本',
    updateFound: (v: string) => `发现新版本 v${v}`,
    updateConfirm: (v: string) => `下载并安装 v${v}？（完成后自动重启）`,
    updateDownloading: '下载安装中…',
    updateFail: '更新失败：',
    updateDev: '开发模式不支持检查更新',
    version: '版本',
    tabModels: '🐱 模型',
    tabWindow: '🪟 窗口与行为',
    tabSound: '🔊 声音与输入',
    tabRemind: '🔔 提醒',
    tabPomo: '🍅 番茄钟',
    tabPlugins: '🧩 插件',
    tabGeneral: '⚙️ 通用',
  },
  'en-US': {
    title: 'Desktop Pet Settings',
    models: 'Models',
    switchFail: 'Switch failed: ',
    removeFail: 'Remove failed: ',
    inUse: 'Active',
    paramDriven: 'param-driven',
    builtinSuffix: ' (built-in sample)',
    use: 'Use',
    remove: 'Remove',
    importModel: 'Import model zip',
    importOk: (name: string) => `Imported: ${name} — calibration applied automatically by model id`,
    importFail: 'Import failed: ',
    modelStore: 'Model store ↗',
    importHint: 'Download a zip from the model store and import it here; direction/paw/keycap calibration binds to the model id automatically',
    windowSection: 'Window',
    petName: 'Pet nickname',
    petNamePlaceholder: 'e.g. Kitty',
    alwaysOnTop: 'Always on top',
    clickThrough: 'Click-through (outside the pet)',
    hoverHide: (s: number) => `Hide on hover (fade after ${s}s)`,
    hoverDelay: 'Hide delay',
    sec3: '3 s',
    sec10: '10 s',
    sec30: '30 s',
    sec60: '60 s',
    escapeKey: 'Escape key (hold to drag/click the pet)',
    escNone: 'None',
    escShiftL: 'Left Shift',
    escShiftR: 'Right Shift',
    escCtrlL: 'Left Ctrl',
    escCtrlR: 'Right Ctrl',
    escAltL: 'Left Option/Alt',
    escMetaL: 'Left Command/Win',
    sound: 'Key sounds',
    volume: (v: number) => `Volume (${Math.round(v * 100)}%)`,
    autoStart: 'Launch at login',
    autoStartFail: 'Failed to set auto-start: ',
    wechatSection: 'WeChat notifications',
    wechatEnabled: 'Watch WeChat system notifications',
    wechatHint: 'Reads WeChat messages from the system notification center and shows them near the pet (macOS needs Full Disk Access)',
    wechatCheck: 'Check permission',
    wechatOpenSettings: 'Open system privacy settings',
    wechatGranted: 'Permission OK ✓ ready to watch WeChat',
    wechatDenied: 'Not granted: on macOS enable Full Disk Access for this app/terminal in System Settings → Privacy & Security',
    aiSection: 'AI usage',
    aiUsageEnabled: 'Show AI usage badge',
    aiUsageHint: 'Shows the 5-hour quota window remaining and reset countdown near the pet (Kimi For Coding; hover for month total, click to refresh)',
    workSection: 'Work schedule',
    workEnabled: 'Enable work schedule',
    workStart: 'Work start',
    workEnd: 'Work end',
    workDays: 'Work days',
    workEarly: 'Early reminder (min)',
    workEarlyHint: 'Remind N minutes before start/end (0 = off)',
    workDaysShort: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    workNow: 'Today',
    workEarlyOffBtn: 'Leave work early (today)',
    workResumeBtn: 'Resume today schedule',
    workEarlyOffDone: 'Left work early (today)',
    workResumed: 'Today schedule resumed',
    pomoSection: 'Pomodoro',
    workMin: 'Focus length (min)',
    breakMin: 'Break length (min)',
    status: 'Status: ',
    idle: 'idle',
    working: 'Focusing',
    breaking: 'On break',
    minSec: (m: number, s: number) => `${m}m${s}s`,
    start: 'Start',
    stop: 'Stop',
    gamepad: 'Gamepad input (d-pad/buttons control paws)',
    pluginsSection: 'Plugins',
    keysTyped: (n: number) => `${n} keys this session`,
    language: '语言 / Language',
    updateCheck: 'Check for updates',
    updateChecking: 'Checking…',
    updateNone: 'Up to date',
    updateFound: (v: string) => `New version v${v} available`,
    updateConfirm: (v: string) => `Download and install v${v}? (relaunches when done)`,
    updateDownloading: 'Downloading & installing…',
    updateFail: 'Update failed: ',
    updateDev: 'Update check unavailable in dev mode',
    version: 'Version',
    tabModels: '🐱 Models',
    tabWindow: '🪟 Window',
    tabSound: '🔊 Sound & Input',
    tabRemind: '🔔 Reminders',
    tabPomo: '🍅 Pomodoro',
    tabPlugins: '🧩 Plugins',
    tabGeneral: '⚙️ General',
  },
} as const

type Lang = keyof typeof MESSAGES
const t = computed(() => MESSAGES[(config.value?.language as Lang) ?? 'zh-CN'])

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

interface AppConfig {
  schemaVersion: number
  activeModel: string
  alwaysOnTop: boolean
  clickThrough: boolean
  hoverHide: boolean
  hoverHideDelaySecs: number
  holdModifier: string
  soundEnabled: boolean
  soundVolume: number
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

const models = ref<ModelInfo[]>([])
const config = ref<AppConfig | null>(null)
const message = ref('')

// ---------- 模型分组：同一角色的不同模式（标准/键盘/手柄…）聚合为一张卡片 ----------
interface ModelVariant {
  m: ModelInfo
  mode: string // 名称中「 · 」之后的模式部分；无模式时为空串
}
interface ModelGroup {
  base: string
  variants: ModelVariant[]
}
const modelGroups = computed<ModelGroup[]>(() => {
  // 名称形如「角色 · 模式-8位哈希」，分组时剥掉哈希后缀
  const HASH_RE = /-[0-9a-f]{8}$/i
  const groups: ModelGroup[] = []
  const byBase = new Map<string, ModelVariant[]>()
  for (const m of models.value) {
    const i = m.name.lastIndexOf(' · ')
    const base = (i > 0 ? m.name.slice(0, i) : m.name).replace(HASH_RE, '')
    const mode = i > 0 ? m.name.slice(i + 3).replace(HASH_RE, '') : ''
    let variants = byBase.get(base)
    if (!variants) {
      variants = []
      byBase.set(base, variants)
      groups.push({ base, variants })
    }
    variants.push({ m, mode })
  }
  return groups
})
function groupActive(g: ModelGroup): ModelVariant | undefined {
  return g.variants.find((v) => v.m.active)
}
function groupCover(g: ModelGroup): ModelInfo {
  return (groupActive(g) ?? g.variants[0]).m
}
// 多模式卡片里下拉框的选中项（仅选择，不直接激活；启用/删除对选中项生效）
const selectedVariant = ref<Record<string, string>>({})
function selOf(g: ModelGroup): string {
  const sid = selectedVariant.value[g.base]
  return g.variants.some((v) => v.m.id === sid) ? sid : groupCover(g).id
}
function variantOf(g: ModelGroup, id: string): ModelVariant | undefined {
  return g.variants.find((v) => v.m.id === id)
}
function variantItems(g: ModelGroup): { label: string; value: string }[] {
  return g.variants.map((v) => ({
    label: `${v.mode || v.m.name}${v.m.active ? `（${t.value.inUse}）` : ''}`,
    value: v.m.id,
  }))
}

// ---------- 标签页 ----------
const TABS = [
  { id: 'models', key: 'tabModels' },
  { id: 'window', key: 'tabWindow' },
  { id: 'sound', key: 'tabSound' },
  { id: 'remind', key: 'tabRemind' },
  { id: 'pomo', key: 'tabPomo' },
  { id: 'plugins', key: 'tabPlugins' },
  { id: 'general', key: 'tabGeneral' },
] as const
type TabId = (typeof TABS)[number]['id']
const activeTab = ref<TabId>('models')

async function refresh() {
  models.value = await invoke<ModelInfo[]>('list_models')
  config.value = await invoke<AppConfig>('get_config')
  plugins.value = await invoke<PluginInfo[]>('list_plugins')
}

async function activate(id: string) {
  try {
    await invoke('activate_model', { id })
    await refresh()
  } catch (e) {
    message.value = `${t.value.switchFail}${e}`
  }
}

async function remove(id: string) {
  if (!window.confirm(`${t.value.remove}: ${id}?`)) return
  try {
    await invoke('delete_model', { id })
    await refresh()
  } catch (e) {
    message.value = `${t.value.removeFail}${e}`
  }
}

// ---------- 模型导入 / 模型商店 ----------
const MODEL_STORE_URL = 'https://pet.salvater.cn/store'

async function importModel() {
  try {
    const info = await invoke<ModelInfo | null>('import_model_zip')
    if (info) {
      message.value = t.value.importOk(info.name)
      await refresh()
    }
  } catch (e) {
    message.value = `${t.value.importFail}${e}`
  }
}

async function openModelStore() {
  try {
    await invoke('open_url', { url: MODEL_STORE_URL })
  } catch (e) {
    message.value = `${e}`
  }
}

async function patch(p: Partial<AppConfig>) {
  config.value = await invoke<AppConfig>('set_config', { patch: p })
}

// ---------- 开机自启（走插件，不进 config.json）----------
const autoStart = ref(false)

async function toggleAutoStart(on: boolean) {
  try {
    if (on) await enable()
    else await disable()
    autoStart.value = await isEnabled()
  } catch (e) {
    message.value = `${t.value.autoStartFail}${e}`
  }
}

// ---------- 插件 ----------
interface PluginInfo {
  id: string
  enabled: boolean
}
const plugins = ref<PluginInfo[]>([])
const typingCount = ref(0)

const PLUGIN_NAMES: Record<string, Record<string, string>> = {
  'typing-stats': { 'zh-CN': '会话按键统计', 'en-US': 'Session typing stats' },
  'hourly-reminder': { 'zh-CN': '久坐提醒（每 45 分钟）', 'en-US': 'Break reminder (every 45 min)' },
}

function pluginName(id: string): string {
  return PLUGIN_NAMES[id]?.[config.value?.language ?? 'zh-CN'] ?? id
}

async function togglePlugin(id: string, enabled: boolean) {
  try {
    await invoke('set_plugin_enabled', { id, enabled })
    await refresh()
  } catch (e) {
    message.value = `${String(e)}`
  }
}

// ---------- 番茄钟 ----------
interface PomodoroStatus {
  phase: 'work' | 'break' | 'idle'
  remaining?: number
}
const pomodoroStatus = ref<PomodoroStatus>({ phase: 'idle' })

const pomodoroStatusText = computed(() => {
  const s = pomodoroStatus.value
  if (s.phase === 'idle' || !t.value) return t.value?.idle ?? ''
  const dur =
    s.remaining !== undefined ? t.value.minSec(Math.floor(s.remaining / 60), s.remaining % 60) : ''
  return `${s.phase === 'work' ? t.value.working : t.value.breaking} ${dur}`
})

async function pomodoroStart() {
  if (!config.value) return
  await invoke('pomodoro_start', {
    workMin: config.value.pomodoroWorkMin,
    breakMin: config.value.pomodoroBreakMin,
  })
}

async function pomodoroStop() {
  await invoke('pomodoro_stop')
}

// ---------- 上下班作息 ----------
const workEarlyOff = ref(localStorage.getItem('workEarlyOffDate') === todayKeyForSettings())

function todayKeyForSettings(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function toggleWorkDay(day: number, on: boolean) {
  if (!config.value) return
  const set = new Set(config.value.workDays)
  if (on) set.add(day)
  else set.delete(day)
  await patch({ workDays: [...set].sort((a, b) => a - b) })
}

async function doEarlyOff() {
  localStorage.setItem('workEarlyOffDate', todayKeyForSettings())
  workEarlyOff.value = true
  await emit('pet:work-action', { action: 'early-off' })
  message.value = t.value.workEarlyOffDone
}

// ---------- 微信消息提醒 ----------
const wechatStatus = ref('')

async function checkWechatAccess() {
  try {
    const ok = await invoke<boolean>('check_notify_access')
    wechatStatus.value = ok ? t.value.wechatGranted : t.value.wechatDenied
  } catch (e) {
    wechatStatus.value = String(e)
  }
}

async function openWechatSettings() {
  await invoke('open_notification_settings')
}

async function doResumeWork() {
  localStorage.removeItem('workEarlyOffDate')
  workEarlyOff.value = false
  await emit('pet:work-action', { action: 'resume' })
  message.value = t.value.workResumed
}

// ---------- 检查更新 ----------
const appVersion = ref('')
const updateStatus = ref('')
const checking = ref(false)

async function checkUpdate() {
  if (import.meta.env.DEV) {
    updateStatus.value = t.value.updateDev
    return
  }
  checking.value = true
  updateStatus.value = ''
  try {
    const upd = await check()
    if (!upd) {
      updateStatus.value = t.value.updateNone
    } else {
      updateStatus.value = t.value.updateFound(upd.version)
      if (window.confirm(t.value.updateConfirm(upd.version))) {
        updateStatus.value = t.value.updateDownloading
        await upd.downloadAndInstall()
        await invoke('restart_app')
      }
    }
  } catch (e) {
    updateStatus.value = `${t.value.updateFail}${e}`
  } finally {
    checking.value = false
  }
}

function coverSrc(m: ModelInfo): string | null {
  if (!m.cover) return null
  return convertFileSrc(m.cover)
}

// ---------- 下拉/滑块选项 ----------
const langItems = [
  { label: '简体中文', value: 'zh-CN' },
  { label: 'English', value: 'en-US' },
]
const hoverDelayItems = computed(() => [
  { label: t.value.sec3, value: 3 },
  { label: t.value.sec10, value: 10 },
  { label: t.value.sec30, value: 30 },
  { label: t.value.sec60, value: 60 },
])
const escapeKeyItems = computed(() => [
  { label: t.value.escNone, value: 'none' },
  { label: t.value.escShiftL, value: 'ShiftLeft' },
  { label: t.value.escShiftR, value: 'ShiftRight' },
  { label: t.value.escCtrlL, value: 'ControlLeft' },
  { label: t.value.escCtrlR, value: 'ControlRight' },
  { label: t.value.escAltL, value: 'AltLeft' },
  { label: t.value.escMetaL, value: 'MetaLeft' },
])

// 音量滑块：0-100 本地值，拖动结束（@change）才提交配置
const volume = ref(60)
watch(
  () => config.value?.soundVolume,
  (v) => {
    if (v !== undefined) volume.value = Math.round(v * 100)
  },
  { immediate: true },
)

onMounted(() => {
  void refresh()
  void getVersion()
    .then((v) => (appVersion.value = v))
    .catch(() => {})
  void isEnabled()
    .then((v) => (autoStart.value = v))
    .catch(() => {})
  void listen<AppConfig>('pet:config-changed', ({ payload }) => {
    // 避免覆盖滑块拖动中的值：仅在无本地改动场景同步
    config.value = payload
  })
  void listen<PomodoroStatus>('pet:pomodoro', ({ payload }) => {
    pomodoroStatus.value = payload
  })
  void listen<number>('pet:models-seeded', () => {
    void refresh()
  })
  void listen<{ count: number }>('pet:typing-stats', ({ payload }) => {
    typingCount.value = payload.count
  })
})
</script>

<template>
  <UApp>
    <div class="layout">
      <aside class="sidebar">
        <div class="brand">
          <span class="brand-icon">🐾</span>
          <h1>{{ t.title }}</h1>
        </div>
        <nav class="tabs">
          <button
            v-for="tab in TABS"
            :key="tab.id"
            class="tab"
            :class="{ active: activeTab === tab.id }"
            @click="activeTab = tab.id"
          >
            {{ t[tab.key] }}
          </button>
        </nav>
        <USelect
          :model-value="config?.language ?? 'zh-CN'"
          :items="langItems"
          class="lang"
          @update:model-value="patch({ language: String($event) })"
        />
      </aside>

      <main class="content">
        <UAlert v-if="message" color="info" variant="soft" :title="message" class="mb-3" />

        <!-- 模型 -->
        <section v-show="activeTab === 'models'">
          <div class="section-head">
            <h2>{{ t.models }}</h2>
            <div class="head-actions">
              <UButton variant="soft" size="sm" @click="importModel">{{ t.importModel }}</UButton>
              <UButton variant="outline" size="sm" @click="openModelStore">{{ t.modelStore }}</UButton>
            </div>
          </div>
          <p class="hint">{{ t.importHint }}</p>
          <ul class="model-list">
            <li v-for="g in modelGroups" :key="g.base" :class="{ active: !!groupActive(g) }">
              <img v-if="coverSrc(groupCover(g))" :src="coverSrc(groupCover(g))!" class="cover" alt="" />
              <div v-else class="cover placeholder">🐱</div>
              <div class="meta">
                <div class="name">
                  {{ g.base }}
                  <UBadge v-if="groupActive(g)" color="primary" size="sm">{{ t.inUse }}</UBadge>
                  <UBadge v-if="g.variants.some((v) => v.m.parameterDriven)" color="neutral" variant="subtle" size="sm">
                    {{ t.paramDriven }}
                  </UBadge>
                </div>
                <div v-if="g.variants.length > 1" class="variants">
                  <USelect
                    :model-value="selOf(g)"
                    :items="variantItems(g)"
                    size="sm"
                    class="w-44"
                    @update:model-value="selectedVariant[g.base] = String($event)"
                  />
                  <UButton
                    v-if="variantOf(g, selOf(g))?.m.kind === 'installed'"
                    color="error"
                    variant="soft"
                    size="xs"
                    @click="remove(selOf(g))"
                  >
                    {{ t.remove }}
                  </UButton>
                </div>
                <div class="id">{{ groupCover(g).id }}</div>
              </div>
              <div class="actions">
                <UButton
                  v-if="groupActive(g)?.m.id !== selOf(g)"
                  size="sm"
                  @click="activate(selOf(g))"
                >
                  {{ t.use }}
                </UButton>
                <UButton
                  v-if="g.variants.length === 1 && g.variants[0].m.kind === 'installed'"
                  color="error"
                  variant="soft"
                  size="sm"
                  @click="remove(g.variants[0].m.id)"
                >
                  {{ t.remove }}
                </UButton>
              </div>
            </li>
          </ul>
        </section>

        <!-- 窗口与行为 -->
        <section v-if="config" v-show="activeTab === 'window'">
          <h2>{{ t.tabWindow }}</h2>
          <div class="row">
            <label>{{ t.petName }}</label>
            <UInput
              :model-value="config.petName"
              :placeholder="t.petNamePlaceholder"
              maxlength="20"
              class="w-48"
              @change="patch({ petName: ($event.target as HTMLInputElement).value })"
            />
          </div>
          <div class="row">
            <label>{{ t.alwaysOnTop }}</label>
            <USwitch
              :model-value="config.alwaysOnTop"
              @update:model-value="patch({ alwaysOnTop: $event === true })"
            />
          </div>
          <div class="row">
            <label>{{ t.clickThrough }}</label>
            <USwitch
              :model-value="config.clickThrough"
              @update:model-value="patch({ clickThrough: $event === true })"
            />
          </div>
          <div class="row">
            <label>{{ t.hoverHide(config.hoverHideDelaySecs) }}</label>
            <USwitch
              :model-value="config.hoverHide"
              @update:model-value="patch({ hoverHide: $event === true })"
            />
          </div>
          <div class="row">
            <label>{{ t.hoverDelay }}</label>
            <USelect
              :model-value="config.hoverHideDelaySecs"
              :items="hoverDelayItems"
              class="w-32"
              @update:model-value="patch({ hoverHideDelaySecs: Number($event) })"
            />
          </div>
          <div class="row">
            <label>{{ t.escapeKey }}</label>
            <USelect
              :model-value="config.holdModifier"
              :items="escapeKeyItems"
              class="w-48"
              @update:model-value="patch({ holdModifier: String($event) })"
            />
          </div>
        </section>

        <!-- 声音与输入 -->
        <section v-if="config" v-show="activeTab === 'sound'">
          <h2>{{ t.tabSound }}</h2>
          <div class="row">
            <label>{{ t.sound }}</label>
            <USwitch
              :model-value="config.soundEnabled"
              @update:model-value="patch({ soundEnabled: $event === true })"
            />
          </div>
          <div class="row">
            <label>{{ t.volume(volume / 100) }}</label>
            <USlider
              v-model="volume"
              :min="0"
              :max="100"
              class="w-56"
              @change="patch({ soundVolume: volume / 100 })"
            />
          </div>
          <div class="row">
            <label>{{ t.gamepad }}</label>
            <USwitch
              :model-value="config.gamepadEnabled"
              @update:model-value="patch({ gamepadEnabled: $event === true })"
            />
          </div>
        </section>

        <!-- 提醒 -->
        <section v-if="config" v-show="activeTab === 'remind'">
          <h3>{{ t.wechatSection }}</h3>
          <div class="row">
            <label>{{ t.wechatEnabled }}<br /><small class="hint">{{ t.wechatHint }}</small></label>
            <USwitch
              :model-value="config.wechatNotifyEnabled"
              @update:model-value="patch({ wechatNotifyEnabled: $event === true })"
            />
          </div>
          <div class="row">
            <label>{{ wechatStatus }}</label>
            <div class="actions">
              <UButton variant="outline" size="sm" @click="checkWechatAccess">{{ t.wechatCheck }}</UButton>
              <UButton size="sm" @click="openWechatSettings">{{ t.wechatOpenSettings }}</UButton>
            </div>
          </div>

          <h3>{{ t.workSection }}</h3>
          <div class="row">
            <label>{{ t.workEnabled }}</label>
            <USwitch
              :model-value="config.workEnabled"
              @update:model-value="patch({ workEnabled: $event === true })"
            />
          </div>
          <div class="row">
            <label>{{ t.workStart }}</label>
            <UInput
              type="time"
              :model-value="config.workStart"
              class="w-32"
              @change="patch({ workStart: ($event.target as HTMLInputElement).value })"
            />
          </div>
          <div class="row">
            <label>{{ t.workEnd }}</label>
            <UInput
              type="time"
              :model-value="config.workEnd"
              class="w-32"
              @change="patch({ workEnd: ($event.target as HTMLInputElement).value })"
            />
          </div>
          <div class="row">
            <label>{{ t.workDays }}</label>
            <div class="actions">
              <UCheckbox
                v-for="d in 7"
                :key="d"
                :model-value="config.workDays.includes(d)"
                :label="t.workDaysShort[d - 1]"
                @update:model-value="toggleWorkDay(d, $event === true)"
              />
            </div>
          </div>
          <div class="row">
            <label>{{ t.workEarly }}<br /><small class="hint">{{ t.workEarlyHint }}</small></label>
            <UInputNumber
              :model-value="config.workRemindEarlyMin"
              :min="0"
              :max="120"
              class="w-28"
              @update:model-value="patch({ workRemindEarlyMin: Number($event ?? 0) })"
            />
          </div>
          <div class="row">
            <label>{{ t.workNow }}</label>
            <div class="actions">
              <UButton v-if="!workEarlyOff" size="sm" @click="doEarlyOff">{{ t.workEarlyOffBtn }}</UButton>
              <UButton v-else variant="outline" size="sm" @click="doResumeWork">{{ t.workResumeBtn }}</UButton>
            </div>
          </div>

          <h3>{{ t.aiSection }}</h3>
          <div class="row">
            <label>{{ t.aiUsageEnabled }}<br /><small class="hint">{{ t.aiUsageHint }}</small></label>
            <USwitch
              :model-value="config.aiUsageEnabled"
              @update:model-value="patch({ aiUsageEnabled: $event === true })"
            />
          </div>
        </section>

        <!-- 番茄钟 -->
        <section v-if="config" v-show="activeTab === 'pomo'">
          <h2>{{ t.pomoSection }}</h2>
          <div class="row">
            <label>{{ t.workMin }}</label>
            <UInputNumber
              :model-value="config.pomodoroWorkMin"
              :min="1"
              :max="120"
              class="w-28"
              @update:model-value="patch({ pomodoroWorkMin: Number($event ?? 1) })"
            />
          </div>
          <div class="row">
            <label>{{ t.breakMin }}</label>
            <UInputNumber
              :model-value="config.pomodoroBreakMin"
              :min="1"
              :max="60"
              class="w-28"
              @update:model-value="patch({ pomodoroBreakMin: Number($event ?? 1) })"
            />
          </div>
          <div class="row">
            <label>{{ t.status }}{{ pomodoroStatusText }}</label>
            <div class="actions">
              <UButton v-if="pomodoroStatus.phase === 'idle'" size="sm" @click="pomodoroStart">
                {{ t.start }}
              </UButton>
              <UButton v-else color="error" variant="soft" size="sm" @click="pomodoroStop">
                {{ t.stop }}
              </UButton>
            </div>
          </div>
        </section>

        <!-- 插件 -->
        <section v-show="activeTab === 'plugins'">
          <h2>{{ t.pluginsSection }}</h2>
          <div class="row" v-for="p in plugins" :key="p.id">
            <label>{{ pluginName(p.id) }}</label>
            <USwitch
              :model-value="p.enabled"
              @update:model-value="togglePlugin(p.id, $event === true)"
            />
          </div>
          <div class="row">
            <label>{{ t.keysTyped(typingCount) }}</label>
          </div>
        </section>

        <!-- 通用 -->
        <section v-show="activeTab === 'general'">
          <h2>{{ t.tabGeneral }}</h2>
          <div class="row" v-if="config">
            <label>{{ t.language }}</label>
            <USelect
              :model-value="config?.language ?? 'zh-CN'"
              :items="langItems"
              class="w-40"
              @update:model-value="patch({ language: String($event) })"
            />
          </div>
          <div class="row">
            <label>{{ t.autoStart }}</label>
            <USwitch
              :model-value="autoStart"
              @update:model-value="toggleAutoStart($event === true)"
            />
          </div>
          <div class="row">
            <label>
              {{ t.version }} v{{ appVersion }}
              <span v-if="updateStatus" class="message">{{ updateStatus }}</span>
            </label>
            <UButton size="sm" :loading="checking" @click="checkUpdate">
              {{ checking ? t.updateChecking : t.updateCheck }}
            </UButton>
          </div>
        </section>
      </main>
    </div>
  </UApp>
</template>

<style scoped>
.layout {
  display: flex;
  min-height: 100vh;
}
.sidebar {
  width: 200px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 22px 14px;
  border-right: 1px solid #e8e9ed;
  background: #f7f8fa;
  position: sticky;
  top: 0;
  height: 100vh;
  box-sizing: border-box;
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 6px;
}
.brand-icon {
  font-size: 20px;
}
.brand h1 {
  font-size: 16px;
  margin: 0;
  color: #1f2023;
}
.tabs {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.tab {
  text-align: left;
  padding: 8px 12px;
  border: none;
  background: transparent;
  border-radius: 8px;
  font-size: 14px;
  color: #2b2c30;
  cursor: pointer;
}
.tab:hover {
  background: #ececf0;
}
.tab.active {
  background: #4c8bf5;
  color: #fff;
}
.lang {
  margin: 0 4px;
}
.content {
  flex: 1;
  min-width: 0;
  max-width: 720px;
  padding: 24px 24px 48px;
}
h2 {
  font-size: 15px;
  color: #8a8b92;
  margin: 0 0 12px;
}
h3 {
  font-size: 14px;
  color: #8a8b92;
  margin: 20px 0 6px;
}
section {
  background: #ffffff;
  border: 1px solid #e8e9ed;
  border-radius: 12px;
  padding: 16px 20px;
  margin-bottom: 16px;
}
.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.head-actions {
  display: flex;
  gap: 8px;
}
.message {
  color: #2b6cd9;
  font-size: 13px;
  margin-left: 8px;
}
.model-list {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.model-list li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  background: #f7f8fa;
  border: 1px solid #e8e9ed;
  border-radius: 10px;
}
.model-list li.active {
  border-color: #4c8bf5;
  background: #f0f5ff;
}
.cover {
  width: 56px;
  height: 56px;
  object-fit: cover;
  border-radius: 8px;
  background: #ececf0;
  flex: none;
}
.cover.placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
}
.meta {
  flex: 1;
  min-width: 0;
}
.name {
  font-size: 14px;
  display: flex;
  gap: 8px;
  align-items: center;
  color: #1f2023;
}
.id {
  font-size: 12px;
  color: #9a9ba2;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.variants {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.actions {
  display: flex;
  gap: 8px;
  align-items: center;
}
.hint {
  color: #9a9ba2;
  font-weight: 400;
}
.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid #f0f1f4;
  font-size: 14px;
  gap: 16px;
  color: #2b2c30;
}
</style>
