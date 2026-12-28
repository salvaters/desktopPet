<script setup lang="ts">
import { GITHUB_REPO } from '../data/site'

const links = [
  { to: { path: '/', hash: '#features' }, label: '功能' },
  { to: { path: '/', hash: '#models' }, label: '模型' },
  { to: { name: 'store' }, label: '模型商店' },
  { to: { path: '/', hash: '#download' }, label: '下载' },
  { to: { path: '/', hash: '#faq' }, label: '常见问题' },
]
</script>

<template>
  <header class="header">
    <div class="wrap inner">
      <RouterLink class="brand" :to="{ path: '/' }">
        <span class="logo">🐾</span>
        <span class="name">DesktopPet</span>
        <span class="tag">桌宠</span>
      </RouterLink>
      <nav class="nav">
        <RouterLink v-for="l in links" :key="l.label" :to="l.to">{{ l.label }}</RouterLink>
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
.nav a:hover,
.nav a.router-link-active {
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
