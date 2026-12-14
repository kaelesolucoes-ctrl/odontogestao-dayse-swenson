import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle, CalendarPlus, X } from 'lucide-react'
import { useOfflineSync } from '@/contexts/OfflineSyncContext'
import {
  APPOINTMENT_STATUS_OPTIONS,
  combineLocalDateAndTime,
  DURATION_PRESETS,
  PROCEDURE_SUGGESTIONS,
  toLocalDateKey,
  toLocalTimeHHMM,
} from '@/lib/appointments'
import { formatPhone } from '@/lib/format'
import { upsertCachedAppointment } from '@/lib/offlineDb'
import { supabase } from '@/lib/supabase'
import type {
  AppointmentStatus,
  AppointmentWithRelations,
  Patient,
  Profile,
  UserRole,
} from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Textarea } from '@/components/ui/Textarea'

const appointmentSchema = z.object({
  patient_id: z.string().min(1, 'Selecione o paciente.'),
  dentist_id: z.string().min(1, 'Selecione o dentista.'),
  dateKey: z.string().min(1, 'Informe a data.'),
  startTime: z.string().min(1, 'Informe o horário de início.'),
  durationMinutes: z
    .number({ invalid_type_error: 'Informe a duração em minutos.' })
    .int()
    .min(10, 'Duração mínima de 10 minutos.')
    .max(480, 'Duração máxima de 8 horas.'),
  procedure_type: z.string(),
  status: z.enum([
    'scheduled',
    'confirmed',
    'in_progress',
    'completed',
    'no_show',
    'canceled',
  ]),
  notes: z.string(),
})

type AppointmentFormValues = z.infer<typeof appointmentSchema>

interface AppointmentFormModalProps {
  isOpen: boolean
  onClose: () => void
  clinicId: string
  currentUserId: string
  currentUserRole: UserRole
  defaultDateKey: string
  defaultStartTime?: string
  defaultDentistId?: string
  editingAppointment?: AppointmentWithRelations | null
  patients: Pick<Patient, 'id' | 'full_name' | 'phone'>[]
  dentists: Pick<Profile, 'id' | 'full_name' | 'cro' | 'role'>[]
  onSaved: () => Promise<void>
}

export function AppointmentFormModal({
  isOpen,
  onClose,
  clinicId,
  currentUserId,
  currentUserRole,
  defaultDateKey,
  defaultStartTime = '09:00',
  defaultDentistId,
  editingAppointment,
  patients,
  dentists,
  onSaved,
}: AppointmentFormModalProps) {
  const { enqueueAction } = useOfflineSync()
  const [patientFilter, setPatientFilter] = useState('')
  const [submitError, setSubmitError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<AppointmentFormValues>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: {
      patient_id: '',
      dentist_id: '',
      dateKey: defaultDateKey,
      startTime: '09:00',
      durationMinutes: 30,
      procedure_type: '',
      status: 'scheduled',
      notes: '',
    },
  })

  useEffect(() => {
    if (!isOpen) return
    setSubmitError(null)
    setPatientFilter('')

    if (editingAppointment) {
      const start = new Date(editingAppointment.starts_at)
      const end = new Date(editingAppointment.ends_at)
      const diffMins = Math.max(
        15,
        Math.round((end.getTime() - start.getTime()) / 60_000),
      )

      reset({
        patient_id: editingAppointment.patient_id,
        dentist_id: editingAppointment.dentist_id,
        dateKey: toLocalDateKey(start),
        startTime: toLocalTimeHHMM(editingAppointment.starts_at),
        durationMinutes: diffMins,
        procedure_type: editingAppointment.procedure_type ?? '',
        status: editingAppointment.status,
        notes: editingAppointment.notes ?? '',
      })
      return
    }

    const fallbackDentist =
      currentUserRole === 'dentist'
        ? currentUserId
        : defaultDentistId && defaultDentistId !== 'all'
          ? defaultDentistId
          : dentists[0]?.id ?? currentUserId

    reset({
      patient_id: patients[0]?.id ?? '',
      dentist_id: fallbackDentist,
      dateKey: defaultDateKey,
      startTime: defaultStartTime || '09:00',
      durationMinutes: 30,
      procedure_type: '',
      status: 'scheduled',
      notes: '',
    })
  }, [
    isOpen,
    editingAppointment,
    defaultDateKey,
    defaultStartTime,
    defaultDentistId,
    currentUserId,
    currentUserRole,
    dentists,
    patients,
    reset,
  ])

  const filteredPatients = useMemo(() => {
    const term = patientFilter.trim().toLowerCase()
    if (!term) return patients
    return patients.filter(
      (p) =>
        p.full_name.toLowerCase().includes(term) || p.phone.includes(term),
    )
  }, [patients, patientFilter])

  const selectedDateKey = watch('dateKey')
  const selectedStartTime = watch('startTime')
  const selectedDuration = watch('durationMinutes')

  const endTimePreview = useMemo(() => {
    if (!selectedDateKey || !selectedStartTime || !selectedDuration) return ''
    const start = combineLocalDateAndTime(selectedDateKey, selectedStartTime)
    if (Number.isNaN(start.getTime())) return ''
    const end = new Date(start.getTime() + Number(selectedDuration) * 60_000)
    return toLocalTimeHHMM(end.toISOString())
  }, [selectedDateKey, selectedStartTime, selectedDuration])

  if (!isOpen) return null

  const onSubmit = async (values: AppointmentFormValues) => {
    if (!supabase) {
      setSubmitError('Supabase não configurado.')
      return
    }
    setSubmitError(null)

    const startDate = combineLocalDateAndTime(values.dateKey, values.startTime)
    if (Number.isNaN(startDate.getTime())) {
      setSubmitError('Data ou horário inválido.')
      return
    }
    const endDate = new Date(
      startDate.getTime() + values.durationMinutes * 60_000,
    )

    const payload = {
      clinic_id: clinicId,
      patient_id: values.patient_id,
      dentist_id:
        currentUserRole === 'dentist' ? currentUserId : values.dentist_id,
      starts_at: startDate.toISOString(),
      ends_at: endDate.toISOString(),
      status: values.status as AppointmentStatus,
      procedure_type: values.procedure_type.trim() || null,
      notes: values.notes.trim() || null,
    }

    if (!navigator.onLine) {
      if (editingAppointment) {
        setSubmitError(
          'Edição completa exige conexão com a internet. No modo offline você pode criar novos agendamentos ou mudar o status direto na lista.',
        )
        return
      }

      const localId = crypto.randomUUID()
      const now = new Date().toISOString()
      const matchedPatient = patients.find((p) => p.id === payload.patient_id)
      const matchedDentist = dentists.find((d) => d.id === payload.dentist_id)

      await upsertCachedAppointment({
        id: localId,
        ...payload,
        created_by: currentUserId,
        created_at: now,
        updated_at: now,
        patient: matchedPatient
          ? {
              id: matchedPatient.id,
              full_name: matchedPatient.full_name,
              phone: matchedPatient.phone,
            }
          : null,
        dentist: matchedDentist
          ? {
              id: matchedDentist.id,
              full_name: matchedDentist.full_name,
              cro: matchedDentist.cro,
            }
          : null,
        _pendingSync: true,
      })

      await enqueueAction({
        type: 'create_appointment',
        label: `Agendamento: ${matchedPatient?.full_name ?? 'Paciente'} (${values.startTime})`,
        payload: {
          id: localId,
          ...payload,
          created_by: currentUserId,
        },
      })

      await onSaved()
      onClose()
      return
    }

    const { error } = editingAppointment
      ? await supabase
          .from('appointments')
          .update(payload)
          .eq('id', editingAppointment.id)
      : await supabase.from('appointments').insert({
          ...payload,
          created_by: currentUserId,
        })

    if (error) {
      if (
        error.code === '23P01' ||
        error.message.toLowerCase().includes('conflito de horário')
      ) {
        setSubmitError(
          'Conflito de horário: este dentista já possui outra consulta marcada nesse intervalo.',
        )
        return
      }
      setSubmitError(error.message)
      return
    }

    await onSaved()
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="appointment-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-[24px] border border-sand-soft bg-ivory-surface p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-mist text-sage-700">
              <CalendarPlus className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="appointment-modal-title"
                className="text-base font-semibold text-ink"
              >
                {editingAppointment ? 'Editar consulta' : 'Nova consulta'}
              </h2>
              <p className="text-xs text-ink-muted">
                O sistema bloqueia automaticamente choques de horário no mesmo dentista.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="rounded-full p-1.5 text-ink-muted hover:bg-ivory hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {patients.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 space-y-3">
            <p className="font-medium">
              Nenhum paciente ativo cadastrado ainda.
            </p>
            <p className="text-xs text-amber-900">
              Cadastre o paciente primeiro para poder agendar uma consulta.
            </p>
            <Link to="/pacientes" onClick={onClose}>
              <Button size="sm">Ir para Pacientes</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {/* Seleção de paciente com filtro rápido */}
            <div className="space-y-1.5">
              <Label htmlFor="appt-patient-filter">Paciente *</Label>
              <Input
                id="appt-patient-filter"
                placeholder="Filtrar paciente pelo nome ou telefone..."
                value={patientFilter}
                onChange={(e) => setPatientFilter(e.target.value)}
              />
              <select
                aria-label="Selecionar paciente"
                {...register('patient_id')}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                <option value="">Selecione um paciente...</option>
                {filteredPatients.map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.full_name} ({formatPhone(patient.phone)})
                  </option>
                ))}
              </select>
              {errors.patient_id && (
                <p className="text-xs text-rose-600">
                  {errors.patient_id.message}
                </p>
              )}
            </div>

            {/* Dentista + Status */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="appt-dentist">Dentista *</Label>
                <select
                  id="appt-dentist"
                  disabled={currentUserRole === 'dentist'}
                  {...register('dentist_id')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:bg-slate-50 disabled:text-slate-500"
                >
                  {dentists.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name}
                      {d.cro ? ` (${d.cro})` : ''}
                    </option>
                  ))}
                </select>
                {errors.dentist_id && (
                  <p className="text-xs text-rose-600">
                    {errors.dentist_id.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="appt-status">Status</Label>
                <select
                  id="appt-status"
                  {...register('status')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  {APPOINTMENT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Data, Horário e Duração */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="appt-date">Data *</Label>
                <Input id="appt-date" type="date" {...register('dateKey')} />
                {errors.dateKey && (
                  <p className="text-xs text-rose-600">
                    {errors.dateKey.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="appt-start">Início *</Label>
                <Input
                  id="appt-start"
                  type="time"
                  {...register('startTime')}
                />
                {errors.startTime && (
                  <p className="text-xs text-rose-600">
                    {errors.startTime.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="appt-duration">
                  Duração (min){endTimePreview ? ` • até ${endTimePreview}` : ''}
                </Label>
                <Input
                  id="appt-duration"
                  type="number"
                  min={10}
                  max={480}
                  step={5}
                  {...register('durationMinutes', { valueAsNumber: true })}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {DURATION_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setValue('durationMinutes', mins)}
                  className={
                    Number(selectedDuration) === mins
                      ? 'rounded-lg border border-teal-600 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 cursor-pointer'
                      : 'rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer'
                  }
                >
                  {mins} min
                </button>
              ))}
            </div>

            {/* Procedimento com sugestões */}
            <div className="space-y-1.5">
              <Label htmlFor="appt-procedure">Procedimento previsto</Label>
              <Input
                id="appt-procedure"
                placeholder="Ex.: Avaliação, Restauração, Profilaxia..."
                {...register('procedure_type')}
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {PROCEDURE_SUGGESTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setValue('procedure_type', item)}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200 cursor-pointer"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {/* Observações */}
            <div className="space-y-1.5">
              <Label htmlFor="appt-notes">Observações da agenda</Label>
              <Textarea
                id="appt-notes"
                rows={2}
                placeholder="Ex.: Paciente pediu para confirmar na véspera."
                {...register('notes')}
              />
            </div>

            {submitError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting
                  ? 'Salvando...'
                  : editingAppointment
                    ? 'Salvar alterações'
                    : 'Agendar consulta'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
