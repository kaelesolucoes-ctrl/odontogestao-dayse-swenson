import { RefreshCw, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from '@/components/ui/Button'

export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 right-4 left-4 z-50 md:bottom-5 md:left-auto md:w-96 rounded-2xl border border-teal-200 bg-white p-4 shadow-lg"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            Nova atualização disponível
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            Atualize para carregar as melhorias mais recentes do sistema.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Fechar aviso de atualização"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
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
