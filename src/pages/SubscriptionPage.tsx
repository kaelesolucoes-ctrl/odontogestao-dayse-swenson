import { useState, type FormEvent } from 'react'
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useOfflineSync } from '@/contexts/OfflineSyncContext'
import { useSubscription } from '@/contexts/SubscriptionContext'
import { SUBSCRIPTION_STATUS_META } from '@/lib/licensing'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { NoticeBanner } from '@/components/ui/NoticeBanner'
import { ProgressBar } from '@/components/ui/ProgressBar'

function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

export function SubscriptionPage() {
  const { clinic, profile } = useAuth()
  const { isOnline } = useOfflineSync()
  const {
    subscription,
    accessState,
    daysRemainingInPeriod,
    graceDaysRemaining,
    activeUsersCount,
    maxActiveUsers,
    migrationPending,
    isChecking,
    lastVerifiedAt,
    refreshSubscription,
    redeemLicenseKey,
  } = useSubscription()

  const [licenseInput, setLicenseInput] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'danger'
    message: string
  } | null>(null)

  const statusMeta = subscription
    ? SUBSCRIPTION_STATUS_META[subscription.status]
    : { label: 'Ativa', badgeVariant: 'teal' as const }

  const userUsagePercent =
    maxActiveUsers > 0
      ? Math.min(100, (activeUsersCount / maxActiveUsers) * 100)
      : 0

  const handleRedeem = async (e: FormEvent) => {
    e.preventDefault()
    setFeedback(null)
    setSubmitting(true)
    try {
      const { error } = await redeemLicenseKey(licenseInput)
      if (error) {
        setFeedback({ tone: 'danger', message: error })
      } else {
        setLicenseInput('')
        setFeedback({
          tone: 'success',
          message: 'Chave validada! Assinatura renovada e liberada com sucesso.',
        })
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#6C7A78]">
            Licenciamento SaaS • {clinic?.name ?? 'Consultório'}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#112A34]">
            Assinatura e Licença
          </h1>
          <p className="mt-1 text-sm text-[#6C7A78]">
            Controle por clínica, limite de usuários ativos e renovação por chave de licença.
          </p>
        </div>

        <Button
          variant="outline"
          size="md"
          disabled={!isOnline || isChecking}
          onClick={() => void refreshSubscription()}
        >
          <RefreshCw
            className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`}
          />
          {isChecking ? 'Verificando...' : 'Verificar licença agora'}
        </Button>
      </div>

      {migrationPending && (
        <NoticeBanner
          tone="warning"
          title="Tabela de assinaturas ainda não criada no Supabase"
          description="Execute o script supabase/migrations/009_licenciamento_saas.sql no SQL Editor do Supabase para ativar o controle de assinaturas, tolerância e limite de usuários."
        />
      )}

      {feedback && (
        <NoticeBanner
          tone={feedback.tone}
          title={
            feedback.tone === 'success'
              ? 'Licença atualizada'
              : 'Não foi possível ativar a chave'
          }
          description={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Resumo do Plano */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>
                  {subscription?.plan_name ?? 'Plano Profissional'}
                </CardTitle>
                <CardDescription>
                  Licença vinculada à clínica • Código:{' '}
                  <span className="font-mono font-medium text-[#112A34]">
                    {subscription?.license_key ?? 'Aguardando SQL 009'}
                  </span>
                </CardDescription>
              </div>
              <Badge variant={statusMeta.badgeVariant}>
                {statusMeta.label}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-[#D5E0DE] bg-[#EBF3F1]/60 p-4">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#6C7A78]">
                  Vencimento atual
                </p>
                <p className="mt-1.5 text-base font-bold text-[#112A34]">
                  {formatDateTimeBR(subscription?.current_period_end)}
                </p>
                <p className="mt-1 text-xs text-[#6C7A78]">
                  {daysRemainingInPeriod > 0
                    ? `${daysRemainingInPeriod} dia(s) restante(s)`
                    : 'Período encerrado'}
                </p>
              </div>

              <div className="rounded-2xl border border-[#D5E0DE] bg-[#EBF3F1]/60 p-4">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#6C7A78]">
                  Tolerância (Grace)
                </p>
                <p className="mt-1.5 text-base font-bold text-[#112A34]">
                  {subscription?.grace_days ?? 5} dias
                </p>
                <p className="mt-1 text-xs text-[#6C7A78]">
                  {accessState === 'grace_period'
                    ? `${graceDaysRemaining} dia(s) restante(s)`
                    : accessState === 'blocked'
                      ? 'Prazo expirado'
                      : 'Proteção contra queda/atraso'}
                </p>
              </div>

              <div className="rounded-2xl border border-[#D5E0DE] bg-[#EBF3F1]/60 p-4">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#6C7A78]">
                  Última validação
                </p>
                <p className="mt-1.5 text-base font-bold text-[#112A34]">
                  {formatDateTimeBR(lastVerifiedAt)}
                </p>
                <p className="mt-1 text-xs text-[#6C7A78]">
                  {isOnline ? 'Conectado ao servidor' : 'Usando cache local'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#D5E0DE] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#259688]" />
                  <span className="text-sm font-bold text-[#112A34]">
                    Usuários ativos no plano
                  </span>
                </div>
                <span className="text-xs font-bold tabular-nums text-[#1E7569]">
                  {activeUsersCount} de {maxActiveUsers}
                </span>
              </div>
              <ProgressBar value={userUsagePercent} showPercentage={false} />
              <p className="text-xs text-[#6C7A78]">
                Inclui Administrador, Dentistas e Secretárias com acesso ativo simultaneamente na clínica.
              </p>
            </div>

            {subscription?.renewal_url && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D5E0DE] bg-[#EBF3F1] px-4 py-3">
                <p className="text-xs font-medium text-[#1E7569]">
                  Precisa renovar a mensalidade ou ampliar o limite de usuários?
                </p>
                <a
                  href={subscription.renewal_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button size="sm" variant="petrol">
                    <ExternalLink className="h-3.5 w-3.5" />
                    Abrir link de renovação
                  </Button>
                </a>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Ativação por Chave de Licença */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EBF3F1] text-[#1E7569]">
                <KeyRound className="h-4 w-4" />
              </span>
              <div>
                <CardTitle>Ativar / Renovar Chave</CardTitle>
                <CardDescription>
                  Insira a chave fornecida após o pagamento.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent>
            {profile?.role !== 'admin' ? (
              <div className="rounded-2xl border border-[#D5E0DE] bg-[#EBF3F1]/70 p-4 text-xs text-[#6C7A78] space-y-2">
                <div className="flex items-center gap-2 font-bold text-[#112A34]">
                  <ShieldAlert className="h-4 w-4 text-[#259688]" />
                  Acesso restrito ao Administrador
                </div>
                <p>
                  Solicite ao Administrador do consultório a ativação ou renovação da chave de licença.
                </p>
              </div>
            ) : (
              <form onSubmit={handleRedeem} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="license-key-input">Chave de Licença</Label>
                  <Input
                    id="license-key-input"
                    placeholder="ODG-XXXX-XXXX-XXXX"
                    value={licenseInput}
                    onChange={(e) => setLicenseInput(e.target.value.toUpperCase())}
                    disabled={submitting || !isOnline || migrationPending}
                  />
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={
                    submitting ||
                    !isOnline ||
                    migrationPending ||
                    licenseInput.trim().length < 6
                  }
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting ? 'Validando...' : 'Ativar chave de licença'}
                </Button>

                {!isOnline && (
                  <p className="text-xs text-[#946016]">
                    Conecte-se à internet para validar uma nova chave no servidor.
                  </p>
                )}
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
