<script setup lang="ts">
import { computed, ref } from 'vue'
import { STORE_MODELS, storeModelUrl, type StoreModel } from '../data/modelStore'
import { asset } from '../data/site'

const keyword = ref('')
const onlyParamDriven = ref(false)

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return STORE_MODELS.filter((m) => {
    if (onlyParamDriven.value && !m.parameterDriven) return false
    if (kw && !m.name.toLowerCase().includes(kw) && !m.id.toLowerCase().includes(kw)) return false
    return true
  })
})

function fmtSize(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function coverOf(m: StoreModel): string | null {
  return m.cover ? asset(m.cover) : null
}
</script>

<template>
  <section id="store" class="section">
    <div class="wrap">
      <div class="head">
        <span class="eyebrow">模型商店</span>
        <h2>66 个模型，下载即导入</h2>
        <p>
          下载 zip → 设置页「模型商店 → 导入」→ 完成。每个模型包都带稳定 id，
          手型、方向、键帽等校准参数随 id 自动匹配，无需任何手动设置。
        </p>
      </div>

      <div class="toolbar">
        <input
          v-model="keyword"
          class="search"
          type="search"
          placeholder="搜索模型名…"
          aria-label="搜索模型"
        />
        <label class="filter">
          <input v-model="onlyParamDriven" type="checkbox" />
          只看参数驱动（键盘互动）
        </label>
        <span class="count">{{ filtered.length }} / {{ STORE_MODELS.length }}</span>
      </div>

      <ul class="grid">
        <li v-for="m in filtered" :key="m.id" class="card">
          <div class="thumb">
            <img v-if="coverOf(m)" :src="coverOf(m)!" :alt="m.name" loading="lazy" draggable="false" />
            <span v-else class="placeholder">{{ m.name.slice(0, 2) }}</span>
            <span v-if="m.bundled" class="badge bundled">安装包内置</span>
            <span v-if="m.parameterDriven" class="badge pd">参数驱动</span>
          </div>
          <div class="body">
            <span class="name" :title="m.id">{{ m.name }}</span>
            <span class="size">{{ fmtSize(m.size) }}</span>
          </div>
          <a
            class="dl"
            :href="storeModelUrl(m)"
            :download="`${m.name}.zip`"
            target="_blank"
            rel="noopener"
            title="GitHub 直链；国内慢可在链接前加 https://gh-proxy.com/"
          >下载 zip</a>
        </li>
      </ul>

      <p class="hint">
        国内下载慢：把下载链接粘贴到 <code>https://gh-proxy.com/</code> 后面再打开。
        导入后模型目录名即校准 id，方向/手型/键帽等参数自动生效。
      </p>
    </div>
  </section>
</template>

<style scoped>
.section {
  padding: 72px 0;
}
.head {
  text-align: center;
  max-width: 640px;
  margin: 0 auto 28px;
}
.eyebrow {
  color: var(--accent);
  background: var(--accent-soft);
}
h2 {
  font-size: clamp(26px, 3vw, 34px);
  margin: 14px 0 8px;
}
.head p {
  color: var(--muted);
  margin: 0;
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 22px;
}
.search {
  flex: 1 1 220px;
  max-width: 320px;
  padding: 9px 14px;
  border: 1px solid var(--line);
  border-radius: 999px;
  font-size: 14px;
  background: #fff;
  color: var(--ink);
  outline: none;
}
.search:focus {
  border-color: var(--accent);
}
.filter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--muted);
  cursor: pointer;
  user-select: none;
}
.count {
  margin-left: auto;
  font-size: 13px;
  color: var(--muted);
}
.grid {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}
.card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  border-radius: 16px;
  overflow: hidden;
  background: #fff;
  transition: box-shadow 0.2s ease, border-color 0.2s ease;
}
.card:hover {
  border-color: var(--accent);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.06);
}
.thumb {
  position: relative;
  aspect-ratio: 4 / 3;
  background: linear-gradient(160deg, #f4ede6, #ffffff);
}
.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.placeholder {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 28px;
  font-weight: 700;
  color: var(--accent);
}
.badge {
  position: absolute;
  top: 8px;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  backdrop-filter: blur(4px);
}
.badge.pd {
  left: 8px;
  background: rgba(37, 99, 235, 0.12);
  color: #2563eb;
}
.badge.bundled {
  right: 8px;
  background: rgba(22, 163, 74, 0.12);
  color: #16a34a;
}
.body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px 4px;
}
.name {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.size {
  flex: 0 0 auto;
  font-size: 12px;
  color: var(--muted);
}
.dl {
  margin: 8px 12px 12px;
  text-align: center;
  font-size: 13px;
  font-weight: 600;
  padding: 8px 0;
  border-radius: 10px;
  border: 1px solid var(--line);
  color: var(--ink);
  background: #fff;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease, border-color 0.2s ease;
}
.dl:hover {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.hint {
  margin: 26px auto 0;
  max-width: 640px;
  text-align: center;
  font-size: 13px;
  color: var(--muted);
}
.hint code {
  background: var(--accent-soft);
  color: var(--accent);
  padding: 1px 6px;
  border-radius: 6px;
}
@media (max-width: 960px) {
  .grid {
    grid-template-columns: repeat(3, 1fr);
  }
}
@media (max-width: 640px) {
  .grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
