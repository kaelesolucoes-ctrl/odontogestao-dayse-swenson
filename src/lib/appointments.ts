import type { AppointmentStatus } from '@/types/database'

export interface AppointmentStatusMeta {
  value: AppointmentStatus
  label: string
  badgeVariant: 'default' | 'teal' | 'amber' | 'rose' | 'slate'
  borderClass: string
}

export const APPOINTMENT_STATUS_OPTIONS: AppointmentStatusMeta[] = [
  {
    value: 'scheduled',
    label: 'Agendado',
    badgeVariant: 'default',
    borderClass: 'border-l-slate-400',
  },
  {
    value: 'confirmed',
    label: 'Confirmado',
    badgeVariant: 'teal',
    borderClass: 'border-l-teal-600',
  },
  {
    value: 'in_progress',
    label: 'Em atendimento',
    badgeVariant: 'amber',
    borderClass: 'border-l-amber-500',
  },
  {
    value: 'completed',
    label: 'Atendido',
    badgeVariant: 'teal',
    borderClass: 'border-l-emerald-600',
  },
  {
    value: 'no_show',
    label: 'Faltou',
    badgeVariant: 'rose',
    borderClass: 'border-l-rose-500',
  },
  {
    value: 'canceled',
    label: 'Cancelado',
    badgeVariant: 'slate',
    borderClass: 'border-l-slate-300',
  },
]

export const APPOINTMENT_STATUS_META: Record<
  AppointmentStatus,
  AppointmentStatusMeta
> = APPOINTMENT_STATUS_OPTIONS.reduce(
  (acc, item) => {
    acc[item.value] = item
    return acc
  },
  {} as Record<AppointmentStatus, AppointmentStatusMeta>,
)

export const DURATION_PRESETS = [30, 45, 60, 90] as const

export const PROCEDURE_SUGGESTIONS = [
  'Avaliação',
  'Profilaxia / Limpeza',
  'Restauração',
  'Retorno',
  'Endodontia',
  'Extração',
  'Urgência',
] as const

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number)
  return new Date(y, m - 1, d, 0, 0, 0, 0)
}

export function addDays(dateKey: string, delta: number): string {
  const date = parseLocalDateKey(dateKey)
  date.setDate(date.getDate() + delta)
  return toLocalDateKey(date)
}

export function getWeekDateKeys(dateKey: string): string[] {
  const date = parseLocalDateKey(dateKey)
  const dayOfWeek = date.getDay() // 0 (Dom) .. 6 (Sáb)
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  date.setDate(date.getDate() + diffToMonday)

  const mondayKey = toLocalDateKey(date)
  return Array.from({ length: 7 }, (_, i) => addDays(mondayKey, i))
}

export function getDayRangeISO(dateKey: string): {
  startISO: string
  endISO: string
} {
  const start = parseLocalDateKey(dateKey)
  const end = parseLocalDateKey(addDays(dateKey, 1))
  return {
    startISO: start.toISOString(),
    endISO: end.toISOString(),
  }
}

export function getWeekRangeISO(dateKey: string): {
  startISO: string
  endISO: string
} {
  const weekKeys = getWeekDateKeys(dateKey)
  const start = parseLocalDateKey(weekKeys[0])
  const end = parseLocalDateKey(addDays(weekKeys[6], 1))
  return {
    startISO: start.toISOString(),
    endISO: end.toISOString(),
  }
}

export function combineLocalDateAndTime(
  dateKey: string,
  timeHHMM: string,
): Date {
  const [y, m, d] = dateKey.split('-').map(Number)
  const [hh, mm] = timeHHMM.split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm, 0, 0)
}

export function toLocalTimeHHMM(isoString: string): string {
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '00:00'
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function formatFullDateBR(dateKey: string): string {
  const date = parseLocalDateKey(dateKey)
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

export function formatShortDayBR(dateKey: string): string {
  const date = parseLocalDateKey(dateKey)
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  }).format(date)
}
