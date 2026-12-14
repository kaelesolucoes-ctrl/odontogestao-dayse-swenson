import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageCircle,
  Pencil,
  Plus,
  SlidersHorizontal,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useOfflineSync } from '@/contexts/OfflineSyncContext'
import { useSubscription } from '@/contexts/SubscriptionContext'
import {
  addDays,
  APPOINTMENT_STATUS_META,
  APPOINTMENT_STATUS_OPTIONS,
  formatFullDateBR,
  formatShortDayBR,
  getDayRangeISO,
  getWeekDateKeys,
  getWeekRangeISO,
  parseLocalDateKey,
  toLocalDateKey,
  toLocalTimeHHMM,
} from '@/lib/appointments'
import { cn } from '@/lib/cn'
import {
  getAppointmentsCache,
  getDentistsCache,
  getPatientsCache,
  saveAppointmentsCache,
  saveDentistsCache,
  savePatientsCache,
  updateCachedAppointmentStatus,
  type CachedAppointment,
} from '@/lib/offlineDb'
import { supabase } from '@/lib/supabase'
import {
  buildAppointmentConfirmationMessage,
  buildWhatsAppUrl,
} from '@/lib/whatsapp'
import type {
  AppointmentStatus,
  AppointmentWithRelations,
  Patient,
  Profile,
} from '@/types/database'
import { AppointmentFormModal } from '@/components/agenda/AppointmentFormModal'
import { AppointmentPopoverModal } from '@/components/agenda/AppointmentPopoverModal'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { SegmentedTabs } from '@/components/ui/SegmentedTabs'
import { Switch } from '@/components/ui/Switch'

type ViewMode = 'day' | 'week'

interface AgendaDisplayPrefs {
  hideSaturday: boolean
  hideSunday: boolean
  dimPast: boolean
  showCanceled: boolean
  compact: boolean
}

const AGENDA_PREFS_KEY = 'odontogestao_agenda_prefs'

const DEFAULT_PREFS: AgendaDisplayPrefs = {
  hideSaturday: false,
  hideSunday: true,
  dimPast: true,
  showCanceled: false,
  compact: false,
}

const GRID_START_HOUR = 7
const GRID_END_HOUR = 20

const TIME_SLOTS: { hour: number; minute: number; label: string }[] = (() => {
  const slots: { hour: number; minute: number; label: string }[] = []
  for (let h = GRID_START_HOUR; h < GRID_END_HOUR; h++) {
    slots.push({
      hour: h,
      minute: 0,
      label: `${String(h).padStart(2, '0')}:00`,
    })
    slots.push({
      hour: h,
      minute: 30,
      label: `${String(h).padStart(2, '0')}:30`,
    })
  }
  return slots
})()

function loadAgendaPrefs(): AgendaDisplayPrefs {
  try {
    const raw = localStorage.getItem(AGENDA_PREFS_KEY)
    if (!raw) return DEFAULT_PREFS
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) }
  } catch {
    return DEFAULT_PREFS
  }
}

export function AgendaPage() {
  const { clinic, profile } = useAuth()
  const { isWriteLocked } = useSubscription()
  const { enqueueAction } = useOfflineSync()
  const queryClient = useQueryClient()

  const todayKey = useMemo(() => toLocalDateKey(new Date()), [])

  const [viewMode, setViewMode] = useState<ViewMode>('week')
  const [dateKey, setDateKey] = useState<string>(todayKey)
  const [dentistFilter, setDentistFilter] = useState<string>(
    profile?.role === 'dentist' ? profile.id : 'all',
  )
  const [prefs, setPrefs] = useState<AgendaDisplayPrefs>(loadAgendaPrefs)
  const [prefsMenuOpen, setPrefsMenuOpen] = useState(false)

  const [modalOpen, setModalOpen] = useState(false)
  const [modalDefaultDate, setModalDefaultDate] = useState<string>(todayKey)
  const [modalDefaultStartTime, setModalDefaultStartTime] =
    useState<string>('09:00')
  const [editingAppointment, setEditingAppointment] =
    useState<AppointmentWithRelations | null>(null)
  const [popoverAppointment, setPopoverAppointment] =
    useState<CachedAppointment | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)

  const updatePref = <K extends keyof AgendaDisplayPrefs>(
    key: K,
    val: AgendaDisplayPrefs[K],
  ) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: val }
      try {
        localStorage.setItem(AGENDA_PREFS_KEY, JSON.stringify(next))
      } catch {
        // noop
      }
      return next
    })
  }

  const range = useMemo(
    () =>
      viewMode === 'day' ? getDayRangeISO(dateKey) : getWeekRangeISO(dateKey),
    [viewMode, dateKey],
  )

  const { data: patients = [] } = useQuery({
    queryKey: ['agenda-patients', clinic?.id],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      if (!navigator.onLine) {
        return getPatientsCache(clinic.id)
      }
      try {
        const { data, error } = await supabase
          .from('patients')
          .select('*')
          .eq('clinic_id', clinic.id)
          .eq('is_active', true)
          .order('full_name', { ascending: true })

        if (error) throw error
        const rows = (data ?? []) as Patient[]
        await savePatientsCache(clinic.id, rows)
        return rows
      } catch (err) {
        if (!navigator.onLine) {
          return getPatientsCache(clinic.id)
        }
        throw err
      }
    },
  })

  const { data: dentists = [] } = useQuery({
    queryKey: ['agenda-dentists', clinic?.id],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      if (!navigator.onLine) {
        return getDentistsCache(clinic.id)
      }
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, cro, role')
          .eq('clinic_id', clinic.id)
          .in('role', ['dentist', 'admin'])
          .eq('is_active', true)
          .order('full_name', { ascending: true })

        if (error) throw error
        const rows = (data ?? []) as Pick<
          Profile,
          'id' | 'full_name' | 'cro' | 'role'
        >[]
        await saveDentistsCache(clinic.id, rows)
        return rows
      } catch (err) {
        if (!navigator.onLine) {
          return getDentistsCache(clinic.id)
        }
        throw err
      }
    },
  })

  const {
    data: appointments = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: [
      'appointments',
      clinic?.id,
      viewMode,
      range.startISO,
      range.endISO,
    ],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      if (!navigator.onLine) {
        return getAppointmentsCache(clinic.id, range.startISO, range.endISO)
      }
      try {
        const { data, error: queryErr } = await supabase
          .from('appointments')
          .select(
            '*, patient:patient_id(id, full_name, phone), dentist:dentist_id(id, full_name, cro)',
          )
          .eq('clinic_id', clinic.id)
          .gte('starts_at', range.startISO)
          .lt('starts_at', range.endISO)
          .order('starts_at', { ascending: true })

        if (queryErr) throw queryErr
        const rows = (data ?? []) as AppointmentWithRelations[]
        await saveAppointmentsCache(
          clinic.id,
          range.startISO,
          range.endISO,
          rows,
        )
        return getAppointmentsCache(clinic.id, range.startISO, range.endISO)
      } catch (err) {
        if (!navigator.onLine) {
          return getAppointmentsCache(clinic.id, range.startISO, range.endISO)
        }
        throw err
      }
    },
  })

  useEffect(() => {
    if (!supabase || !clinic?.id) return
    const client = supabase

    const channel = client
      .channel(`agenda-${clinic.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'appointments',
          filter: `clinic_id=eq.${clinic.id}`,
        },
        () => {
          void queryClient.invalidateQueries({
            queryKey: ['appointments', clinic.id],
          })
        },
      )
      .subscribe()

    return () => {
      void client.removeChannel(channel)
    }
  }, [clinic?.id, queryClient])

  const statusMutation = useMutation({
    mutationFn: async (params: {
      id: string
      status: AppointmentStatus
      patientName?: string
    }) => {
      if (!supabase) throw new Error('Supabase não configurado.')

      if (!navigator.onLine) {
        await updateCachedAppointmentStatus(params.id, params.status)
        await enqueueAction({
          type: 'update_appointment_status',
          label: `Status da consulta (${params.patientName ?? 'Paciente'}): ${APPOINTMENT_STATUS_META[params.status].label}`,
          payload: { id: params.id, status: params.status },
        })
        return
      }

      const { error: updateErr } = await supabase
        .from('appointments')
        .update({ status: params.status })
        .eq('id', params.id)

      if (updateErr) {
        if (
          updateErr.code === '23P01' ||
          updateErr.message.toLowerCase().includes('conflito de horário')
        ) {
          throw new Error(
            'Não foi possível reativar: este horário já foi ocupado por outra consulta.',
          )
        }
        throw updateErr
      }
    },
    onSuccess: async (_data, variables) => {
      setStatusError(null)
      setPopoverAppointment((prev) =>
        prev && prev.id === variables.id
          ? { ...prev, status: variables.status }
          : prev,
      )
      await queryClient.invalidateQueries({
        queryKey: ['appointments', clinic?.id],
      })
    },
    onError: (err) => {
      setStatusError((err as Error).message)
    },
  })

  const filteredAppointments = useMemo(() => {
    return appointments.filter((appt) => {
      if (!prefs.showCanceled && appt.status === 'canceled') return false
      if (dentistFilter !== 'all' && appt.dentist_id !== dentistFilter) {
        return false
      }
      return true
    })
  }, [appointments, prefs.showCanceled, dentistFilter])

  const weekKeys = useMemo(() => getWeekDateKeys(dateKey), [dateKey])

  const visibleWeekKeys = useMemo(() => {
    return weekKeys.filter((key) => {
      const dow = parseLocalDateKey(key).getDay()
      if (prefs.hideSaturday && dow === 6) return false
      if (prefs.hideSunday && dow === 0) return false
      return true
    })
  }, [weekKeys, prefs.hideSaturday, prefs.hideSunday])

  const appointmentsByDay = useMemo(() => {
    const map: Record<string, CachedAppointment[]> = {}
    for (const key of weekKeys) {
      map[key] = []
    }
    for (const appt of filteredAppointments) {
      const key = toLocalDateKey(new Date(appt.starts_at))
      if (!map[key]) map[key] = []
      map[key].push(appt)
    }
    return map
  }, [filteredAppointments, weekKeys])

  const summary = useMemo(() => {
    const active = filteredAppointments.filter(
      (a) => a.status !== 'canceled' && a.status !== 'no_show',
    )
    const confirmed = active.filter((a) => a.status === 'confirmed').length
    const completed = active.filter((a) => a.status === 'completed').length
    return { total: active.length, confirmed, completed }
  }, [filteredAppointments])

  const canEditAppointment = (appt: AppointmentWithRelations): boolean => {
    if (!profile) return false
    if (profile.role === 'admin' || profile.role === 'receptionist') return true
    return appt.dentist_id === profile.id
  }

  const handleOpenCreateAt = (targetDateKey: string, startHHMM: string) => {
    if (isWriteLocked) {
      setStatusError(
        'Modo somente leitura: regularize a assinatura em Assinatura e Licença para criar novos agendamentos.',
      )
      return
    }
    setStatusError(null)
    setEditingAppointment(null)
    setModalDefaultDate(targetDateKey)
    setModalDefaultStartTime(startHHMM)
    setModalOpen(true)
  }

  const handleOpenEdit = (appt: AppointmentWithRelations) => {
    setStatusError(null)
    setEditingAppointment(appt)
    setModalOpen(true)
  }

  const stepDays = viewMode === 'day' ? 1 : 7
  const slotHeightPx = prefs.compact ? 28 : 36
  const totalGridHeightPx = TIME_SLOTS.length * slotHeightPx
  const pxPerMinute = slotHeightPx / 30

  const selectedDentistName = useMemo(() => {
    if (dentistFilter === 'all') return 'Todos'
    return (
      dentists.find((d) => d.id === dentistFilter)?.full_name ?? 'Dentista'
    )
  }, [dentistFilter, dentists])

  const nowMs = Date.now()

  return (
    <div className="space-y-6">
      {/* Cabeçalho calmo */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
            Agenda Clínica
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#112A34]">
            Agenda de Consultas
          </h1>
          <p className="mt-1 text-sm capitalize text-ink-muted">
            {viewMode === 'day'
              ? formatFullDateBR(dateKey)
              : `Semana de ${formatShortDayBR(weekKeys[0])} a ${formatShortDayBR(weekKeys[6])}`}
          </p>
        </div>

        <Button onClick={() => handleOpenCreateAt(dateKey, '09:00')}>
          <CalendarPlus className="h-4 w-4" />
          Nova consulta
        </Button>
      </div>

      {/* Barra única inspirada no Simples Dental no padrão Calm Kit */}
      <Card>
        <CardContent className="pt-5 space-y-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            {/* Esquerda: Seletor de dentista com avatar + resumo */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-sand/80 bg-ivory px-2.5 py-1">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sage-600 text-xs font-semibold text-white">
                  {selectedDentistName.charAt(0).toUpperCase()}
                </span>
                <select
                  aria-label="Filtrar por dentista"
                  value={dentistFilter}
                  onChange={(e) => setDentistFilter(e.target.value)}
                  className="bg-transparent pr-2 text-xs sm:text-sm font-medium text-ink focus:outline-none cursor-pointer"
                >
                  <option value="all">Todos os dentistas</option>
                  {dentists.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Badge variant="default">Ativos: {summary.total}</Badge>
                <Badge variant="sage">Confirmados: {summary.confirmed}</Badge>
                <Badge variant="sage">Atendidos: {summary.completed}</Badge>
              </div>
            </div>

            {/* Direita: Hoje < > Data + Dia/Semana + Opções de visualização */}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={dateKey === todayKey ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setDateKey(todayKey)}
              >
                Hoje
              </Button>

              <Button
                variant="outline"
                size="sm"
                aria-label="Período anterior"
                onClick={() => setDateKey((prev) => addDays(prev, -stepDays))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>

              <Button
                variant="outline"
                size="sm"
                aria-label="Próximo período"
                onClick={() => setDateKey((prev) => addDays(prev, stepDays))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>

              <Input
                type="date"
                aria-label="Escolher data"
                value={dateKey}
                onChange={(e) => {
                  if (e.target.value) setDateKey(e.target.value)
                }}
                className="h-8 w-auto rounded-full text-xs"
              />

              <SegmentedTabs
                value={viewMode}
                onChange={setViewMode}
                items={[
                  { id: 'day', label: 'Dia' },
                  { id: 'week', label: 'Semana' },
                ]}
              />

              <div className="relative">
                <Button
                  size="sm"
                  variant={prefsMenuOpen ? 'secondary' : 'outline'}
                  onClick={() => setPrefsMenuOpen((prev) => !prev)}
                  title="Opções de visualização da agenda"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Visualização</span>
                </Button>

                {prefsMenuOpen && (
                  <div className="absolute right-0 z-40 mt-2 w-72 rounded-2xl border border-sand-soft bg-ivory-surface p-4 shadow-xl space-y-3">
                    <div className="flex items-center justify-between border-b border-sand-soft pb-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Visualização da Agenda
                      </p>
                      <button
                        type="button"
                        onClick={() => setPrefsMenuOpen(false)}
                        className="text-xs font-medium text-sage-700 hover:underline cursor-pointer"
                      >
                        Fechar
                      </button>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink">Visualização compacta</span>
                        <Switch
                          checked={prefs.compact}
                          onCheckedChange={(v) => updatePref('compact', v)}
                          label="Visualização compacta"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink">Ocultar sábado</span>
                        <Switch
                          checked={prefs.hideSaturday}
                          onCheckedChange={(v) => updatePref('hideSaturday', v)}
                          label="Ocultar sábado"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink">Ocultar domingo</span>
                        <Switch
                          checked={prefs.hideSunday}
                          onCheckedChange={(v) => updatePref('hideSunday', v)}
                          label="Ocultar domingo"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink">
                          Suavizar consultas passadas
                        </span>
                        <Switch
                          checked={prefs.dimPast}
                          onCheckedChange={(v) => updatePref('dimPast', v)}
                          label="Suavizar consultas passadas"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink">Mostrar canceladas</span>
                        <Switch
                          checked={prefs.showCanceled}
                          onCheckedChange={(v) => updatePref('showCanceled', v)}
                          label="Mostrar canceladas"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {statusError && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#F0CACA] bg-[#FDF0F0] px-4 py-3 text-xs text-[#8A3232]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C04848]" />
          <span>{statusError}</span>
        </div>
      )}

      {/* Conteúdo */}
      {isLoading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-ink-muted">
            Carregando agenda...
          </CardContent>
        </Card>
      ) : error ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[#A23B3B]">
            Erro ao carregar agendamentos. Verifique se o SQL da Etapa 3 foi executado no Supabase.
          </CardContent>
        </Card>
      ) : viewMode === 'day' ? (
        filteredAppointments.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ivory text-sage-600">
                <CalendarDays className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-ink">
                Nenhuma consulta para este dia.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleOpenCreateAt(dateKey, '09:00')}
              >
                <Plus className="h-4 w-4" />
                Agendar neste dia
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {filteredAppointments.map((appt) => {
              const statusMeta = APPOINTMENT_STATUS_META[appt.status]
              const editable = canEditAppointment(appt)
              const isPast =
                prefs.dimPast && new Date(appt.ends_at).getTime() < nowMs
              const startStr = toLocalTimeHHMM(appt.starts_at)
              const endStr = toLocalTimeHHMM(appt.ends_at)
              const waUrl = appt.patient?.phone
                ? buildWhatsAppUrl(
                    appt.patient.phone,
                    buildAppointmentConfirmationMessage({
                      patientName: appt.patient.full_name,
                      clinicName: clinic?.name ?? 'Consultório',
                      dentistName: appt.dentist?.full_name ?? 'Dentista',
                      startsAt: appt.starts_at,
                    }),
                  )
                : null

              return (
                <Card
                  key={appt.id}
                  className={cn(
                    'border-l-4 transition-all hover:border-moss',
                    statusMeta.borderClass,
                    isPast && 'opacity-60',
                  )}
                >
                  <CardContent className="pt-4 pb-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-sand-soft bg-ivory px-3 py-0.5 text-xs font-medium tabular-nums text-ink">
                            <Clock className="h-3 w-3 text-sage-600" />
                            {startStr} – {endStr}
                          </span>
                          <Badge variant={statusMeta.badgeVariant}>
                            {statusMeta.label}
                          </Badge>
                          {appt._pendingSync && (
                            <Badge variant="amber">
                              Aguardando sincronização
                            </Badge>
                          )}
                          {appt.procedure_type && (
                            <span className="text-xs font-medium text-sage-700">
                              • {appt.procedure_type}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <Link
                            to={`/pacientes/${appt.patient_id}`}
                            className="text-base font-semibold text-ink hover:text-sage-700 hover:underline"
                          >
                            {appt.patient?.full_name ?? 'Paciente'}
                          </Link>
                          <span className="text-xs text-ink-muted">
                            com {appt.dentist?.full_name ?? 'Dentista'}
                          </span>
                        </div>

                        {appt.notes && (
                          <p className="text-xs text-ink-muted">{appt.notes}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {waUrl && appt.status !== 'canceled' && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-moss bg-mist/80 px-3 text-xs font-medium text-[#1E7569] hover:bg-mist"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Confirmar WhatsApp
                          </a>
                        )}

                        {editable && (
                          <>
                            <select
                              aria-label="Alterar status da consulta"
                              value={appt.status}
                              disabled={statusMutation.isPending}
                              onChange={(e) =>
                                statusMutation.mutate({
                                  id: appt.id,
                                  status: e.target.value as AppointmentStatus,
                                  patientName: appt.patient?.full_name,
                                })
                              }
                              className="h-8 rounded-full border border-sand bg-ivory-surface px-3 text-xs font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500/40"
                            >
                              {APPOINTMENT_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>

                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenEdit(appt)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Editar
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )
      ) : (
        <>
          {/* Visão Semanal em Grade Horária Clicável (Desktop / Tablet md+) */}
          <Card className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <div className="min-w-[780px]">
                {/* Cabeçalho da grade */}
                <div
                  className="grid border-b border-sand-soft bg-ivory-soft"
                  style={{
                    gridTemplateColumns: `68px repeat(${visibleWeekKeys.length}, minmax(0, 1fr))`,
                  }}
                >
                  <div className="flex items-center justify-center border-r border-sand-soft py-3">
                    <button
                      type="button"
                      disabled={isWriteLocked}
                      onClick={() => handleOpenCreateAt(dateKey, '09:00')}
                      title="Novo agendamento rápido"
                      aria-label="Novo agendamento rápido"
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-sage-600 text-white shadow-sm transition-transform hover:scale-105 hover:bg-sage-700 disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
                    >
                      <Plus className="h-5 w-5" />
                    </button>
                  </div>

                  {visibleWeekKeys.map((dayKey) => {
                    const isToday = dayKey === todayKey
                    const dayDate = parseLocalDateKey(dayKey)
                    const weekday = new Intl.DateTimeFormat('pt-BR', {
                      weekday: 'short',
                    }).format(dayDate)
                    const dayNum = String(dayDate.getDate()).padStart(2, '0')
                    const monthNum = String(dayDate.getMonth() + 1).padStart(
                      2,
                      '0',
                    )
                    const count = (appointmentsByDay[dayKey] ?? []).length

                    return (
                      <button
                        key={dayKey}
                        type="button"
                        onClick={() => {
                          setDateKey(dayKey)
                          setViewMode('day')
                        }}
                        className={cn(
                          'flex flex-col items-start justify-center border-r border-sand-soft/70 last:border-r-0 px-3 py-2.5 text-left transition-colors hover:bg-ivory cursor-pointer',
                          isToday && 'bg-mist/55',
                        )}
                      >
                        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                          {weekday}
                        </span>
                        <div className="mt-0.5 flex w-full items-baseline justify-between">
                          <span
                            className={cn(
                              'text-lg font-semibold tabular-nums',
                              isToday ? 'text-sage-700' : 'text-ink',
                            )}
                          >
                            {dayNum}
                            <span className="text-xs font-normal text-ink-muted">
                              /{monthNum}
                            </span>
                          </span>
                          {count > 0 && (
                            <span className="rounded-full bg-mist px-2 py-0.5 text-[10px] font-semibold text-[#1E7569]">
                              {count}
                            </span>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>

                {/* Corpo da grade horária */}
                <div
                  className="grid"
                  style={{
                    gridTemplateColumns: `68px repeat(${visibleWeekKeys.length}, minmax(0, 1fr))`,
                  }}
                >
                  {/* Coluna de horários */}
                  <div className="border-r border-sand-soft bg-ivory-soft/60">
                    {TIME_SLOTS.map((slot) => (
                      <div
                        key={slot.label}
                        style={{ height: `${slotHeightPx}px` }}
                        className="flex items-start justify-end border-b border-sand-soft/50 pr-2 pt-1 text-[11px] tabular-nums text-ink-muted"
                      >
                        {slot.minute === 0 ? slot.label : ''}
                      </div>
                    ))}
                  </div>

                  {/* Colunas dos dias */}
                  {visibleWeekKeys.map((dayKey) => {
                    const isToday = dayKey === todayKey
                    const dayItems = appointmentsByDay[dayKey] ?? []

                    return (
                      <div
                        key={dayKey}
                        style={{ height: `${totalGridHeightPx}px` }}
                        className={cn(
                          'relative border-r border-sand-soft/70 last:border-r-0',
                          isToday && 'bg-mist/20',
                        )}
                      >
                        {/* Células clicáveis de 30 min */}
                        {TIME_SLOTS.map((slot) => {
                          const isLunchBand = slot.hour === 12
                          return (
                            <button
                              key={slot.label}
                              type="button"
                              onClick={() =>
                                handleOpenCreateAt(dayKey, slot.label)
                              }
                              title={`Agendar em ${formatShortDayBR(dayKey)} às ${slot.label}`}
                              style={{
                                height: `${slotHeightPx}px`,
                                backgroundImage: isLunchBand
                                  ? 'repeating-linear-gradient(-45deg, transparent, transparent 6px, rgba(201,189,175,0.22) 6px, rgba(201,189,175,0.22) 12px)'
                                  : undefined,
                              }}
                              className="block w-full border-b border-sand-soft/45 text-left transition-colors hover:bg-mist/40 cursor-pointer"
                            />
                          )
                        })}

                        {/* Blocos das consultas */}
                        {dayItems.map((appt) => {
                          const start = new Date(appt.starts_at)
                          const end = new Date(appt.ends_at)
                          const startMin =
                            start.getHours() * 60 + start.getMinutes()
                          const endMin = end.getHours() * 60 + end.getMinutes()
                          const gridOriginMin = GRID_START_HOUR * 60
                          const gridLimitMin = GRID_END_HOUR * 60

                          const clampedStart = Math.max(
                            gridOriginMin,
                            Math.min(gridLimitMin - 15, startMin),
                          )
                          const clampedEnd = Math.max(
                            clampedStart + 20,
                            Math.min(gridLimitMin, endMin),
                          )

                          const topPx =
                            (clampedStart - gridOriginMin) * pxPerMinute
                          const heightPx = Math.max(
                            prefs.compact ? 24 : 30,
                            (clampedEnd - clampedStart) * pxPerMinute - 2,
                          )

                          const statusMeta = APPOINTMENT_STATUS_META[appt.status]
                          const isPast =
                            prefs.dimPast && end.getTime() < nowMs

                          return (
                            <button
                              key={appt.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setPopoverAppointment(appt)
                              }}
                              style={{
                                top: `${topPx + 1}px`,
                                height: `${heightPx}px`,
                              }}
                              className={cn(
                                'absolute inset-x-1 z-10 overflow-hidden rounded-xl border border-sand-soft border-l-4 bg-ivory-surface px-2 py-1 text-left shadow-xs transition-all hover:z-20 hover:border-moss hover:shadow-md cursor-pointer',
                                statusMeta.borderClass,
                                isPast && 'opacity-55',
                              )}
                            >
                              <p className="truncate text-[11px] font-semibold tabular-nums text-ink">
                                {toLocalTimeHHMM(appt.starts_at)}{' '}
                                <span className="font-medium">
                                  {appt.patient?.full_name ?? 'Paciente'}
                                </span>
                              </p>
                              {heightPx >= 36 && (
                                <p className="truncate text-[10px] text-ink-muted">
                                  {appt.procedure_type || statusMeta.label}
                                </p>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </Card>

          {/* Visão Semanal Mobile (<md): empilhada por dia para leitura confortável */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {visibleWeekKeys.map((dayKey) => {
              const dayItems = appointmentsByDay[dayKey] ?? []
              const isToday = dayKey === todayKey

              return (
                <Card
                  key={dayKey}
                  className={cn(isToday && 'border-moss bg-mist/25')}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setDateKey(dayKey)
                      setViewMode('day')
                    }}
                    className="flex w-full items-center justify-between border-b border-sand-soft px-4 py-3 text-left text-xs font-semibold capitalize cursor-pointer"
                  >
                    <span className={isToday ? 'text-sage-700' : 'text-ink'}>
                      {formatShortDayBR(dayKey)}
                    </span>
                    <Badge variant="default">{dayItems.length}</Badge>
                  </button>

                  <div className="space-y-2 p-3">
                    {dayItems.length === 0 ? (
                      <p className="py-2 text-center text-xs text-ink-muted">
                        Sem horários marcados
                      </p>
                    ) : (
                      dayItems.map((appt) => {
                        const statusMeta = APPOINTMENT_STATUS_META[appt.status]
                        const isPast =
                          prefs.dimPast &&
                          new Date(appt.ends_at).getTime() < nowMs
                        return (
                          <button
                            key={appt.id}
                            type="button"
                            onClick={() => setPopoverAppointment(appt)}
                            className={cn(
                              'w-full rounded-xl border border-sand-soft border-l-4 bg-ivory-surface p-2.5 text-left cursor-pointer',
                              statusMeta.borderClass,
                              isPast && 'opacity-55',
                            )}
                          >
                            <p className="text-xs font-semibold text-ink">
                              {toLocalTimeHHMM(appt.starts_at)} •{' '}
                              {appt.patient?.full_name ?? 'Paciente'}
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              {appt.procedure_type || statusMeta.label}
                            </p>
                          </button>
                        )
                      })
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
        </>
      )}

      {clinic && profile && (
        <AppointmentFormModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          clinicId={clinic.id}
          currentUserId={profile.id}
          currentUserRole={profile.role}
          defaultDateKey={modalDefaultDate}
          defaultStartTime={modalDefaultStartTime}
          defaultDentistId={dentistFilter}
          editingAppointment={editingAppointment}
          patients={patients}
          dentists={dentists}
          onSaved={async () => {
            await queryClient.invalidateQueries({
              queryKey: ['appointments', clinic.id],
            })
          }}
        />
      )}

      <AppointmentPopoverModal
        appointment={popoverAppointment}
        clinicName={clinic?.name ?? 'Consultório'}
        canEdit={
          popoverAppointment ? canEditAppointment(popoverAppointment) : false
        }
        isStatusPending={statusMutation.isPending}
        onClose={() => setPopoverAppointment(null)}
        onChangeStatus={(id, status, patientName) =>
          statusMutation.mutate({ id, status, patientName })
        }
        onEditDetails={(appt) => handleOpenEdit(appt)}
      />
    </div>
  )
}
