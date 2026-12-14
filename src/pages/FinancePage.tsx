import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  MessageCircle,
  Plus,
  RotateCcw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/contexts/SubscriptionContext'
import { cn } from '@/lib/cn'
import {
  computeCommissionAmount,
  formatCurrencyBRL,
  formatYearMonthBR,
  getEffectiveStatus,
  getYearMonthBounds,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_OPTIONS,
  shiftYearMonth,
  toYearMonth,
  type EffectiveFinancialStatus,
} from '@/lib/finance'
import { formatDateBR } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { buildPaymentReminderMessage, buildWhatsAppUrl } from '@/lib/whatsapp'
import type {
  FinancialTransactionWithRelations,
  FinancialType,
  Patient,
  PaymentMethod,
  Profile,
} from '@/types/database'
import { PayTransactionModal } from '@/components/finance/PayTransactionModal'
import { TransactionFormModal } from '@/components/finance/TransactionFormModal'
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
import { SearchInput } from '@/components/ui/SearchInput'
import { SegmentedTabs } from '@/components/ui/SegmentedTabs'

type TypeFilter = 'all' | 'income' | 'expense'
type StatusFilter = 'all' | EffectiveFinancialStatus

export function FinancePage() {
  const { clinic, profile } = useAuth()
  const { isWriteLocked } = useSubscription()
  const queryClient = useQueryClient()

  const isAdmin = profile?.role === 'admin'
  const currentYearMonth = useMemo(() => toYearMonth(new Date()), [])

  const [yearMonth, setYearMonth] = useState(currentYearMonth)
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [search, setSearch] = useState('')
  const [showMethodBreakdown, setShowMethodBreakdown] = useState(false)

  const [formModalOpen, setFormModalOpen] = useState(false)
  const [formDefaultType, setFormDefaultType] =
    useState<FinancialType>('income')
  const [payingTransaction, setPayingTransaction] =
    useState<FinancialTransactionWithRelations | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const bounds = useMemo(() => getYearMonthBounds(yearMonth), [yearMonth])

  const {
    data: transactions = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: [
      'finance-transactions',
      clinic?.id,
      bounds.firstDayKey,
      bounds.lastDayKey,
    ],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      const { data, error: queryErr } = await supabase
        .from('financial_transactions')
        .select(
          '*, patient:patient_id(id, full_name, phone), dentist:dentist_id(id, full_name, cro, commission_rate)',
        )
        .eq('clinic_id', clinic.id)
        .gte('due_date', bounds.firstDayKey)
        .lte('due_date', bounds.lastDayKey)
        .order('due_date', { ascending: true })
        .order('created_at', { ascending: false })

      if (queryErr) throw queryErr
      return (data ?? []).map((row) => {
        const tx = row as FinancialTransactionWithRelations
        return {
          ...tx,
          amount: Number(tx.amount ?? 0),
          commission_rate:
            tx.commission_rate !== null ? Number(tx.commission_rate) : null,
        }
      })
    },
  })

  const { data: patients = [] } = useQuery({
    queryKey: ['finance-patients', clinic?.id],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      const { data, error: patErr } = await supabase
        .from('patients')
        .select('id, full_name, phone')
        .eq('clinic_id', clinic.id)
        .eq('is_active', true)
        .order('full_name', { ascending: true })

      if (patErr) throw patErr
      return (data ?? []) as Pick<Patient, 'id' | 'full_name' | 'phone'>[]
    },
  })

  const { data: dentists = [] } = useQuery({
    queryKey: ['finance-dentists', clinic?.id],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      const { data, error: dentErr } = await supabase
        .from('profiles')
        .select('id, full_name, cro, role, commission_rate')
        .eq('clinic_id', clinic.id)
        .in('role', ['dentist', 'admin'])
        .eq('is_active', true)
        .order('full_name', { ascending: true })

      if (dentErr) throw dentErr
      return (data ?? []).map((d) => ({
        ...(d as Pick<
          Profile,
          'id' | 'full_name' | 'cro' | 'role' | 'commission_rate'
        >),
        commission_rate: Number((d as Profile).commission_rate ?? 0),
      }))
    },
  })

  const invalidateFinance = async () => {
    if (!clinic?.id) return
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ['finance-transactions', clinic.id],
      }),
      queryClient.invalidateQueries({
        queryKey: ['commissions-paid', clinic.id],
      }),
      queryClient.invalidateQueries({
        queryKey: ['commissions-open-forecast', clinic.id],
      }),
      queryClient.invalidateQueries({
        queryKey: ['dashboard-finance', clinic.id],
      }),
    ])
  }

  const statusMutation = useMutation({
    mutationFn: async (params: {
      id: string
      status: 'pending' | 'canceled'
    }) => {
      if (!supabase) throw new Error('Supabase não configurado.')
      const { error: updateErr } = await supabase
        .from('financial_transactions')
        .update({
          status: params.status,
          paid_at: null,
        })
        .eq('id', params.id)

      if (updateErr) throw updateErr
    },
    onSuccess: async () => {
      setActionError(null)
      await invalidateFinance()
    },
    onError: (err) => {
      setActionError((err as Error).message)
    },
  })

  const summary = useMemo(() => {
    let incomePaid = 0
    let incomePending = 0
    let incomeOverdue = 0
    let overdueCount = 0
    let expensePaid = 0
    let expensePending = 0

    for (const tx of transactions) {
      const effective = getEffectiveStatus(tx)
      if (effective === 'canceled') continue

      if (tx.type === 'income') {
        if (effective === 'paid') {
          incomePaid += tx.amount
        } else if (effective === 'overdue') {
          incomePending += tx.amount
          incomeOverdue += tx.amount
          overdueCount += 1
        } else {
          incomePending += tx.amount
        }
      } else {
        if (effective === 'paid') {
          expensePaid += tx.amount
        } else {
          expensePending += tx.amount
        }
      }
    }

    return {
      incomePaid,
      incomePending,
      incomeOverdue,
      overdueCount,
      expensePaid,
      expensePending,
      realizedBalance: incomePaid - expensePaid,
    }
  }, [transactions])

  // Conferência por meio de pagamento (inspirado no Simples Dental)
  const paymentMethodSummary = useMemo(() => {
    const map = new Map<
      PaymentMethod,
      { method: PaymentMethod; label: string; income: number; expense: number }
    >()

    for (const opt of PAYMENT_METHOD_OPTIONS) {
      map.set(opt.value, {
        method: opt.value,
        label: opt.label,
        income: 0,
        expense: 0,
      })
    }

    for (const tx of transactions) {
      if (tx.status !== 'paid') continue
      const method: PaymentMethod = tx.payment_method ?? 'other'
      const entry = map.get(method)
      if (!entry) continue
      if (tx.type === 'income') entry.income += tx.amount
      else entry.expense += tx.amount
    }

    return Array.from(map.values()).filter(
      (item) => item.income > 0 || (isAdmin && item.expense > 0),
    )
  }, [transactions, isAdmin])

  const filteredTransactions = useMemo(() => {
    const term = search.trim().toLowerCase()
    return transactions.filter((tx) => {
      if (isAdmin && typeFilter !== 'all' && tx.type !== typeFilter) {
        return false
      }

      const effective = getEffectiveStatus(tx)
      if (statusFilter !== 'all' && effective !== statusFilter) {
        return false
      }

      if (!term) return true
      if (tx.description.toLowerCase().includes(term)) return true
      if (tx.category?.toLowerCase().includes(term)) return true
      if (tx.patient?.full_name.toLowerCase().includes(term)) return true
      if (tx.dentist?.full_name.toLowerCase().includes(term)) return true
      return false
    })
  }, [transactions, isAdmin, typeFilter, statusFilter, search])

  const openNewTransaction = (type: FinancialType) => {
    setActionError(null)
    setFormDefaultType(type)
    setFormModalOpen(true)
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
            Fluxo de Caixa
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#112A34]">
            {isAdmin ? 'Financeiro' : 'Contas a Receber'}
          </h1>
          <p className="mt-1 text-sm capitalize text-ink-muted">
            Vencimentos de {formatYearMonthBR(yearMonth)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Button
              variant="outline"
              disabled={isWriteLocked}
              onClick={() => openNewTransaction('expense')}
            >
              <TrendingDown className="h-4 w-4 text-[#A23B3B]" />
              Nova despesa
            </Button>
          )}
          <Button
            disabled={isWriteLocked}
            onClick={() => openNewTransaction('income')}
          >
            <Plus className="h-4 w-4" />
            Nova receita / parcelamento
          </Button>
        </div>
      </div>

      {/* Navegação de mês */}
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

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={showMethodBreakdown ? 'secondary' : 'outline'}
                onClick={() => setShowMethodBreakdown((prev) => !prev)}
              >
                <CreditCard className="h-3.5 w-3.5" />
                Por meio de pagamento
              </Button>

              {isAdmin && (
                <Link to="/comissoes">
                  <Button size="sm" variant="outline">
                    Relatório de comissões
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Cartões de resumo */}
      {isAdmin ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="pt-5">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                <span>Recebido</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-mist/80 text-sage-700">
                  <TrendingUp className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-xl font-bold tabular-nums text-sage-700">
                {formatCurrencyBRL(summary.incomePaid)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Parcelas pagas no mês
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-5">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                <span>A receber</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFF6E6] text-[#946016]">
                  <CircleDollarSign className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-xl font-bold tabular-nums text-ink">
                {formatCurrencyBRL(summary.incomePending)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {summary.overdueCount > 0
                  ? `${formatCurrencyBRL(summary.incomeOverdue)} em atraso`
                  : 'Nenhuma parcela em atraso'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-5">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                <span>Despesas</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FDF0F0] text-[#A23B3B]">
                  <TrendingDown className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-xl font-bold tabular-nums text-[#A23B3B]">
                {formatCurrencyBRL(summary.expensePaid + summary.expensePending)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Pagas: {formatCurrencyBRL(summary.expensePaid)} • Pendentes:{' '}
                {formatCurrencyBRL(summary.expensePending)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-5">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                <span>Saldo realizado</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-mist/80 text-sage-700">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
              </div>
              <p
                className={cn(
                  'mt-3 text-xl font-bold tabular-nums',
                  summary.realizedBalance >= 0
                    ? 'text-sage-700'
                    : 'text-[#A23B3B]',
                )}
              >
                {formatCurrencyBRL(summary.realizedBalance)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Recebido − Despesas pagas
              </p>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="pt-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                Recebido no mês
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-sage-700">
                {formatCurrencyBRL(summary.incomePaid)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                A receber no mês
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                {formatCurrencyBRL(summary.incomePending)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                Em atraso no mês
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-[#A23B3B]">
                {formatCurrencyBRL(summary.incomeOverdue)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {summary.overdueCount}{' '}
                {summary.overdueCount === 1
                  ? 'parcela vencida'
                  : 'parcelas vencidas'}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Conferência por Meio de Pagamento */}
      {showMethodBreakdown && (
        <Card>
          <CardHeader>
            <CardTitle>Conferência por Meio de Pagamento</CardTitle>
            <CardDescription>
              Totais efetivamente pagos/recebidos com vencimento em {formatYearMonthBR(yearMonth)}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {paymentMethodSummary.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Nenhum lançamento quitado neste mês ainda.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {paymentMethodSummary.map((item) => (
                  <div
                    key={item.method}
                    className="rounded-2xl border border-sand-soft bg-ivory/60 p-3.5 space-y-1"
                  >
                    <p className="text-xs font-semibold text-ink">
                      {item.label}
                    </p>
                    <p className="text-xs text-sage-700">
                      Recebido:{' '}
                      <strong className="tabular-nums">
                        {formatCurrencyBRL(item.income)}
                      </strong>
                    </p>
                    {isAdmin && (
                      <>
                        <p className="text-xs text-[#A23B3B]">
                          Pago:{' '}
                          <strong className="tabular-nums">
                            {formatCurrencyBRL(item.expense)}
                          </strong>
                        </p>
                        <p className="border-t border-sand-soft pt-1 text-xs font-semibold text-ink tabular-nums">
                          Saldo: {formatCurrencyBRL(item.income - item.expense)}
                        </p>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Filtros e busca */}
      <div className="space-y-3">
        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por descrição, categoria, paciente ou dentista..."
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          {isAdmin && (
            <SegmentedTabs
              value={typeFilter}
              onChange={setTypeFilter}
              items={[
                { id: 'all', label: 'Tudo' },
                { id: 'income', label: 'A Receber' },
                { id: 'expense', label: 'A Pagar' },
              ]}
            />
          )}

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'Todos status' },
                { id: 'pending', label: 'Pendentes' },
                { id: 'overdue', label: 'Atrasados' },
                { id: 'paid', label: 'Pagos' },
                { id: 'canceled', label: 'Cancelados' },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors',
                  statusFilter === pill.id
                    ? 'border-sage-600 bg-sage-600 text-white'
                    : 'border-sand bg-ivory-surface text-ink-muted hover:bg-ivory',
                )}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {actionError && (
        <NoticeBanner
          tone="danger"
          title="Erro na operação"
          description={actionError}
          onDismiss={() => setActionError(null)}
        />
      )}

      {/* Lista de lançamentos */}
      {isLoading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-ink-muted">
            Carregando lançamentos financeiros...
          </CardContent>
        </Card>
      ) : error ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[#A23B3B]">
            Erro ao carregar financeiro. Verifique se o SQL da Etapa 5 foi executado no Supabase.
          </CardContent>
        </Card>
      ) : filteredTransactions.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-2.5">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ivory text-sage-600">
              <CircleDollarSign className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-ink">
              Nenhum lançamento encontrado para este período/filtro.
            </p>
            <p className="text-xs text-ink-muted">
              Use os botões acima para registrar uma receita ou despesa.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredTransactions.map((tx) => {
            const effective = getEffectiveStatus(tx)
            const installmentLabel =
              tx.installment_total > 1
                ? `Parcela ${tx.installment_number}/${tx.installment_total}`
                : undefined

            const waUrl =
              tx.type === 'income' &&
              (effective === 'pending' || effective === 'overdue') &&
              tx.patient?.phone
                ? buildWhatsAppUrl(
                    tx.patient.phone,
                    buildPaymentReminderMessage({
                      patientName: tx.patient.full_name,
                      clinicName: clinic?.name ?? 'Consultório',
                      description: tx.description,
                      amountFormatted: formatCurrencyBRL(tx.amount),
                      dueDateBR: formatDateBR(tx.due_date),
                      installmentLabel,
                      isOverdue: effective === 'overdue',
                    }),
                  )
                : null

            return (
              <Card
                key={tx.id}
                className={cn(
                  'border-l-4',
                  tx.type === 'income'
                    ? 'border-l-sage-600'
                    : 'border-l-[#C04848]',
                )}
              >
                <CardContent className="pt-4 pb-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={tx.type === 'income' ? 'sage' : 'rose'}>
                          {tx.type === 'income' ? 'Receita' : 'Despesa'}
                        </Badge>

                        {effective === 'paid' ? (
                          <Badge variant="sage">Pago</Badge>
                        ) : effective === 'overdue' ? (
                          <Badge variant="rose">Atrasado</Badge>
                        ) : effective === 'canceled' ? (
                          <Badge variant="slate">Cancelado</Badge>
                        ) : (
                          <Badge variant="amber">Pendente</Badge>
                        )}

                        {installmentLabel && (
                          <Badge variant="default">{installmentLabel}</Badge>
                        )}

                        {tx.category && (
                          <span className="text-xs text-ink-muted">
                            • {tx.category}
                          </span>
                        )}
                      </div>

                      <p className="text-base font-semibold text-ink">
                        {tx.description}
                      </p>

                      <p className="text-xs text-ink-muted">
                        Vencimento: <strong className="text-ink">{formatDateBR(tx.due_date)}</strong>
                        {tx.payment_method
                          ? ` • ${PAYMENT_METHOD_LABELS[tx.payment_method]}`
                          : ''}
                        {tx.patient && (
                          <>
                            {' • Paciente: '}
                            <Link
                              to={`/pacientes/${tx.patient.id}`}
                              className="font-medium text-ink hover:text-sage-700 hover:underline"
                            >
                              {tx.patient.full_name}
                            </Link>
                          </>
                        )}
                        {tx.dentist && ` • ${tx.dentist.full_name}`}
                        {isAdmin &&
                          tx.type === 'income' &&
                          tx.dentist &&
                          Number(tx.commission_rate ?? 0) > 0 &&
                          ` (comissão ${tx.commission_rate}% = ${formatCurrencyBRL(
                            computeCommissionAmount(
                              tx.amount,
                              tx.commission_rate,
                            ),
                          )})`}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center md:flex-col md:items-end shrink-0">
                      <p
                        className={cn(
                          'text-lg font-semibold tabular-nums',
                          effective === 'canceled'
                            ? 'text-ink-muted line-through'
                            : tx.type === 'income'
                              ? 'text-sage-700'
                              : 'text-[#A23B3B]',
                        )}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatCurrencyBRL(tx.amount)}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(effective === 'pending' ||
                          effective === 'overdue') && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => setPayingTransaction(tx)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Dar baixa
                            </Button>

                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-moss bg-mist/80 px-3 text-xs font-medium text-[#1E7569] hover:bg-mist"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                Cobrar
                              </a>
                            )}

                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={statusMutation.isPending}
                              onClick={() =>
                                statusMutation.mutate({
                                  id: tx.id,
                                  status: 'canceled',
                                })
                              }
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Cancelar
                            </Button>
                          </>
                        )}

                        {isAdmin && effective === 'paid' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={statusMutation.isPending}
                            onClick={() =>
                              statusMutation.mutate({
                                id: tx.id,
                                status: 'pending',
                              })
                            }
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reabrir
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {clinic && profile && (
        <>
          <TransactionFormModal
            isOpen={formModalOpen}
            onClose={() => setFormModalOpen(false)}
            clinicId={clinic.id}
            userId={profile.id}
            userRole={profile.role}
            defaultType={formDefaultType}
            patients={patients}
            dentists={dentists}
            onSaved={invalidateFinance}
          />

          <PayTransactionModal
            transaction={payingTransaction}
            onClose={() => setPayingTransaction(null)}
            onSaved={invalidateFinance}
          />
        </>
      )}
    </div>
  )
}
