import { createApp } from 'vue'
import { attachConsole } from '@tauri-apps/plugin-log'
import ui from '@nuxt/ui/vue-plugin'
import './nuxtui.css'
import App from './App.vue'

void attachConsole()
// .use(ui) 必须：它注入 --ui-color-* 色板变量（缺失会让 ring 回退成文字色的黑边）、color-mode 等运行时插件
createApp(App).use(ui).mount('#app')
