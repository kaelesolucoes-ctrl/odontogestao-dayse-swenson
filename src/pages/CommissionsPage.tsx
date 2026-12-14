import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Percent,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import {
  computeCommissionAmount,
  formatCurrencyBRL,
  formatYearMonthBR,
  getYearMonthBounds,
  shiftYearMonth,
  toYearMonth,
} from '@/lib/finance'
import { formatDateBR, formatDateTimeBR } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type {
  FinancialTransactionWithRelations,
  Profile,
} from '@/types/database'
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
import { NoticeBanner } from '@/components/ui/NoticeBanner'

interface DentistSummaryRow {
  dentistId: string
  dentistName: string
  cro: string | null
  count: number
  grossTotal: number
  commissionTotal: number
  commissionPaid: number
  commissionPending: number
  unpaidTxIds: string[]
}

export function CommissionsPage() {
  const { clinic, profile } = useAuth()
  const queryClient = useQueryClient()

  const isAdmin = profile?.role === 'admin'
  const currentYearMonth = useMemo(() => toYearMonth(new Date()), [])

  const [yearMonth, setYearMonth] = useState(currentYearMonth)
  const [dentistFilter, setDentistFilter] = useState<string>('all')
  const [actionError, setActionError] = useState<string | null>(null)

  const bounds = useMemo(() => getYearMonthBounds(yearMonth), [yearMonth])

  const { data: dentists = [] } = useQuery({
    queryKey: ['commissions-dentists', clinic?.id],
    enabled: Boolean(supabase && clinic?.id && isAdmin),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, cro, commission_rate')
        .eq('clinic_id', clinic.id)
        .in('role', ['dentist', 'admin'])
        .order('full_name', { ascending: true })

      if (error) throw error
      return (data ?? []) as Pick<
        Profile,
        'id' | 'full_name' | 'cro' | 'commission_rate'
      >[]
    },
  })

  const {
    data: paidTransactions = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: [
      'commissions-paid',
      clinic?.id,
      yearMonth,
      profile?.id,
      isAdmin,
    ],
    enabled: Boolean(supabase && clinic?.id && profile?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id || !profile?.id) return []

      let query = supabase
        .from('financial_transactions')
        .select(
          '*, patient:patient_id(id, full_name, phone), dentist:dentist_id(id, full_name, cro, commission_rate)',
        )
        .eq('clinic_id', clinic.id)
        .eq('type', 'income')
        .eq('status', 'paid')
        .not('dentist_id', 'is', null)
        .gte('paid_at', bounds.startISO)
        .lt('paid_at', bounds.endExclusiveISO)
        .order('paid_at', { ascending: false })

      if (!isAdmin) {
        query = query.eq('dentist_id', profile.id)
      }

      const { data, error: queryErr } = await query
      if (queryErr) throw queryErr

      return (data ?? []).map((row) => {
        const tx = row as FinancialTransactionWithRelations
        return {
          ...tx,
          amount: Number(tx.amount ?? 0),
          commission_rate:
            tx.commission_rate !== null ? Number(tx.commission_rate) : 0,
        }
      })
    },
  })

  const { data: openForecastTotal = 0 } = useQuery({
    queryKey: ['commissions-open-forecast', clinic?.id, profile?.id, isAdmin],
    enabled: Boolean(supabase && clinic?.id && profile?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id || !profile?.id) return 0

      let query = supabase
        .from('financial_transactions')
        .select('amount, commission_rate')
        .eq('clinic_id', clinic.id)
        .eq('type', 'income')
        .eq('status', 'pending')
        .not('dentist_id', 'is', null)

      if (!isAdmin) {
        query = query.eq('dentist_id', profile.id)
      }

      const { data, error: queryErr } = await query
      if (queryErr) return 0

      return (data ?? []).reduce((sum, item) => {
        return (
          sum +
          computeCommissionAmount(
            Number(item.amount ?? 0),
            Number(item.commission_rate ?? 0),
          )
        )
      }, 0)
    },
  })

  const markPayoutMutation = useMutation({
    mutationFn: async (params: { ids: string[]; paidOut: boolean }) => {
      if (!supabase || params.ids.length === 0) return
      const { error: updateErr } = await supabase
        .from('financial_transactions')
        .update({
          commission_paid_at: params.paidOut ? new Date().toISOString() : null,
        })
        .in('id', params.ids)

      if (updateErr) throw updateErr
    },
    onSuccess: async () => {
      setActionError(null)
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['commissions-paid', clinic?.id],
        }),
        queryClient.invalidateQueries({
          queryKey: ['dashboard-commissions', clinic?.id],
        }),
      ])
    },
    onError: (err) => {
      setActionError((err as Error).message)
    },
  })

  const filteredTransactions = useMemo(() => {
    if (!isAdmin || dentistFilter === 'all') return paidTransactions
    return paidTransactions.filter((tx) => tx.dentist_id === dentistFilter)
  }, [paidTransactions, isAdmin, dentistFilter])

  const summary = useMemo(() => {
    let grossTotal = 0
    let commissionTotal = 0
    let commissionPaid = 0
    let commissionPending = 0

    for (const tx of filteredTransactions) {
      const comm = computeCommissionAmount(tx.amount, tx.commission_rate)
      grossTotal += tx.amount
      commissionTotal += comm
      if (tx.commission_paid_at) {
        commissionPaid += comm
      } else {
        commissionPending += comm
      }
    }

    return { grossTotal, commissionTotal, commissionPaid, commissionPending }
  }, [filteredTransactions])

  const dentistSummaryRows = useMemo<DentistSummaryRow[]>(() => {
    const map = new Map<string, DentistSummaryRow>()

    for (const tx of paidTransactions) {
      if (!tx.dentist_id) continue
      const comm = computeCommissionAmount(tx.amount, tx.commission_rate)
      const existing = map.get(tx.dentist_id) ?? {
        dentistId: tx.dentist_id,
        dentistName: tx.dentist?.full_name ?? 'Dentista',
        cro: tx.dentist?.cro ?? null,
        count: 0,
        grossTotal: 0,
        commissionTotal: 0,
        commissionPaid: 0,
        commissionPending: 0,
        unpaidTxIds: [],
      }

      existing.count += 1
      existing.grossTotal += tx.amount
      existing.commissionTotal += comm
      if (tx.commission_paid_at) {
        existing.commissionPaid += comm
      } else {
        existing.commissionPending += comm
        existing.unpaidTxIds.push(tx.id)
      }

      map.set(tx.dentist_id, existing)
    }

    return Array.from(map.values()).sort((a, b) =>
      a.dentistName.localeCompare(b.dentistName),
    )
  }, [paidTransactions])

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
          Repasses Clínicos
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#112A34]">
          {isAdmin ? 'Comissões da Equipe' : 'Minhas Comissões'}
        </h1>
        <p className="mt-1 text-sm capitalize text-ink-muted">
          Apuração de {formatYearMonthBR(yearMonth)} (regime de caixa)
        </p>
      </div>

      <NoticeBanner
        tone="info"
        title="Regime de Caixa ativo"
        description={`As comissões consideram somente parcelas já pagas pelos pacientes no mês. Parcelas ainda em aberto somam ${formatCurrencyBRL(
          openForecastTotal,
        )} em comissão prevista futura.`}
      />

      <Card>
        <CardContent className="pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                aria-label="Mês anterior"
                onClick={() => setYearMonth((prev) => shiftYearMonth(prev, -1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>

              <Button
                variant={yearMonth === currentYearMonth ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setYearMonth(currentYearMonth)}
              >
                Mês atual
              </Button>

              <Button
                variant="outline"
                size="sm"
                aria-label="Próximo mês"
                onClick={() => setYearMonth((prev) => shiftYearMonth(prev, 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>

              <Input
                type="month"
                aria-label="Selecionar mês"
                value={yearMonth}
                onChange={(e) => {
                  if (e.target.value) setYearMonth(e.target.value)
                }}
                className="h-8 w-auto rounded-full text-xs"
              />
            </div>

            {isAdmin && (
              <select
                aria-label="Filtrar por dentista"
                value={dentistFilter}
                onChange={(e) => setDentistFilter(e.target.value)}
                className="h-8 rounded-full border border-sand bg-ivory-surface px-3 text-xs font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500/40"
              >
                <option value="all">Todos os dentistas</option>
                {dentists.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
              Recebido (base)
            </p>
            <p className="mt-2 text-xl font-bold tabular-nums text-ink">
              {formatCurrencyBRL(summary.grossTotal)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
              Comissão gerada
            </p>
            <p className="mt-2 text-xl font-bold tabular-nums text-sage-700">
              {formatCurrencyBRL(summary.commissionTotal)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
              Já repassada
            </p>
            <p className="mt-2 text-xl font-bold tabular-nums text-[#1E7569]">
              {formatCurrencyBRL(summary.commissionPaid)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
              {isAdmin ? 'A repassar' : 'A receber'}
            </p>
            <p className="mt-2 text-xl font-bold tabular-nums text-[#946016]">
              {formatCurrencyBRL(summary.commissionPending)}
            </p>
          </CardContent>
        </Card>
      </div>

      {actionError && (
        <NoticeBanner
          tone="danger"
          title="Erro ao atualizar repasse"
          description={actionError}
          onDismiss={() => setActionError(null)}
        />
      )}

      {isAdmin && dentistSummaryRows.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Resumo por dentista</CardTitle>
            <CardDescription>
              Consolidado para fechamento mensal de repasses.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-sand-soft/70">
            {dentistSummaryRows.map((row) => (
              <div
                key={row.dentistId}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-ink">
                    {row.dentistName}
                    {row.cro ? (
                      <span className="ml-2 text-xs font-normal text-ink-muted">
                        {row.cro}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {row.count}{' '}
                    {row.count === 1 ? 'parcela paga' : 'parcelas pagas'} •
                    Base: {formatCurrencyBRL(row.grossTotal)} • Comissão:{' '}
                    <strong className="text-ink">
                      {formatCurrencyBRL(row.commissionTotal)}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {row.unpaidTxIds.length > 0 ? (
                    <>
                      <Badge variant="amber">
                        <Clock className="h-3 w-3" />
                        A repassar: {formatCurrencyBRL(row.commissionPending)}
                      </Badge>
                      <Button
                        size="sm"
                        disabled={markPayoutMutation.isPending}
                        onClick={() =>
                          markPayoutMutation.mutate({
                            ids: row.unpaidTxIds,
                            paidOut: true,
                          })
                        }
                      >
                        <Check className="h-3.5 w-3.5" />
                        Marcar pendentes como repassadas
                      </Button>
                    </>
                  ) : (
                    <Badge variant="sage">
                      <CheckCircle2 className="h-3 w-3" />
                      Tudo repassado ({formatCurrencyBRL(row.commissionPaid)})
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            Parcelas recebidas no mês ({filteredTransactions.length})
          </CardTitle>
          <CardDescription>
            Cada linha mostra o valor recebido do paciente e a comissão calculada com o percentual vigente no lançamento.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              Carregando comissões...
            </p>
          ) : error ? (
            <p className="py-10 text-center text-sm text-[#A23B3B]">
              Erro ao carregar comissões. Verifique se o SQL da Etapa 5 foi executado no Supabase.
            </p>
          ) : filteredTransactions.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ivory text-sage-600">
                <Percent className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-ink">
                Nenhuma parcela recebida com comissão neste mês.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-sand-soft/70">
              {filteredTransactions.map((tx) => {
                const commAmount = computeCommissionAmount(
                  tx.amount,
                  tx.commission_rate,
                )
                return (
                  <div
                    key={tx.id}
                    className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-ink">
                          {tx.description}
                          {tx.installment_total > 1
                            ? ` (${tx.installment_number}/${tx.installment_total})`
                            : ''}
                        </p>
                        {tx.commission_paid_at ? (
                          <Badge variant="sage">
                            Repassada em{' '}
                            {formatDateBR(tx.commission_paid_at.slice(0, 10))}
                          </Badge>
                        ) : (
                          <Badge variant="amber">A repassar</Badge>
                        )}
                      </div>

                      <p className="text-xs text-ink-muted">
                        Recebido em{' '}
                        {tx.paid_at ? formatDateTimeBR(tx.paid_at) : '—'}
                        {tx.patient ? ` • Paciente: ${tx.patient.full_name}` : ''}
                        {isAdmin && tx.dentist
                          ? ` • ${tx.dentist.full_name}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                      <div className="text-left sm:text-right">
                        <p className="text-sm font-semibold tabular-nums text-sage-700">
                          {formatCurrencyBRL(commAmount)}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {tx.commission_rate ?? 0}% de{' '}
                          {formatCurrencyBRL(tx.amount)}
                        </p>
                      </div>

                      {isAdmin && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={markPayoutMutation.isPending}
                          onClick={() =>
                            markPayoutMutation.mutate({
                              ids: [tx.id],
                              paidOut: !tx.commission_paid_at,
                            })
                          }
                        >
                          {tx.commission_paid_at
                            ? 'Desfazer repasse'
                            : 'Marcar repassada'}
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
