<script setup lang="ts">
import { GITHUB_REPO, RELEASES_URL } from '../data/site'
</script>

<template>
  <footer class="footer">
    <div class="wrap inner">
      <div class="brand">
        <span class="logo">🐾</span>
        <span>DesktopPet 桌宠</span>
      </div>
      <nav class="links">
        <a :href="GITHUB_REPO" target="_blank" rel="noopener">GitHub</a>
        <a :href="RELEASES_URL" target="_blank" rel="noopener">Releases</a>
        <RouterLink :to="{ path: '/', hash: '#top' }">回到顶部 ↑</RouterLink>
      </nav>
      <p class="note">用 Tauri 2 + Rust + Live2D 制作 · 官网由 Vue 3 构建</p>
    </div>
  </footer>
</template>

<style scoped>
.footer {
  border-top: 1px solid var(--line);
  padding: 34px 0 44px;
  background: #fffdfa;
}
.inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
}
.logo {
  font-size: 20px;
}
.links {
  display: flex;
  gap: 20px;
  font-size: 14px;
  color: var(--muted);
}
.links a:hover {
  color: var(--ink);
}
.note {
  width: 100%;
  margin: 0;
  font-size: 12px;
  color: var(--muted);
}
</style>