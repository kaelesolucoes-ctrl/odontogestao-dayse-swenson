import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { isTauri } from '@tauri-apps/api/core'
import { App } from '@/App'
import '@/index.css'

// No app Desktop (Tauri), todos os arquivos já vêm embutidos localmente.
// Remove qualquer Service Worker antigo de PWA para que atualizações OTA
// sempre exibam a versão mais recente imediatamente.
if (isTauri() && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then(async (regs) => {
    if (regs.length === 0) return
    await Promise.all(regs.map((r) => r.unregister()))
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
    }
    window.location.reload()
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
