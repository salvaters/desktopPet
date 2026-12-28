import { createRouter, createWebHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'
import StoreView from './views/StoreView.vue'

// vite base 为 './'（可部署到任意子路径），路由基座从 document.baseURI 动态推导：
// 根路径部署 → '/'；GitHub Pages 子路径部署 → '/<repo>/'
const base = new URL('.', document.baseURI).pathname

export const router = createRouter({
  history: createWebHistory(base),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/store', name: 'store', component: StoreView },
    // 未知路径回首页（SPA 场景等同 404 兜底）
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(to) {
    // 带 hash 的站内锚点平滑滚动（#features / #download 等）
    if (to.hash) {
      return { el: to.hash, behavior: 'smooth', top: 80 } // 80 = sticky header 64 + 余量
    }
    return { top: 0 }
  },
})

// 兼容旧链接 /#store（v0.1.5 及更早的桌面端设置页「模型商店」按钮指向这里）
router.beforeEach((to) => {
  if (to.path === '/' && to.hash === '#store') {
    return { name: 'store', replace: true }
  }
})
