<script setup lang="ts">
import type { Feature } from '../data/site'

defineProps<{
  features: Feature[]
}>()
</script>

<template>
  <section id="features" class="section">
    <div class="wrap">
      <div class="head">
        <span class="eyebrow">功能</span>
        <h2>不只是好看，还很能干</h2>
        <p>从桌面交互到工作提醒，一只桌宠把常用的小工具都串了起来。</p>
      </div>
      <ul class="grid">
        <li v-for="f in features" :key="f.title" class="card" :class="f.tint">
          <span class="icon">{{ f.icon }}</span>
          <h3>{{ f.title }}</h3>
          <p>{{ f.desc }}</p>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.section {
  padding: 72px 0;
}
.head {
  text-align: center;
  max-width: 620px;
  margin: 0 auto 40px;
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
  grid-template-columns: repeat(3, 1fr);
  gap: 18px;
}
.card {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 24px 22px;
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease;
}
.card:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow);
}
.icon {
  display: inline-flex;
  width: 44px;
  height: 44px;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  font-size: 22px;
  margin-bottom: 14px;
}
.card.accent .icon {
  background: var(--accent-soft);
}
.card.teal .icon {
  background: var(--teal-soft);
}
h3 {
  margin: 0 0 6px;
  font-size: 17px;
}
.card p {
  margin: 0;
  font-size: 14px;
  color: var(--muted);
}
@media (max-width: 900px) {
  .grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
@media (max-width: 560px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
</style>