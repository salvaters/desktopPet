/**
 * HUD：徽章行（工作作息 / AI 用量 / 插件通知 / 番茄钟）+ 对话面板。
 * 徽章与面板都是 DOM（z-index 高于 PIXI canvas）；面板打开时窗口向上扩展、
 * 徽章被遮挡的部分收纳进面板状态行。
 *
 * 徽章/监听器在模块加载时就绪（与原 main.ts 顶层执行顺序一致），
 * 只有对话面板需要 main 注入窗口交互回调，由 initHud 创建并返回 ChatApi。
 */
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { cfg, type QuotaInfo } from './config'
import { initChat, type ChatApi } from './chat'

export interface HudDeps {
  /** 面板位于模型包围盒之外，打开期间需要窗口强制可交互（否则穿透吃不到点击） */
  setInteractive: (interactive: boolean) => void
  /** 面板开/关：主窗口据此向上扩展/收回空间（先扩展再显示面板） */
  onOpenChange: (open: boolean) => void
}

// ---------- 徽章行 ----------

const hudEl = document.createElement('div')
hudEl.style.cssText =
  'position:fixed;left:6px;right:6px;top:4px;display:flex;flex-wrap:wrap;gap:4px;justify-content:space-between;align-items:flex-start;pointer-events:none;z-index:500;font:11px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif'
const pillCss =
  'background:rgba(20,20,24,0.72);color:#fff;padding:2px 8px;border-radius:999px;display:none'
const pomoBadge = document.createElement('div')
pomoBadge.style.cssText = pillCss
const workBadge = document.createElement('div')
workBadge.style.cssText = pillCss + ';color:#7ee787'
// AI 用量徽章（设置里开启）：与工作徽章同款展示，点击手动刷新
const aiBadge = document.createElement('div')
aiBadge.style.cssText = pillCss + ';color:#7ee787;cursor:pointer;display:none'
const pluginBadge = document.createElement('div')
pluginBadge.style.cssText = pillCss + ';color:#ffd166'
hudEl.append(workBadge, aiBadge, pluginBadge, pomoBadge)
document.body.appendChild(hudEl)

// ---------- 对话面板（Claude） ----------

const hudBadges = [workBadge, aiBadge, pluginBadge, pomoBadge]
const badgeDisplayCache = new Map<HTMLElement, string>()

/** 徽章在面板打开时收纳进面板状态行（原位置会被面板遮挡） */
function setBadgesVisible(visible: boolean): void {
  for (const b of hudBadges) {
    if (visible) {
      b.style.display = badgeDisplayCache.get(b) ?? ''
      badgeDisplayCache.delete(b)
    } else {
      badgeDisplayCache.set(b, b.style.display)
      b.style.display = 'none'
    }
  }
}

/** HUD 徽章摘要（工作倒计时 + AI 用量），面板状态行用；无内容返回 null */
function getStatusText(): string | null {
  // 徽章被面板临时隐藏时，真实可见性以暂存的 display 为准（当前 style 已被置为 none）
  const isVisible = (b: HTMLElement): boolean =>
    badgeDisplayCache.has(b)
      ? (badgeDisplayCache.get(b) ?? 'none') !== 'none'
      : b.style.display !== 'none'
  const parts: string[] = []
  if (isVisible(workBadge) && workBadge.textContent) parts.push(workBadge.textContent)
  if (isVisible(aiBadge) && aiBadge.textContent) parts.push(aiBadge.textContent)
  return parts.length > 0 ? parts.join('　') : null
}

export function initHud(deps: HudDeps): ChatApi {
  return initChat({
    hud: hudEl,
    language: () => cfg.language,
    petName: () => cfg.petName,
    setInteractive: deps.setInteractive,
    onOpenChange: deps.onOpenChange,
    setBadgesVisible,
    getStatusText,
  })
}

// ---------- 番茄钟徽章 ----------

function fmtSecs(s: number): string {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

listen<{ phase: string; remaining?: number }>('pet:pomodoro', ({ payload }) => {
  if (payload.phase === 'idle' || payload.remaining === undefined) {
    pomoBadge.style.display = 'none'
    return
  }
  pomoBadge.textContent = `${
    cfg.language === 'en-US'
      ? payload.phase === 'work'
        ? 'Focus'
        : 'Break'
      : payload.phase === 'work'
        ? '专注'
        : '休息'
  } ${fmtSecs(payload.remaining!)}`
  pomoBadge.style.display = 'block'
})

// ---------- 插件 HUD 通知（文案 key → 前端 i18n） ----------

const PLUGIN_HUD_TEXT: Record<string, Record<string, string>> = {
  takeBreak: {
    'zh-CN': '该休息一下啦，喝口水吧 ~',
    'en-US': 'Time for a break — hydrate!',
  },
}
let pluginHideTimer = 0
function showNotice(text: string, durationMs = 12000, prefix?: string): void {
  // 默认带桌宠昵称前缀：如「小喵：上班啦！…」；调用方可覆盖（如微信提醒用「微信：」）
  const name = prefix ?? (cfg.petName ?? '').trim()
  pluginBadge.textContent = name ? `${name}${cfg.language === 'en-US' ? ': ' : '：'}${text}` : text
  pluginBadge.style.display = 'block'
  window.clearTimeout(pluginHideTimer)
  pluginHideTimer = window.setTimeout(() => {
    pluginBadge.style.display = 'none'
  }, durationMs)
}
listen<{ textKey: string; durationMs?: number }>('pet:plugin-hud', ({ payload }) => {
  showNotice(
    PLUGIN_HUD_TEXT[payload.textKey]?.[cfg.language] ?? payload.textKey,
    payload.durationMs ?? 15000,
  )
})

// 微信消息提醒（系统通知监听）
listen<{ title: string; body: string }>('pet:wechat', ({ payload }) => {
  const zh = cfg.language !== 'en-US'
  const title = (payload.title ?? '').trim()
  const body = (payload.body ?? '').trim()
  const text = [title, body].filter(Boolean).join(zh ? '：' : ': ')
  if (text) showNotice(`💬 ${text}`, 15000, zh ? '微信' : 'WeChat')
})

// ---------- 上下班作息（工作时段提醒 / 状态徽章 / 提前下班） ----------

const WORK_EARLY_OFF_KEY = 'workEarlyOffDate'
const workSeen = new Set<string>() // `${date}:${event}` 每日去重

function workTodayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function parseHm(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim())
  if (!m) return null
  const h = Number(m[1])
  const mm = Number(m[2])
  if (h > 23 || mm > 59) return null
  return h * 60 + mm
}

function fmtRemain(mins: number): string {
  const zh = cfg.language !== 'en-US'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (zh) return h > 0 ? `${h}小时${m}分` : `${m}分`
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export function updateWorkSchedule(now: Date): void {
  const zh = cfg.language !== 'en-US'
  const start = parseHm(cfg.workStart)
  const end = parseHm(cfg.workEnd)
  if (!cfg.workEnabled || start === null || end === null || start >= end) {
    workBadge.style.display = 'none'
    return
  }
  const date = workTodayKey(now)
  for (const k of [...workSeen]) if (!k.startsWith(`${date}:`)) workSeen.delete(k)
  const markOnce = (k: string): boolean => {
    const key = `${date}:${k}`
    if (workSeen.has(key)) return false
    workSeen.add(key)
    return true
  }
  const setBadge = (text: string): void => {
    workBadge.textContent = text
    workBadge.style.display = 'block'
  }
  const day = ((now.getDay() + 6) % 7) + 1 // 1=周一 … 7=周日
  if (!cfg.workDays.includes(day)) {
    setBadge(zh ? '今日休息日' : 'Day off')
    return
  }
  if (localStorage.getItem(WORK_EARLY_OFF_KEY) === date) {
    setBadge(zh ? '已提前下班' : 'Left early')
    return
  }
  const t = now.getHours() * 60 + now.getMinutes()
  const early = cfg.workRemindEarlyMin
  if (t < start) {
    setBadge((zh ? '距上班 ' : 'Work in ') + fmtRemain(start - t))
    if (early > 0 && t >= start - early && markOnce('soon-start')) {
      showNotice(
        zh
          ? `还有 ${start - t} 分钟上班，准备开工啦`
          : `${start - t} min until work starts`,
      )
    }
  } else if (t < end) {
    setBadge((zh ? '工作中 · 距下班 ' : 'Working · ends in ') + fmtRemain(end - t))
    if (markOnce('start')) {
      showNotice(zh ? '上班啦！今天也加油 ☕' : 'Work time — let’s go ☕')
    }
    if (early > 0 && t >= end - early && markOnce('soon-end')) {
      showNotice(
        zh
          ? `还有 ${end - t} 分钟下班，准备收尾`
          : `${end - t} min until work ends`,
      )
    }
  } else {
    setBadge(zh ? '已下班' : 'Off work')
    if (markOnce('end')) {
      showNotice(zh ? '下班啦！好好休息 🎉' : 'Work’s done — enjoy your evening 🎉')
    }
  }
}

listen<{ action: string }>('pet:work-action', ({ payload }) => {
  const date = workTodayKey()
  const zh = cfg.language !== 'en-US'
  if (payload.action === 'early-off') {
    localStorage.setItem(WORK_EARLY_OFF_KEY, date)
    showNotice(zh ? '已提前下班，今天辛苦啦 ~' : 'Left work early — rest well!')
  } else if (payload.action === 'resume') {
    localStorage.removeItem(WORK_EARLY_OFF_KEY)
    showNotice(zh ? '已恢复上下班作息' : 'Today’s schedule resumed')
  }
  updateWorkSchedule(new Date())
})

setInterval(() => updateWorkSchedule(new Date()), 1000)

// ---------- AI 用量徽章（设置开启后显示，5 分钟自动刷新 + 点击手动刷新） ----------

const AI_QUOTA_REFRESH_MS = 5 * 60 * 1000

function fmtCountdown(secs: number): string {
  const zh = cfg.language !== 'en-US'
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  if (h > 0) return zh ? `${h}小时${m}分` : `${h}h${m}m`
  return zh ? `${Math.max(1, m)}分` : `${Math.max(1, m)}m`
}

function renderAiQuota(q: QuotaInfo): void {
  const zh = cfg.language !== 'en-US'
  const remain = Math.round((1 - q.fiveHourUsedRatio) * 100)
  aiBadge.textContent = zh
    ? `⚡ 5h窗余${remain}% · ${fmtCountdown(q.fiveHourResetInSecs)}重置`
    : `⚡ 5h left ${remain}% · resets ${fmtCountdown(q.fiveHourResetInSecs)}`
  // 余量告急时橙色警示
  aiBadge.style.color = remain <= 20 ? '#ff9f43' : '#7ee787'
  const days = Math.floor(q.monthResetInSecs / 86400)
  aiBadge.title = zh
    ? `月度总量已用 ${Math.round(q.monthUsedRatio * 100)}%（${Math.max(1, days)} 天后重置）· 点击刷新`
    : `Month total ${Math.round(q.monthUsedRatio * 100)}% used (resets in ${Math.max(1, days)}d) · click to refresh`
  aiBadge.style.display = 'block'
}

export async function refreshAiQuota(): Promise<void> {
  if (!cfg.aiUsageEnabled) {
    aiBadge.style.display = 'none'
    return
  }
  try {
    const q = await invoke<QuotaInfo>('query_ai_quota')
    renderAiQuota(q)
  } catch {
    // 查询失败（非 Kimi 代理/网络问题）降级显示，不打扰
    aiBadge.textContent = '⚡ --'
    aiBadge.style.color = '#fff'
    aiBadge.title = cfg.language !== 'en-US' ? '用量查询不可用（仅支持 Kimi For Coding）' : 'Quota unavailable (Kimi For Coding only)'
    aiBadge.style.display = 'block'
  }
}

aiBadge.addEventListener('click', () => void refreshAiQuota())
setInterval(() => void refreshAiQuota(), AI_QUOTA_REFRESH_MS)
