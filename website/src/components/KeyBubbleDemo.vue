<script setup lang="ts">
import { useKeyBubbles } from '../composables/useKeyBubbles'

defineProps<{
  image: string
  imageAlt: string
}>()

const { bubbles, push } = useKeyBubbles()

const SAMPLE_KEYS = ['A', 'S', 'D', 'W', 'Q', 'E', 'R', 'F', 'Space', 'Enter']

function simulateKey(): void {
  const code = SAMPLE_KEYS[Math.floor(Math.random() * SAMPLE_KEYS.length)]!
  push(code === 'Space' ? '␣' : code)
}
</script>

<template>
  <div class="stage">
    <div class="glow" />
    <img class="pet" :src="image" :alt="imageAlt" draggable="false" />
    <TransitionGroup name="bubble" tag="div" class="bubble-layer">
      <span v-for="b in bubbles" :key="b.id" class="bubble">{{ b.label }}</span>
    </TransitionGroup>
    <div class="hint">
      <span>按任意键，看它敲键盘</span>
      <button type="button" class="mini" @click="simulateKey">点我敲一下</button>
    </div>
  </div>
</template>

<style scoped>
.stage {
  position: relative;
  aspect-ratio: 1 / 1;
  width: 100%;
  max-width: 420px;
  margin: 0 auto;
  border-radius: 28px;
  background:
    radial-gradient(circle at 30% 25%, #fff4ea 0%, transparent 55%),
    radial-gradient(circle at 75% 80%, #e6f8f5 0%, transparent 50%),
    #fff;
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
  overflow: hidden;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.glow {
  position: absolute;
  inset: 12% 12% auto;
  height: 60%;
  border-radius: 50%;
  background: radial-gradient(closest-side, rgba(255, 122, 69, 0.18), transparent);
  filter: blur(10px);
}
.pet {
  position: relative;
  width: 84%;
  height: auto;
  max-height: 82%;
  object-fit: contain;
  user-select: none;
  animation: float 4.2s ease-in-out infinite;
}
@keyframes float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-6px);
  }
}
.bubble-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.bubble {
  position: absolute;
  left: 50%;
  top: 40%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid #2b2b2b;
  color: #2b2b2b;
  font-weight: 700;
  font-size: 18px;
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.1);
  animation: rise 1.6s ease-out forwards;
}
.bubble:nth-child(2n) {
  margin-left: -52px;
}
.bubble:nth-child(2n + 1) {
  margin-left: 26px;
}
.bubble-enter-active,
.bubble-leave-active {
  transition: opacity 0.25s ease;
}
.bubble-leave-to {
  opacity: 0;
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translate(-50%, 20px) scale(0.6);
  }
  20% {
    opacity: 1;
    transform: translate(-50%, -10px) scale(1);
  }
  to {
    opacity: 0;
    transform: translate(-50%, -70px) scale(0.95);
  }
}
.hint {
  position: absolute;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
}
.mini {
  border: 1px solid var(--line);
  background: #fff;
  color: var(--ink);
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 12px;
  cursor: pointer;
}
.mini:hover {
  border-color: var(--accent);
  color: var(--accent);
}
</style>