<script setup lang="ts">
import { computed } from 'vue'
import { RELEASE_TAG, RELEASES_URL, type DownloadItem } from '../data/site'

const props = defineProps<{
  downloads: DownloadItem[]
}>()

const ICONS: Record<DownloadItem['os'], string> = {
  'mac-arm': '',
  'mac-intel': '',
  windows: '⊞',
}

/** 根据访问设备推荐对应系统的安装包（纯展示用） */
const recommended = computed<DownloadItem['os'] | null>(() => {
  const ua = navigator.userAgent
  if (/Windows/i.test(ua)) return 'windows'
  if (/Mac OS X|Macintosh/i.test(ua)) return 'mac-arm'
  return null
})

function isRecommended(item: DownloadItem): boolean {
  return recommended.value === item.os
}
</script>

<template>
  <section id="download" class="section">
    <div class="wrap">
      <div class="head">
        <span class="eyebrow">下载</span>
        <h2>下载 DesktopPet <small>{{ RELEASE_TAG }}</small></h2>
        <p>安装包已内置 66 个模型，安装后首次启动自动释放。</p>
      </div>

      <ul class="list">
        <li v-for="d in props.downloads" :key="d.os" class="item" :class="{ rec: isRecommended(d) }">
          <span class="os-icon">{{ ICONS[d.os] }}</span>
          <div class="meta">
            <div class="label">
              {{ d.label }}
              <span v-if="isRecommended(d)" class="rec-tag">推荐</span>
            </div>
            <div class="file">{{ d.file }} · {{ d.size }}</div>
          </div>
          <a class="btn btn-primary" :href="d.href">下载</a>
        </li>
      </ul>

      <p class="all">
        <a :href="RELEASES_URL" target="_blank" rel="noopener">查看所有版本与更新日志 →</a>
      </p>

      <ul class="tips">
        <li>
          <b>macOS 首次打开</b>：右键应用 →「打开」；若提示「已损坏」，在终端执行
          <code>xattr -cr /Applications/DesktopPet.app</code> 后再打开。
        </li>
        <li><b>Windows 提示 SmartScreen</b>：点击「更多信息」→「仍要运行」。</li>
        <li>应用未做 Apple / Windows 开发者签名，属于正常提示。</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.section {
  padding: 72px 0 64px;
}
.head {
  text-align: center;
  max-width: 620px;
  margin: 0 auto 36px;
}
h2 {
  font-size: clamp(26px, 3vw, 34px);
  margin: 14px 0 8px;
}
h2 small {
  font-size: 15px;
  color: var(--muted);
  font-weight: 600;
  margin-left: 6px;
}
.head p {
  color: var(--muted);
  margin: 0;
}
.list {
  list-style: none;
  padding: 0;
  margin: 0 auto;
  max-width: 720px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.item {
  display: flex;
  align-items: center;
  gap: 16px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 14px 18px;
}
.item.rec {
  border-color: var(--accent);
  box-shadow: 0 8px 24px rgba(255, 122, 69, 0.14);
}
.os-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--accent-soft);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  flex: none;
}
.meta {
  flex: 1;
  min-width: 0;
}
.label {
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
}
.rec-tag {
  font-size: 11px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--accent);
  color: #fff;
}
.file {
  font-size: 12px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.all {
  text-align: center;
  margin: 20px 0 0;
  font-size: 14px;
}
.all a {
  color: var(--accent);
  font-weight: 600;
}
.tips {
  max-width: 720px;
  margin: 34px auto 0;
  padding: 16px 20px 16px 36px;
  background: #fffdf9;
  border: 1px dashed var(--line);
  border-radius: 16px;
  color: var(--muted);
  font-size: 13px;
}
.tips li + li {
  margin-top: 6px;
}
.tips b {
  color: var(--ink);
}
code {
  background: #f4ede6;
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--ink);
}
@media (max-width: 560px) {
  .item {
    flex-wrap: wrap;
  }
  .item .btn {
    width: 100%;
  }
}
</style>