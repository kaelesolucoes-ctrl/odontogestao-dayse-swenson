import { useEffect, useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { DownloadCloud, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'

interface ReadyUpdate {
  version: string
  installAndRelaunch: () => Promise<void>
}

export function DesktopUpdaterPrompt() {
  const [readyUpdate, setReadyUpdate] = useState<ReadyUpdate | null>(null)
  const [installing, setInstalling] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (!isTauri()) return

    let cancelled = false

    async function checkAndDownload() {
      try {
        const [{ check }, { relaunch }] = await Promise.all([
          import('@tauri-apps/plugin-updater'),
          import('@tauri-apps/plugin-process'),
        ])

        const update = await check()
        if (!update || cancelled) return

        // Baixa silenciosamente em segundo plano e só avisa quando pronto para reiniciar
        await update.download()
        if (cancelled) return

        setReadyUpdate({
          version: update.version,
          installAndRelaunch: async () => {
            await update.install()
            await relaunch()
          },
        })
      } catch {
        // Ignora silenciosamente se estiver offline ou endpoint ainda não publicado
      }
    }

    void checkAndDownload()

    return () => {
      cancelled = true
    }
  }, [])

  if (!readyUpdate || dismissed) return null

  const handleRestart = async () => {
    setInstalling(true)
    try {
      await readyUpdate.installAndRelaunch()
    } catch {
      setInstalling(false)
    }
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 w-[min(360px,calc(100vw-2rem))] rounded-2xl border border-[#D5E0DE] bg-white p-4 shadow-[0_14px_34px_-12px_rgba(17,42,52,0.22)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EBF3F1] text-[#1E7569]">
            <DownloadCloud className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-bold text-[#112A34]">
              Atualização pronta (v{readyUpdate.version})
            </p>
            <p className="mt-0.5 text-xs text-[#6C7A78]">
              A nova versão foi baixada em segundo plano. Reinicie para aplicar.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Fechar aviso de atualização"
          className="rounded-full p-1 text-[#6C7A78] hover:bg-[#EBF3F1] hover:text-[#112A34] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 flex justify-end gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={installing}
          onClick={() => setDismissed(true)}
        >
          Depois
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={installing}
          onClick={() => void handleRestart()}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${installing ? 'animate-spin' : ''}`}
          />
          {installing ? 'Aplicando...' : 'Atualizar e Reiniciar'}
        </Button>
      </div>
    </div>
  )
}
