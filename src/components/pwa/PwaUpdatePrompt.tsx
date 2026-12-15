import { isTauri } from '@tauri-apps/api/core'
import { RefreshCw, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from '@/components/ui/Button'

function WebPwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 right-4 left-4 z-50 md:bottom-5 md:left-auto md:w-96 rounded-2xl border border-[#D5E0DE] bg-white p-4 shadow-lg"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-[#112A34]">
            Nova atualização disponível
          </p>
          <p className="mt-0.5 text-xs text-[#6C7A78]">
            Atualize para carregar as melhorias mais recentes do sistema.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Fechar aviso de atualização"
          className="rounded-lg p-1 text-[#6C7A78] hover:bg-[#EBF3F1] hover:text-[#112A34] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setNeedRefresh(false)}
        >
          Depois
        </Button>
        <Button
          size="sm"
          onClick={() => void updateServiceWorker(true)}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Atualizar agora
        </Button>
      </div>
    </div>
  )
}

export function PwaUpdatePrompt() {
  // No app desktop Tauri, as atualizações são gerenciadas pelo DesktopUpdaterPrompt (OTA)
  if (isTauri()) return null
  return <WebPwaUpdatePrompt />
}
