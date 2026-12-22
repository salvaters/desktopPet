import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// base: './' 让构建产物可部署到任意子路径（GitHub Pages 的 /desktopPet/）
export default defineConfig({
  plugins: [vue()],
  base: './',
})