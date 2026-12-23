<script setup lang="ts">
import { GITHUB_REPO } from '../data/site'

const links = [
  { href: '#features', label: '功能' },
  { href: '#models', label: '模型' },
  { href: '#store', label: '模型商店' },
  { href: '#download', label: '下载' },
  { href: '#faq', label: '常见问题' },
]
</script>

<template>
  <header class="header">
    <div class="wrap inner">
      <a class="brand" href="#top">
        <span class="logo">🐾</span>
        <span class="name">DesktopPet</span>
        <span class="tag">桌宠</span>
      </a>
      <nav class="nav">
        <a v-for="l in links" :key="l.href" :href="l.href">{{ l.label }}</a>
      </nav>
      <a class="gh" :href="GITHUB_REPO" target="_blank" rel="noopener">GitHub ↗</a>
    </div>
  </header>
</template>

<style scoped>
.header {
  position: sticky;
  top: 0;
  z-index: 50;
  backdrop-filter: blur(12px);
  background: rgba(251, 247, 242, 0.82);
  border-bottom: 1px solid var(--line);
}
.inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 64px;
  gap: 16px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 17px;
}
.logo {
  font-size: 22px;
}
.tag {
  font-size: 12px;
  font-weight: 600;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 2px 8px;
  border-radius: 999px;
}
.nav {
  display: flex;
  gap: 26px;
  font-size: 14px;
  color: var(--muted);
}
.nav a:hover {
  color: var(--ink);
}
.gh {
  font-size: 14px;
  font-weight: 600;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: #fff;
}
.gh:hover {
  border-color: var(--ink);
}
@media (max-width: 640px) {
  .nav {
    display: none;
  }
}
</style>