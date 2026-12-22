<script setup lang="ts">
import type { FaqItem } from '../data/site'

defineProps<{
  faqs: FaqItem[]
}>()
</script>

<template>
  <section id="faq" class="section alt">
    <div class="wrap">
      <div class="head">
        <span class="eyebrow teal">FAQ</span>
        <h2>常见问题</h2>
      </div>
      <div class="list">
        <details v-for="(f, i) in faqs" :key="f.q" class="qa" :open="i === 0">
          <summary>{{ f.q }}</summary>
          <p>{{ f.a }}</p>
        </details>
      </div>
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
}
.head {
  text-align: center;
  margin-bottom: 32px;
}
.eyebrow.teal {
  color: var(--teal);
  background: var(--teal-soft);
}
h2 {
  font-size: clamp(26px, 3vw, 34px);
  margin: 14px 0 0;
}
.list {
  max-width: 720px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.qa {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 0 18px;
}
summary {
  cursor: pointer;
  list-style: none;
  padding: 16px 0;
  font-weight: 600;
  font-size: 15px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
summary::-webkit-details-marker {
  display: none;
}
summary::after {
  content: '+';
  color: var(--accent);
  font-size: 20px;
  line-height: 1;
  flex: none;
}
details[open] summary::after {
  content: '−';
}
.qa p {
  margin: 0 0 16px;
  color: var(--muted);
  font-size: 14px;
}
</style>