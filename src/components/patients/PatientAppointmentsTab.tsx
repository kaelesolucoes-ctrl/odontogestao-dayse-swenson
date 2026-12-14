import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarDays, Clock } from 'lucide-react'
import {
  APPOINTMENT_STATUS_META,
  formatFullDateBR,
  toLocalDateKey,
  toLocalTimeHHMM,
} from '@/lib/appointments'
import { cn } from '@/lib/cn'
import { supabase } from '@/lib/supabase'
import type { Appointment, Profile } from '@/types/database'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card'

interface PatientAppointmentRow extends Appointment {
  dentist: Pick<Profile, 'id' | 'full_name' | 'cro'> | null
}

interface PatientAppointmentsTabProps {
  patientId: string
}

export function PatientAppointmentsTab({
  patientId,
}: PatientAppointmentsTabProps) {
  const {
    data: appointments = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['patient-appointments', patientId],
    enabled: Boolean(supabase && patientId),
    queryFn: async () => {
      if (!supabase) return []
      const { data, error: queryErr } = await supabase
        .from('appointments')
        .select('*, dentist:dentist_id(id, full_name, cro)')
        .eq('patient_id', patientId)
        .order('starts_at', { ascending: false })

      if (queryErr) throw queryErr
      return (data ?? []) as PatientAppointmentRow[]
    },
  })

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-ink-muted">
          Carregando consultas do paciente...
        </CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-[#A23B3B]">
          Erro ao carregar consultas do paciente.
        </CardContent>
      </Card>
    )
  }

  const now = Date.now()
  const upcoming = appointments
    .filter(
      (a) =>
        new Date(a.ends_at).getTime() >= now &&
        a.status !== 'canceled' &&
        a.status !== 'completed',
    )
    .reverse()
  const upcomingIds = new Set(upcoming.map((a) => a.id))
  const history = appointments.filter((a) => !upcomingIds.has(a.id))

  const renderRow = (appt: PatientAppointmentRow) => {
    const meta = APPOINTMENT_STATUS_META[appt.status]
    const dateKey = toLocalDateKey(new Date(appt.starts_at))
    return (
      <div
        key={appt.id}
        className={cn(
          'flex flex-col gap-2 rounded-2xl border border-sand-soft border-l-4 bg-ivory/45 p-4 sm:flex-row sm:items-center sm:justify-between',
          meta.borderClass,
        )}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sand-soft bg-ivory-surface px-3 py-0.5 text-xs font-medium capitalize text-ink">
              <Clock className="h-3 w-3 text-sage-600" />
              {formatFullDateBR(dateKey)} • {toLocalTimeHHMM(appt.starts_at)} –{' '}
              {toLocalTimeHHMM(appt.ends_at)}
            </span>
            <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
          </div>
          <p className="text-sm font-semibold text-ink">
            {appt.procedure_type || 'Consulta odontológica'}
          </p>
          <p className="text-xs text-ink-muted">
            Profissional: {appt.dentist?.full_name ?? 'Dentista'}
            {appt.notes ? ` • ${appt.notes}` : ''}
          </p>
        </div>
      </div>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Consultas do paciente ({appointments.length})</CardTitle>
            <CardDescription>
              Próximos horários marcados e histórico de atendimentos na clínica.
            </CardDescription>
          </div>
          <Link to="/agenda">
            <Button size="sm" variant="outline">
              Abrir Agenda
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {appointments.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ivory text-sage-600">
              <CalendarDays className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-ink">
              Nenhuma consulta registrada para este paciente.
            </p>
          </div>
        ) : (
          <>
            {upcoming.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  Próximas consultas ({upcoming.length})
                </p>
                <div className="space-y-2.5">{upcoming.map(renderRow)}</div>
              </div>
            )}

            {history.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  Histórico ({history.length})
                </p>
                <div className="space-y-2.5">{history.map(renderRow)}</div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
