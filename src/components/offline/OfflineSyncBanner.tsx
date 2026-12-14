import { AlertTriangle, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { useOfflineSync } from '@/contexts/OfflineSyncContext'
import { Button } from '@/components/ui/Button'
import { NoticeBanner } from '@/components/ui/NoticeBanner'

export function OfflineSyncBanner() {
  const {
    isOnline,
    outboxItems,
    pendingCount,
    failedCount,
    isSyncing,
    syncNow,
    retryItem,
    discardItem,
  } = useOfflineSync()

  if (isOnline && pendingCount === 0 && failedCount === 0) {
    return null
  }

  const failedItems = outboxItems.filter((item) => item.status === 'failed')

  return (
    <div className="mb-6 space-y-3">
      {!isOnline && (
        <NoticeBanner
          tone="warning"
          title="Sem internet — Modo de Contingência Ativo"
          description="Novos pacientes, novos agendamentos e mudanças de status ficam salvos neste navegador até a internet voltar. Não limpe os dados do navegador enquanto houver pendências."
          action={
            pendingCount > 0 ? (
              <span className="rounded-full bg-[#F2D9AE] px-3 py-1 text-xs font-semibold text-[#6B450C]">
                {pendingCount}{' '}
                {pendingCount === 1 ? 'pendência local' : 'pendências locais'}
              </span>
            ) : undefined
          }
        />
      )}

      {isOnline && pendingCount > 0 && (
        <NoticeBanner
          tone="success"
          title={`Conexão restabelecida — ${pendingCount} ${
            pendingCount === 1 ? 'alteração pendente' : 'alterações pendentes'
          }`}
          description="Envie as alterações feitas durante a queda de internet para sincronizar PC e celular."
          action={
            <Button
              size="sm"
              disabled={isSyncing}
              onClick={() => void syncNow()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
              />
              {isSyncing ? 'Sincronizando...' : 'Sincronizar agora'}
            </Button>
          }
        />
      )}

      {failedItems.length > 0 && (
        <div className="rounded-2xl border border-[#F0CACA] bg-[#FDF0F0] p-4 text-sm text-[#6B2323] space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#C04848]" />
            <div>
              <p className="font-semibold">
                {failedItems.length}{' '}
                {failedItems.length === 1
                  ? 'pendência offline precisa de revisão'
                  : 'pendências offline precisam de revisão'}
              </p>
              <p className="text-xs text-[#8A3232]">
                O item não pôde ser enviado automaticamente (por exemplo, conflito de horário ou CPF duplicado).
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {failedItems.map((item) => (
              <div
                key={item.localId}
                className="flex flex-col gap-2 rounded-xl border border-[#F0CACA] bg-ivory-surface p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink">{item.label}</p>
                  <p className="text-xs text-[#A23B3B]">
                    {item.errorMessage || 'Erro ao sincronizar.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.localId !== undefined && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void retryItem(item.localId!)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Tentar novamente
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void discardItem(item)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[#C04848]" />
                    Descartar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
