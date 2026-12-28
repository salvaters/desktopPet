<script setup lang="ts">
import type { ModelCard } from '../data/site'

defineProps<{
  models: ModelCard[]
}>()
</script>

<template>
  <section id="models" class="section alt">
    <div class="wrap">
      <div class="head">
        <span class="eyebrow teal">模型库</span>
        <h2>热门模型抢先看</h2>
        <p>右键就能换一个喜欢的小伙伴，每个模型都有自己的手型、键帽与鼠标动作。</p>
      </div>
      <ul class="grid">
        <li v-for="m in models" :key="m.name" class="tile">
          <img :src="m.src" :alt="m.name" loading="lazy" draggable="false" />
          <span class="name">{{ m.name }}</span>
        </li>
      </ul>
      <p class="more">全部 66 个模型见<RouterLink :to="{ name: 'store' }">模型商店</RouterLink>，下载 zip 导入即用</p>
    </div>
  </section>
</template>

<style scoped>
.section {
  padding: 72px 0;
}
.alt {
  background: #fffdfa;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}
.head {
  text-align: center;
  max-width: 620px;
  margin: 0 auto 36px;
}
.eyebrow.teal {
  color: var(--teal);
  background: var(--teal-soft);
}
h2 {
  font-size: clamp(26px, 3vw, 34px);
  margin: 14px 0 8px;
}
.head p {
  color: var(--muted);
  margin: 0;
}
.grid {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 14px;
}
.tile {
  position: relative;
  aspect-ratio: 1 / 1;
  border-radius: 16px;
  overflow: hidden;
  background: linear-gradient(160deg, #f4ede6, #ffffff);
  border: 1px solid var(--line);
}
.tile img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.25s ease;
}
.tile:hover img {
  transform: scale(1.06);
}
.name {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 8px;
  font-size: 12px;
  font-weight: 600;
  text-align: center;
  padding: 3px 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.86);
  color: var(--ink);
  backdrop-filter: blur(4px);
}
.more {
  text-align: center;
  color: var(--muted);
  font-size: 13px;
  margin: 22px 0 0;
}
@media (max-width: 960px) {
  .grid {
    grid-template-columns: repeat(4, 1fr);
  }
}
@media (max-width: 560px) {
  .grid {
    grid-template-columns: repeat(3, 1fr);
  }
}
</style>