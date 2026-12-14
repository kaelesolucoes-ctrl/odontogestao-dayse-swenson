import { Link, useLocation } from 'react-router-dom'
import { useSubscription } from '@/contexts/SubscriptionContext'
import { Button } from '@/components/ui/Button'
import { NoticeBanner } from '@/components/ui/NoticeBanner'

export function SubscriptionBanner() {
  const { accessState, reason } = useSubscription()
  const location = useLocation()

  if (accessState === 'active') return null

  const onLicensePage = location.pathname === '/licenca'

  return (
    <div className="mb-5">
      <NoticeBanner
        tone={accessState === 'blocked' ? 'danger' : 'warning'}
        title={
          accessState === 'blocked'
            ? 'Modo somente leitura — Assinatura vencida'
            : 'Assinatura em período de tolerância'
        }
        description={
          reason ??
          (accessState === 'blocked'
            ? 'Novos agendamentos, lançamentos e alterações estão bloqueados até a regularização.'
            : 'Regularize sua assinatura para evitar o bloqueio de novos lançamentos.')
        }
        action={
          !onLicensePage ? (
            <Link to="/licenca">
              <Button
                size="sm"
                variant={accessState === 'blocked' ? 'primary' : 'petrol'}
              >
                {accessState === 'blocked'
                  ? 'Renovar / Inserir chave'
                  : 'Regularizar'}
              </Button>
            </Link>
          ) : undefined
        }
      />
    </div>
  )
}
