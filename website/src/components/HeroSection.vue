<script setup lang="ts">
import KeyBubbleDemo from './KeyBubbleDemo.vue'
import { GITHUB_REPO, RELEASE_TAG, asset } from '../data/site'

const heroModel = {
  src: asset('covers/m01.png'),
  name: '恐龙流萤',
}
</script>

<template>
  <section id="top" class="hero">
    <div class="wrap grid">
      <div class="copy">
        <span class="eyebrow">🎉 {{ RELEASE_TAG }} · Tauri 2 + Rust · Windows / macOS</span>
        <h1>
          把一只 <em>Live2D</em> 桌宠，<br />
          放在你的桌面上
        </h1>
        <p class="lead">
          打字它就在键盘上敲，鼠标移到哪它的手就跟到哪。内置 5 个热门模型、
          模型商店另有 61 个可下载——透明置顶、点击穿透、右键换肤，一只真正会陪你干活的桌宠。
        </p>
        <div class="cta">
          <RouterLink class="btn btn-primary" :to="{ path: '/', hash: '#download' }">立即下载</RouterLink>
          <a class="btn btn-ghost" :href="GITHUB_REPO" target="_blank" rel="noopener">
            在 GitHub 上查看
          </a>
        </div>
        <ul class="facts">
          <li><b>66</b> 可用模型</li>
          <li><b>2</b> 平台原生体验</li>
          <li><b>0</b> 权限监听键盘</li>
        </ul>
      </div>
      <div class="visual">
        <KeyBubbleDemo :image="heroModel.src" :image-alt="heroModel.name" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero {
  padding: 72px 0 64px;
  position: relative;
  overflow: hidden;
}
.hero::before {
  content: '';
  position: absolute;
  right: -120px;
  top: -120px;
  width: 480px;
  height: 480px;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgba(255, 122, 69, 0.16), transparent);
  pointer-events: none;
}
.grid {
  display: grid;
  grid-template-columns: 1.1fr 0.9fr;
  gap: 48px;
  align-items: center;
}
h1 {
  font-size: clamp(34px, 4.6vw, 54px);
  line-height: 1.18;
  margin: 18px 0 16px;
  letter-spacing: -0.5px;
}
h1 em {
  font-style: normal;
  color: var(--accent);
}
.lead {
  font-size: 17px;
  color: var(--muted);
  margin: 0 0 28px;
  max-width: 520px;
}
.cta {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}
.facts {
  display: flex;
  gap: 34px;
  list-style: none;
  padding: 0;
  margin: 38px 0 0;
  font-size: 13px;
  color: var(--muted);
}
.facts b {
  display: block;
  font-size: 24px;
  color: var(--ink);
  line-height: 1.2;
}
@media (max-width: 860px) {
  .grid {
    grid-template-columns: 1fr;
    gap: 36px;
  }
  .visual {
    order: -1;
  }
  .hero {
    padding-top: 40px;
  }
}
</style>