<script setup lang="ts">
import HeroSection from '../components/HeroSection.vue'

const pages = [
  { to: '/features', icon: '✨', title: '功能', desc: '逐键互动、鼠标手跟随、作息提醒等 9 项能力' },
  { to: '/models', icon: '🎭', title: '模型', desc: '热门 Live2D 模型抢先看' },
  { to: '/store', icon: '🛍️', title: '模型商店', desc: '66 个模型 zip，下载导入即用' },
  { to: '/download', icon: '⬇️', title: '下载', desc: 'macOS / Windows 安装包' },
  { to: '/faq', icon: '❓', title: '常见问题', desc: '安装、权限与使用答疑' },
]
</script>

<template>
  <HeroSection />
  <section class="section">
    <div class="wrap">
      <ul class="cards">
        <li v-for="p in pages" :key="p.to">
          <RouterLink class="card" :to="p.to">
            <span class="icon">{{ p.icon }}</span>
            <span class="title">{{ p.title }} <i>→</i></span>
            <span class="desc">{{ p.desc }}</span>
          </RouterLink>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.section {
  padding: 8px 0 72px;
}
.cards {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 14px;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 20px 18px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: #fff;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.card:hover {
  border-color: var(--accent);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.06);
}
.icon {
  font-size: 24px;
}
.title {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
}
.title i {
  font-style: normal;
  color: var(--accent);
}
.desc {
  font-size: 13px;
  color: var(--muted);
}
</style>
