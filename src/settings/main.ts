import { createApp } from 'vue'
import { attachConsole } from '@tauri-apps/plugin-log'
import './nuxtui.css'
import App from './App.vue'

void attachConsole()
createApp(App).mount('#app')
