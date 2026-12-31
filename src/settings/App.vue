<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen, emit } from '@tauri-apps/api/event'
import { attachConsole } from '@tauri-apps/plugin-log'
import { enable, disable, isEnabled } from '@tauri-apps/plugin-autostart'
import { TEXT } from './i18n'
import { useModelGroups } from './useModelGroups'
import { useUpdateCheck } from './useUpdateCheck'
import ModelCard from './ModelCard.vue'
import type { AppConfig, ModelInfo, PluginInfo, PomodoroStatus } from '../types'

void attachConsole()

const models = ref<ModelInfo[]>([])
const config = ref<AppConfig | null>(null)
const message = ref('')

// ---------- i18n ----------
const t = computed(() => TEXT)

// ---------- 模型分组（composable）----------
const { modelGroups, selectedVariant, groupActive, selOf } = useModelGroups(
  models,
  () => t.value.inUse,
)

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

// 删除改用应用内确认弹窗（原生 confirm 是英文通用对话框，观感差）
const removeOpen = ref(false)
const removeTarget = ref('')
const removing = ref(false)

function remove(id: string) {
  removeTarget.value = id
  removeOpen.value = true
}

async function confirmRemove() {
  removing.value = true
  try {
    await invoke('delete_model', { id: removeTarget.value })
    removeOpen.value = false
    await refresh()
  } catch (e) {
    message.value = `${t.value.removeFail}${e}`
  } finally {
    removing.value = false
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
const plugins = ref<PluginInfo[]>([])
const typingCount = ref(0)

const PLUGIN_NAMES: Record<string, string> = {
  'typing-stats': '会话按键统计',
  'hourly-reminder': '久坐提醒（每 45 分钟）',
}

function pluginName(id: string): string {
  return PLUGIN_NAMES[id] ?? id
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

async function doResumeWork() {
  localStorage.removeItem('workEarlyOffDate')
  workEarlyOff.value = false
  await emit('pet:work-action', { action: 'resume' })
  message.value = t.value.workResumed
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

// ---------- 检查更新（composable）----------
const { appVersion, updateStatus, checking, checkUpdate } = useUpdateCheck(t)

// ---------- 下拉/滑块选项 ----------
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
            <ModelCard
              v-for="g in modelGroups"
              :key="g.base"
              :g="g"
              :active-id="groupActive(g)?.m.id"
              :selected-id="selOf(g)"
              :t="t"
              @select="selectedVariant[g.base] = $event"
              @activate="activate"
              @remove="remove"
            />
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

    <!-- 删除模型确认弹窗（窄版） -->
    <UModal v-model:open="removeOpen" :title="t.removeTitle" :ui="{ content: 'max-w-[340px]' }">
      <template #body>
        <p class="remove-desc">{{ t.removeConfirm(removeTarget) }}</p>
      </template>
      <template #footer>
        <div class="remove-footer">
          <UButton color="neutral" variant="subtle" @click="removeOpen = false">
            {{ t.cancel }}
          </UButton>
          <UButton color="error" icon="i-lucide-trash-2" :loading="removing" @click="confirmRemove">
            {{ t.removeConfirmBtn }}
          </UButton>
        </div>
      </template>
    </UModal>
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
/* 删除确认弹窗 */
.remove-desc {
  font-size: 14px;
  line-height: 1.6;
  color: #5a5b61;
  word-break: break-all;
}
.remove-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.model-list {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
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
