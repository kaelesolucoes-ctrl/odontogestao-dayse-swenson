import { Link } from 'react-router-dom'
import {
  Calendar,
  Clock,
  MessageCircle,
  Pencil,
  User,
  X,
} from 'lucide-react'
import {
  APPOINTMENT_STATUS_META,
  APPOINTMENT_STATUS_OPTIONS,
  formatFullDateBR,
  toLocalDateKey,
  toLocalTimeHHMM,
} from '@/lib/appointments'
import { formatPhone } from '@/lib/format'
import type { CachedAppointment } from '@/lib/offlineDb'
import {
  buildAppointmentConfirmationMessage,
  buildWhatsAppUrl,
} from '@/lib/whatsapp'
import type { AppointmentStatus, AppointmentWithRelations } from '@/types/database'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'

interface AppointmentPopoverModalProps {
  appointment: CachedAppointment | null
  clinicName: string
  canEdit: boolean
  isStatusPending: boolean
  onClose: () => void
  onChangeStatus: (
    id: string,
    status: AppointmentStatus,
    patientName?: string,
  ) => void
  onEditDetails: (appt: AppointmentWithRelations) => void
}

export function AppointmentPopoverModal({
  appointment,
  clinicName,
  canEdit,
  isStatusPending,
  onClose,
  onChangeStatus,
  onEditDetails,
}: AppointmentPopoverModalProps) {
  if (!appointment) return null

  const statusMeta = APPOINTMENT_STATUS_META[appointment.status]
  const startDate = new Date(appointment.starts_at)
  const dateKey = toLocalDateKey(startDate)
  const startStr = toLocalTimeHHMM(appointment.starts_at)
  const endStr = toLocalTimeHHMM(appointment.ends_at)

  const waUrl = appointment.patient?.phone
    ? buildWhatsAppUrl(
        appointment.patient.phone,
        buildAppointmentConfirmationMessage({
          patientName: appointment.patient.full_name,
          clinicName,
          dentistName: appointment.dentist?.full_name ?? 'Dentista',
          startsAt: appointment.starts_at,
        }),
      )
    : null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="appt-popover-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[24px] border border-sand-soft bg-ivory-surface p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
              {appointment._pendingSync && (
                <Badge variant="amber">Aguardando sincronização</Badge>
              )}
              {appointment.procedure_type && (
                <Badge variant="default">{appointment.procedure_type}</Badge>
              )}
            </div>

            <h2
              id="appt-popover-title"
              className="pt-1 text-lg font-semibold text-ink"
            >
              <Link
                to={`/pacientes/${appointment.patient_id}`}
                onClick={onClose}
                className="hover:text-sage-700 hover:underline"
              >
                {appointment.patient?.full_name ?? 'Paciente'}
              </Link>
            </h2>

            {appointment.patient?.phone && (
              <p className="text-xs text-ink-muted">
                {formatPhone(appointment.patient.phone)}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes"
            className="rounded-full p-1.5 text-ink-muted hover:bg-ivory hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 rounded-2xl border border-sand-soft bg-ivory/70 p-4 text-xs text-ink-muted">
          <p className="flex items-center gap-2 capitalize text-ink font-medium">
            <Calendar className="h-3.5 w-3.5 text-sage-600" />
            {formatFullDateBR(dateKey)}
          </p>
          <p className="flex items-center gap-2 text-ink font-medium">
            <Clock className="h-3.5 w-3.5 text-sage-600" />
            {startStr} – {endStr}
          </p>
          <p className="flex items-center gap-2">
            <User className="h-3.5 w-3.5 text-sage-600" />
            Profissional:{' '}
            <strong className="font-medium text-ink">
              {appointment.dentist?.full_name ?? 'Dentista'}
            </strong>
          </p>
          {appointment.notes && (
            <p className="border-t border-sand-soft pt-2 leading-relaxed text-ink">
              {appointment.notes}
            </p>
          )}
        </div>

        {canEdit && (
          <div className="space-y-1.5">
            <label
              htmlFor="popover-status"
              className="block text-xs font-medium text-ink-muted"
            >
              Alterar status rapidamente
            </label>
            <select
              id="popover-status"
              value={appointment.status}
              disabled={isStatusPending}
              onChange={(e) => {
                onChangeStatus(
                  appointment.id,
                  e.target.value as AppointmentStatus,
                  appointment.patient?.full_name,
                )
              }}
              className="flex h-10 w-full rounded-xl border border-sand/80 bg-ivory-surface px-3.5 text-sm font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500/40"
            >
              {APPOINTMENT_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {waUrl && appointment.status !== 'canceled' ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-moss bg-mist/80 px-4 text-xs font-semibold text-[#1E7569] transition-colors hover:bg-mist"
            >
              <MessageCircle className="h-4 w-4" />
              Confirmar WhatsApp
            </a>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <Link to={`/pacientes/${appointment.patient_id}`} onClick={onClose}>
              <Button size="sm" variant="outline">
                Ver ficha
              </Button>
            </Link>
            {canEdit && (
              <Button
                size="sm"
                onClick={() => {
                  onClose()
                  onEditDetails(appointment)
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Editar
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
