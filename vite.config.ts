import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import ui from '@nuxt/ui/vite'
import { fileURLToPath, URL } from 'node:url'

// Tauri 期望固定的前端端口；MPA：pet 主窗口 + settings 设置窗口
export default defineConfig({
  plugins: [vue(), ui()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  envPrefix: ['TAURI_'],
  // 预打包全部依赖：避免运行中新依赖触发的 optimize+reload 竞态（曾导致设置窗口黑屏）
  optimizeDeps: {
    include: [
      'vue',
      'pixi.js',
      'pixi-live2d-display/cubism4',
      '@tauri-apps/api/core',
      '@tauri-apps/api/event',
      '@tauri-apps/api/window',
      '@tauri-apps/api/app',
      '@tauri-apps/plugin-autostart',
      '@tauri-apps/plugin-log',
      '@tauri-apps/plugin-updater',
    ],
  },
  build: {
    target: 'es2021',
    minify: false,
    sourcemap: true,
    rollupOptions: {
      input: {
        pet: fileURLToPath(new URL('./index.html', import.meta.url)),
        settings: fileURLToPath(new URL('./settings.html', import.meta.url)),
        chat: fileURLToPath(new URL('./chat.html', import.meta.url)),
      },
    },
  },
})
