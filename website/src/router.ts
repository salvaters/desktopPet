import { createRouter, createWebHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'
import FeaturesView from './views/FeaturesView.vue'
import ModelsView from './views/ModelsView.vue'
import StoreView from './views/StoreView.vue'
import DownloadView from './views/DownloadView.vue'
import FaqView from './views/FaqView.vue'

// vite base 为 './'（可部署到任意子路径），路由基座从 document.baseURI 动态推导：
// 根路径部署 → '/'；GitHub Pages 子路径部署 → '/<repo>/'
const base = new URL('.', document.baseURI).pathname

export const router = createRouter({
  history: createWebHistory(base),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/features', name: 'features', component: FeaturesView },
    { path: '/models', name: 'models', component: ModelsView },
    { path: '/store', name: 'store', component: StoreView },
    { path: '/download', name: 'download', component: DownloadView },
    { path: '/faq', name: 'faq', component: FaqView },
    // 未知路径回首页（SPA 场景等同 404 兜底）
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(_to, _from, savedPosition) {
    // 浏览器前进/后退时恢复原滚动位置
    if (savedPosition) return savedPosition
    return { top: 0 }
  },
})

// 旧版单页锚点链接 → 对应独立页面（v0.1.5 及更早的桌面端外链、分享过的旧链接）
const LEGACY_HASH: Record<string, string> = {
  '#features': '/features',
  '#models': '/models',
  '#store': '/store',
  '#download': '/download',
  '#faq': '/faq',
}

router.beforeEach((to) => {
  if (to.path === '/' && to.hash && LEGACY_HASH[to.hash]) {
    return { path: LEGACY_HASH[to.hash], replace: true }
  }
})
