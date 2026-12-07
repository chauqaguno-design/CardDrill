import {createApp} from 'vue'
import App from './App.vue'
import './styles/themes.css'
import './styles/app.css'

if (import.meta.env.PROD && typeof window !== 'undefined' && !('__TAURI_INTERNALS__' in window) && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

createApp(App).mount('#app')
