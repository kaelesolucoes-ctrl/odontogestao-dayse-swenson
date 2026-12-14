import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  Cake,
  CalendarDays,
  CalendarPlus,
  CircleDollarSign,
  Clock,
  MessageCircle,
  Package,
  Percent,
  Shield,
  Users,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useOfflineSync } from '@/contexts/OfflineSyncContext'
import {
  APPOINTMENT_STATUS_META,
  formatFullDateBR,
  getDayRangeISO,
  parseLocalDateKey,
  toLocalDateKey,
  toLocalTimeHHMM,
} from '@/lib/appointments'
import {
  computeCommissionAmount,
  formatCurrencyBRL,
  getEffectiveStatus,
  getYearMonthBounds,
  toYearMonth,
} from '@/lib/finance'
import { getAppointmentsCache, saveAppointmentsCache } from '@/lib/offlineDb'
import {
  getNavItemsForRole,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
} from '@/lib/roles'
import {
  computeProductTotalStock,
  getExpirationStatus,
  isLowStock,
} from '@/lib/stock'
import { supabase } from '@/lib/supabase'
import {
  buildBirthdayGreetingMessage,
  buildWhatsAppUrl,
} from '@/lib/whatsapp'
import type {
  AppointmentWithRelations,
  FinancialTransaction,
  Patient,
  ProductWithBatches,
} from '@/types/database'
import { BackupCard } from '@/components/dashboard/BackupCard'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card'
import { NoticeBanner } from '@/components/ui/NoticeBanner'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { ProgressRing } from '@/components/ui/ProgressRing'
import {
  VerticalChecklist,
  type VerticalChecklistItem,
} from '@/components/ui/VerticalChecklist'

export function DashboardPage() {
  const { profile, clinic } = useAuth()
  const navigate = useNavigate()
  const { isOnline } = useOfflineSync()

  const todayKey = useMemo(() => toLocalDateKey(new Date()), [])
  const dayRange = useMemo(() => getDayRangeISO(todayKey), [todayKey])
  const currentYearMonth = useMemo(() => toYearMonth(new Date()), [])
  const monthBounds = useMemo(
    () => getYearMonthBounds(currentYearMonth),
    [currentYearMonth],
  )

  const { data: todayAppointments = [] } = useQuery({
    queryKey: ['dashboard-appointments', clinic?.id, todayKey],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      if (!navigator.onLine) {
        return getAppointmentsCache(
          clinic.id,
          dayRange.startISO,
          dayRange.endISO,
        )
      }
      try {
        const { data, error } = await supabase
          .from('appointments')
          .select(
            '*, patient:patient_id(id, full_name, phone), dentist:dentist_id(id, full_name, cro)',
          )
          .eq('clinic_id', clinic.id)
          .gte('starts_at', dayRange.startISO)
          .lt('starts_at', dayRange.endISO)
          .order('starts_at', { ascending: true })

        if (error) throw error
        const rows = (data ?? []) as AppointmentWithRelations[]
        await saveAppointmentsCache(
          clinic.id,
          dayRange.startISO,
          dayRange.endISO,
          rows,
        )
        return getAppointmentsCache(
          clinic.id,
          dayRange.startISO,
          dayRange.endISO,
        )
      } catch {
        return getAppointmentsCache(
          clinic.id,
          dayRange.startISO,
          dayRange.endISO,
        )
      }
    },
  })

  const { data: stockAlertCount = 0 } = useQuery({
    queryKey: ['dashboard-stock-alerts', clinic?.id],
    enabled: Boolean(supabase && clinic?.id && isOnline),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return 0
      const { data, error } = await supabase
        .from('products')
        .select('*, batches:product_batches(*)')
        .eq('clinic_id', clinic.id)
        .eq('is_active', true)

      if (error) return 0
      const products = (data ?? []) as ProductWithBatches[]
      let alerts = 0

      for (const product of products) {
        const total = computeProductTotalStock(
          (product.batches ?? []).map((b) => ({
            ...b,
            quantity_current: Number(b.quantity_current ?? 0),
          })),
        )
        if (isLowStock(product, total)) alerts += 1
        for (const batch of product.batches ?? []) {
          if (Number(batch.quantity_current ?? 0) <= 0) continue
          const st = getExpirationStatus(batch.expiration_date).status
          if (st === 'expired' || st === 'expiring_soon') alerts += 1
        }
      }

      return alerts
    },
  })

  const {
    data: financeStats = {
      incomePaid: 0,
      incomePending: 0,
      incomeOverdue: 0,
      expensePaid: 0,
    },
  } = useQuery({
    queryKey: ['dashboard-finance', clinic?.id, currentYearMonth, profile?.role],
    enabled: Boolean(
      supabase &&
        clinic?.id &&
        isOnline &&
        (profile?.role === 'admin' || profile?.role === 'receptionist'),
    ),
    queryFn: async () => {
      if (!supabase || !clinic?.id) {
        return {
          incomePaid: 0,
          incomePending: 0,
          incomeOverdue: 0,
          expensePaid: 0,
        }
      }
      const { data, error } = await supabase
        .from('financial_transactions')
        .select('type, amount, status, due_date')
        .eq('clinic_id', clinic.id)
        .gte('due_date', monthBounds.firstDayKey)
        .lte('due_date', monthBounds.lastDayKey)

      if (error) {
        return {
          incomePaid: 0,
          incomePending: 0,
          incomeOverdue: 0,
          expensePaid: 0,
        }
      }

      let incomePaid = 0
      let incomePending = 0
      let incomeOverdue = 0
      let expensePaid = 0

      for (const row of (data ?? []) as Pick<
        FinancialTransaction,
        'type' | 'amount' | 'status' | 'due_date'
      >[]) {
        const amount = Number(row.amount ?? 0)
        const effective = getEffectiveStatus(row)
        if (effective === 'canceled') continue

        if (row.type === 'income') {
          if (effective === 'paid') incomePaid += amount
          else if (effective === 'overdue') {
            incomePending += amount
            incomeOverdue += amount
          } else {
            incomePending += amount
          }
        } else if (effective === 'paid') {
          expensePaid += amount
        }
      }

      return { incomePaid, incomePending, incomeOverdue, expensePaid }
    },
  })

  const {
    data: commissionStats = { totalGenerated: 0, pendingPayout: 0 },
  } = useQuery({
    queryKey: [
      'dashboard-commissions',
      clinic?.id,
      currentYearMonth,
      profile?.role,
      profile?.id,
    ],
    enabled: Boolean(
      supabase &&
        clinic?.id &&
        isOnline &&
        (profile?.role === 'admin' || profile?.role === 'dentist'),
    ),
    queryFn: async () => {
      if (!supabase || !clinic?.id || !profile?.id) {
        return { totalGenerated: 0, pendingPayout: 0 }
      }
      let query = supabase
        .from('financial_transactions')
        .select('amount, commission_rate, commission_paid_at')
        .eq('clinic_id', clinic.id)
        .eq('type', 'income')
        .eq('status', 'paid')
        .not('dentist_id', 'is', null)
        .gte('paid_at', monthBounds.startISO)
        .lt('paid_at', monthBounds.endExclusiveISO)

      if (profile.role === 'dentist') {
        query = query.eq('dentist_id', profile.id)
      }

      const { data, error } = await query
      if (error) return { totalGenerated: 0, pendingPayout: 0 }

      let totalGenerated = 0
      let pendingPayout = 0
      for (const row of data ?? []) {
        const comm = computeCommissionAmount(
          Number(row.amount ?? 0),
          Number(row.commission_rate ?? 0),
        )
        totalGenerated += comm
        if (!row.commission_paid_at) pendingPayout += comm
      }
      return { totalGenerated, pendingPayout }
    },
  })

  const { data: birthdayPatients = [] } = useQuery({
    queryKey: ['dashboard-birthdays', clinic?.id],
    enabled: Boolean(supabase && clinic?.id && isOnline),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      const { data, error } = await supabase
        .from('patients')
        .select('id, full_name, phone, birth_date')
        .eq('clinic_id', clinic.id)
        .eq('is_active', true)
        .not('birth_date', 'is', null)

      if (error) return []
      return (data ?? []) as Pick<
        Patient,
        'id' | 'full_name' | 'phone' | 'birth_date'
      >[]
    },
  })

  const upcomingBirthdays = useMemo(() => {
    const todayLocal = parseLocalDateKey(todayKey)
    const todayYear = todayLocal.getFullYear()
    const items: {
      id: string
      full_name: string
      phone: string
      dayMonthLabel: string
      daysUntil: number
    }[] = []

    for (const p of birthdayPatients) {
      if (!p.birth_date) continue
      const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(p.birth_date)
      if (!match) continue
      const month = Number(match[2])
      const day = Number(match[3])

      let candidate = new Date(todayYear, month - 1, day, 0, 0, 0, 0)
      if (candidate.getTime() < todayLocal.getTime()) {
        candidate = new Date(todayYear + 1, month - 1, day, 0, 0, 0, 0)
      }

      const daysUntil = Math.round(
        (candidate.getTime() - todayLocal.getTime()) / (1000 * 60 * 60 * 24),
      )

      if (daysUntil >= 0 && daysUntil <= 30) {
        items.push({
          id: p.id,
          full_name: p.full_name,
          phone: p.phone,
          dayMonthLabel: `${match[3]}/${match[2]}`,
          daysUntil,
        })
      }
    }

    return items.sort((a, b) => a.daysUntil - b.daysUntil).slice(0, 5)
  }, [birthdayPatients, todayKey])

  if (!profile) return null

  const availableModules = getNavItemsForRole(profile.role).filter(
    (item) => item.path !== '/',
  )

  const visibleTodayAppointments = todayAppointments.filter((a) => {
    if (a.status === 'canceled') return false
    if (profile.role === 'dentist') return a.dentist_id === profile.id
    return true
  })

  const confirmedTodayCount = visibleTodayAppointments.filter(
    (a) => a.status === 'confirmed' || a.status === 'completed',
  ).length

  const completedTodayCount = visibleTodayAppointments.filter(
    (a) => a.status === 'completed',
  ).length

  const dayCompletionPercent =
    visibleTodayAppointments.length > 0
      ? (completedTodayCount / visibleTodayAppointments.length) * 100
      : 0

  const dailyChecklist: VerticalChecklistItem[] = [
    {
      id: 'agenda-dia',
      title: 'Agenda do dia organizada',
      subtitle:
        visibleTodayAppointments.length > 0
          ? `${visibleTodayAppointments.length} consulta(s) • ${confirmedTodayCount} confirmada(s)`
          : 'Nenhuma consulta marcada para hoje',
      status: visibleTodayAppointments.length > 0 ? 'done' : 'up_next',
      statusLabel:
        visibleTodayAppointments.length > 0 ? 'Concluído' : 'Sem agenda',
      onClick: () => navigate('/agenda'),
    },
    {
      id: 'atendimentos-dia',
      title: 'Atendimentos clínicos',
      subtitle:
        visibleTodayAppointments.length > 0
          ? `${completedTodayCount} de ${visibleTodayAppointments.length} finalizado(s)`
          : 'Aguardando agendamentos',
      status:
        visibleTodayAppointments.length === 0
          ? 'up_next'
          : completedTodayCount === visibleTodayAppointments.length
            ? 'done'
            : 'in_progress',
      onClick: () => navigate('/agenda'),
    },
    {
      id: 'estoque-check',
      title: 'Conferência de estoque',
      subtitle: !isOnline
        ? 'Disponível quando online'
        : stockAlertCount === 0
          ? 'Todos os insumos em nível seguro'
          : `${stockAlertCount} alerta(s) de reposição ou validade`,
      status: !isOnline
        ? 'up_next'
        : stockAlertCount === 0
          ? 'done'
          : 'in_progress',
      statusLabel: !isOnline
        ? 'Offline'
        : stockAlertCount === 0
          ? 'Em dia'
          : 'Atenção',
      onClick: () => navigate('/estoque'),
    },
    ...(profile.role === 'admin' || profile.role === 'receptionist'
      ? [
          {
            id: 'financeiro-check',
            title: 'Recebimentos em aberto',
            subtitle: !isOnline
              ? 'Disponível quando online'
              : financeStats.incomeOverdue > 0
                ? `${formatCurrencyBRL(financeStats.incomeOverdue)} em atraso no mês`
                : 'Sem pendências em atraso no mês',
            status: !isOnline
              ? 'up_next'
              : financeStats.incomeOverdue === 0
                ? 'done'
                : 'in_progress',
            statusLabel: !isOnline
              ? 'Offline'
              : financeStats.incomeOverdue === 0
                ? 'Em dia'
                : 'Revisar',
            onClick: () => navigate('/financeiro'),
          } satisfies VerticalChecklistItem,
        ]
      : [
          {
            id: 'comissao-check',
            title: 'Comissões do mês',
            subtitle: isOnline
              ? `Geradas: ${formatCurrencyBRL(commissionStats.totalGenerated)}`
              : 'Disponível quando online',
            status: isOnline ? 'done' : 'up_next',
            statusLabel: isOnline ? 'Atualizado' : 'Offline',
            onClick: () => navigate('/comissoes'),
          } satisfies VerticalChecklistItem,
        ]),
  ]

  return (
    <div className="space-y-8">
      {/* Cabeçalho HealthTech + Ações de 1 clique */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#6C7A78]">
            Visão Geral • {clinic?.name ?? 'Consultório Odontológico'}
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#112A34]">
            Olá, {profile.full_name}
          </h1>
          <p className="mt-1 text-sm capitalize text-[#6C7A78]">
            {formatFullDateBR(todayKey)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/agenda">
            <Button size="md" variant="primary">
              <CalendarPlus className="h-4 w-4" />
              Agendar consulta
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
          <Link to="/pacientes">
            <Button size="md" variant="petrol">
              <Users className="h-4 w-4" />
              Pacientes
            </Button>
          </Link>
          <Link to="/estoque">
            <Button size="md" variant="outline">
              <Package className="h-4 w-4" />
              Estoque
            </Button>
          </Link>
        </div>
      </div>

      {/* Banner informativo não intrusivo (Verde-menta suave #EBF3F1 + texto #1E7569) */}
      <NoticeBanner
        tone="info"
        title={
          visibleTodayAppointments.length > 0
            ? `Expediente com ${visibleTodayAppointments.length} atendimento(s) programado(s) hoje`
            : 'Consultório pronto para novos agendamentos hoje'
        }
        description="Acompanhe o progresso diário no painel abaixo e clique em qualquer etapa do checklist para abrir o módulo correspondente."
        className="bg-white/85 border-[#D5E0DE]"
      />

      {/* Cartões de resumo operacional */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link to="/agenda" className="block group">
          <Card className="h-full transition-all group-hover:border-[#259688]">
            <CardContent className="pt-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#6C7A78]">
                  Consultas hoje
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EBF3F1] text-[#1E7569]">
                  <CalendarDays className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold tabular-nums text-[#112A34]">
                {visibleTodayAppointments.length}
              </p>
              <p className="mt-1 text-xs text-[#6C7A78]">
                {confirmedTodayCount} confirmada(s) ou atendida(s)
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link to="/estoque" className="block group">
          <Card className="h-full transition-all group-hover:border-[#259688]">
            <CardContent className="pt-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#6C7A78]">
                  Alertas de estoque
                </span>
                <span
                  className={
                    stockAlertCount > 0
                      ? 'flex h-9 w-9 items-center justify-center rounded-full bg-[#FFF6E6] text-[#946016]'
                      : 'flex h-9 w-9 items-center justify-center rounded-full bg-[#EBF3F1] text-[#1E7569]'
                  }
                >
                  <AlertTriangle className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold tabular-nums text-[#112A34]">
                {isOnline ? stockAlertCount : '—'}
              </p>
              <p className="mt-1 text-xs text-[#6C7A78]">
                {isOnline
                  ? 'Mínimo, vencendo ou vencidos'
                  : 'Disponível quando online'}
              </p>
            </CardContent>
          </Card>
        </Link>

        {(profile.role === 'admin' || profile.role === 'receptionist') && (
          <Link to="/financeiro" className="block group">
            <Card className="h-full transition-all group-hover:border-[#259688]">
              <CardContent className="pt-5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#6C7A78]">
                    {profile.role === 'admin'
                      ? 'Recebido no mês'
                      : 'A receber no mês'}
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EBF3F1] text-[#1E7569]">
                    <CircleDollarSign className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 text-2xl font-bold tabular-nums text-[#1E7569]">
                  {isOnline
                    ? formatCurrencyBRL(
                        profile.role === 'admin'
                          ? financeStats.incomePaid
                          : financeStats.incomePending,
                      )
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-[#6C7A78]">
                  {profile.role === 'admin'
                    ? `Saldo realizado: ${formatCurrencyBRL(
                        financeStats.incomePaid - financeStats.expensePaid,
                      )}`
                    : `Em atraso: ${formatCurrencyBRL(financeStats.incomeOverdue)}`}
                </p>
              </CardContent>
            </Card>
          </Link>
        )}

        {(profile.role === 'admin' || profile.role === 'dentist') && (
          <Link to="/comissoes" className="block group">
            <Card className="h-full transition-all group-hover:border-[#259688]">
              <CardContent className="pt-5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#6C7A78]">
                    {profile.role === 'admin'
                      ? 'Comissões a repassar'
                      : 'Minha comissão (mês)'}
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EBF3F1] text-[#1E7569]">
                    <Percent className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 text-2xl font-bold tabular-nums text-[#112A34]">
                  {isOnline
                    ? formatCurrencyBRL(
                        profile.role === 'admin'
                          ? commissionStats.pendingPayout
                          : commissionStats.totalGenerated,
                      )
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-[#6C7A78]">
                  {profile.role === 'admin'
                    ? `Geradas no mês: ${formatCurrencyBRL(
                        commissionStats.totalGenerated,
                      )}`
                    : `A receber: ${formatCurrencyBRL(
                        commissionStats.pendingPayout,
                      )}`}
                </p>
              </CardContent>
            </Card>
          </Link>
        )}
      </div>

      {/* Bloco HealthTech: Progresso Circular + Checklist Operacional do Dia */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6C7A78]">
                Acompanhamento em tempo real
              </p>
              <CardTitle className="mt-1">Progresso clínico do dia</CardTitle>
              <CardDescription>
                Visão rápida de atendimentos concluídos e rotinas operacionais da clínica.
              </CardDescription>
            </div>
            <Badge variant="teal">
              {completedTodayCount} de {visibleTodayAppointments.length} atendimento(s)
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-8 md:grid-cols-[220px_1fr] md:items-center">
            <div className="flex flex-col items-center justify-center rounded-2xl bg-[#EBF3F1]/70 p-6 text-center border border-[#D5E0DE]">
              <ProgressRing
                value={dayCompletionPercent}
                subtitle={
                  visibleTodayAppointments.length > 0 ? 'CONCLUÍDO' : 'SEM AGENDA'
                }
              />
              <p className="mt-3 text-xs font-medium text-[#1E7569]">
                {visibleTodayAppointments.length > 0
                  ? `${completedTodayCount} finalizado(s) hoje`
                  : 'Nenhuma consulta para hoje'}
              </p>
            </div>

            <div>
              <VerticalChecklist items={dailyChecklist} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Agenda de Hoje + Coluna Lateral */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  Fluxo do dia
                </p>
                <CardTitle className="mt-1">Agenda de hoje</CardTitle>
                <CardDescription>
                  {profile.role === 'dentist'
                    ? 'Seus atendimentos agendados para hoje.'
                    : 'Atendimentos do consultório para hoje.'}
                </CardDescription>
              </div>
              <Link to="/agenda">
                <Button size="sm" variant="outline">
                  Abrir agenda
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>

            {visibleTodayAppointments.length > 0 && (
              <div className="mt-4 rounded-2xl border border-sand-soft bg-ivory/70 p-3.5">
                <ProgressBar
                  value={dayCompletionPercent}
                  label={`Andamento do dia (${completedTodayCount} de ${visibleTodayAppointments.length} atendido${
                    visibleTodayAppointments.length === 1 ? '' : 's'
                  })`}
                />
              </div>
            )}
          </CardHeader>

          <CardContent>
            {visibleTodayAppointments.length === 0 ? (
              <div className="py-10 text-center text-sm text-ink-muted space-y-2.5">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ivory text-sage-600">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <p className="font-medium text-ink">
                  Nenhuma consulta agendada para hoje.
                </p>
                <p className="text-xs text-ink-muted">
                  Quando houver atendimentos marcados, eles aparecem aqui em ordem de horário.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-sand-soft/80">
                {visibleTodayAppointments.map((appt) => {
                  const meta = APPOINTMENT_STATUS_META[appt.status]
                  return (
                    <div
                      key={appt.id}
                      className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-sand-soft bg-ivory px-3 py-0.5 text-xs font-medium tabular-nums text-ink">
                            <Clock className="h-3 w-3 text-sage-600" />
                            {toLocalTimeHHMM(appt.starts_at)} –{' '}
                            {toLocalTimeHHMM(appt.ends_at)}
                          </span>
                          <Badge variant={meta.badgeVariant}>
                            {meta.label}
                          </Badge>
                        </div>
                        <p className="text-sm font-semibold text-ink">
                          <Link
                            to={`/pacientes/${appt.patient_id}`}
                            className="hover:text-sage-700 hover:underline"
                          >
                            {appt.patient?.full_name ?? 'Paciente'}
                          </Link>
                          {appt.procedure_type && (
                            <span className="font-normal text-ink-muted">
                              {' '}
                              • {appt.procedure_type}
                            </span>
                          )}
                        </p>
                        {profile.role !== 'dentist' && appt.dentist && (
                          <p className="text-xs text-ink-muted">
                            {appt.dentist.full_name}
                          </p>
                        )}
                      </div>

                      <Link
                        to={`/pacientes/${appt.patient_id}`}
                        className="self-start sm:self-auto"
                      >
                        <Button size="sm" variant="ghost">
                          Ver ficha
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          {/* Aniversariantes dos próximos 30 dias */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-mist text-sage-700">
                    <Cake className="h-4 w-4" />
                  </span>
                  <div>
                    <CardTitle>Aniversariantes</CardTitle>
                    <CardDescription>Próximos 30 dias</CardDescription>
                  </div>
                </div>
                {upcomingBirthdays.length > 0 && (
                  <Badge variant="sage">{upcomingBirthdays.length}</Badge>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {!isOnline ? (
                <p className="text-xs text-ink-muted">
                  Disponível quando conectado à internet.
                </p>
              ) : upcomingBirthdays.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Nenhum aniversário cadastrado nos próximos 30 dias.
                </p>
              ) : (
                <div className="divide-y divide-sand-soft/70">
                  {upcomingBirthdays.map((item) => {
                    const waUrl = buildWhatsAppUrl(
                      item.phone,
                      buildBirthdayGreetingMessage(
                        item.full_name,
                        clinic?.name ?? 'Consultório',
                      ),
                    )
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0">
                          <Link
                            to={`/pacientes/${item.id}`}
                            className="block truncate text-xs font-semibold text-ink hover:text-sage-700 hover:underline"
                          >
                            {item.full_name}
                          </Link>
                          <p className="text-[11px] text-ink-muted">
                            {item.dayMonthLabel} •{' '}
                            {item.daysUntil === 0
                              ? 'Hoje!'
                              : item.daysUntil === 1
                                ? 'Amanhã'
                                : `em ${item.daysUntil} dias`}
                          </p>
                        </div>

                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-[#D5E0DE] bg-[#EBF3F1] px-2.5 text-[11px] font-medium text-[#1E7569] hover:bg-[#D5E0DE]/70"
                          >
                            <MessageCircle className="h-3 w-3" />
                            Parabéns
                          </a>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {profile.role === 'admin' && clinic && (
            <BackupCard
              clinicId={clinic.id}
              clinicName={clinic.name}
              isOnline={isOnline}
            />
          )}

          <Card className="border-[#D5E0DE] bg-[#EBF3F1]">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#112A34] text-white">
                  <Shield className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#1E7569]">
                    Permissões ativas
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-[#112A34]">
                    {ROLE_LABELS[profile.role]}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#6C7A78]">
                    {ROLE_DESCRIPTIONS[profile.role]}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Atalhos rápidos */}
      <div className="space-y-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#6C7A78]">
          Módulos do consultório
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {availableModules.map((item) => {
            const Icon = item.icon
            return (
              <Link key={item.path} to={item.path} className="group block">
                <Card className="h-full transition-all group-hover:-translate-y-0.5 group-hover:border-[#259688]">
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EBF3F1] text-[#1E7569] transition-colors group-hover:bg-[#259688] group-hover:text-white">
                        <Icon className="h-5 w-5" />
                      </div>
                      <ArrowRight className="h-4 w-4 text-[#D5E0DE] transition-transform group-hover:translate-x-0.5 group-hover:text-[#259688]" />
                    </div>
                    <CardTitle className="mt-4">{item.label}</CardTitle>
                    <CardDescription>{item.description}</CardDescription>
                  </CardHeader>
                </Card>
              </Link>
            )
          })}
        </div>
      </div>
    </div>
  )
}
