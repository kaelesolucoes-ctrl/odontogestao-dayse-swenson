import { toLocalDateKey } from '@/lib/appointments'
import type { FinancialTransaction, PaymentMethod } from '@/types/database'

export const PAYMENT_METHOD_OPTIONS: { value: PaymentMethod; label: string }[] =
  [
    { value: 'pix', label: 'Pix' },
    { value: 'cash', label: 'Dinheiro' },
    { value: 'credit_card', label: 'Cartão de Crédito' },
    { value: 'debit_card', label: 'Cartão de Débito' },
    { value: 'boleto', label: 'Boleto' },
    { value: 'transfer', label: 'Transferência' },
    { value: 'other', label: 'Outro' },
  ]

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> =
  PAYMENT_METHOD_OPTIONS.reduce(
    (acc, item) => {
      acc[item.value] = item.label
      return acc
    },
    {} as Record<PaymentMethod, string>,
  )

export const INCOME_CATEGORIES = [
  'Consulta / Avaliação',
  'Restauração / Dentística',
  'Profilaxia / Periodontia',
  'Endodontia (Canal)',
  'Prótese / Implante',
  'Ortodontia',
  'Cirurgia / Extração',
  'Outros Procedimentos',
] as const

export const EXPENSE_CATEGORIES = [
  'Materiais Odontológicos',
  'Laboratório de Prótese',
  'Aluguel e Condomínio',
  'Energia / Água / Internet',
  'Salários e Encargos',
  'Manutenção / Equipamentos',
  'Impostos e Contabilidade',
  'Outras Despesas',
] as const

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value)
}

export function toYearMonth(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [y, m] = yearMonth.split('-').map(Number)
  const date = new Date(y, m - 1 + deltaMonths, 1)
  return toYearMonth(date)
}

export function formatYearMonthBR(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number)
  const date = new Date(y, m - 1, 1)
  return new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(date)
}

export function getYearMonthBounds(yearMonth: string): {
  firstDayKey: string
  lastDayKey: string
  startISO: string
  endExclusiveISO: string
} {
  const [y, m] = yearMonth.split('-').map(Number)
  const firstDate = new Date(y, m - 1, 1, 0, 0, 0, 0)
  const nextMonthFirstDate = new Date(y, m, 1, 0, 0, 0, 0)
  const lastDate = new Date(y, m, 0, 0, 0, 0, 0)

  return {
    firstDayKey: toLocalDateKey(firstDate),
    lastDayKey: toLocalDateKey(lastDate),
    startISO: firstDate.toISOString(),
    endExclusiveISO: nextMonthFirstDate.toISOString(),
  }
}

export function addMonthsSafe(dateKey: string, monthsToAdd: number): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const targetMonthIndex = m - 1 + monthsToAdd
  const targetYear = y + Math.floor(targetMonthIndex / 12)
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12
  const lastDayOfTargetMonth = new Date(
    targetYear,
    normalizedMonth + 1,
    0,
  ).getDate()
  const safeDay = Math.min(d, lastDayOfTargetMonth)
  return toLocalDateKey(new Date(targetYear, normalizedMonth, safeDay))
}

export function splitInstallments(totalAmount: number, count: number): number[] {
  const safeCount = Math.max(1, Math.floor(count))
  const totalCents = Math.round(totalAmount * 100)
  const baseCents = Math.floor(totalCents / safeCount)
  const remainder = totalCents - baseCents * safeCount

  return Array.from({ length: safeCount }, (_, idx) => {
    const cents = baseCents + (idx === 0 ? remainder : 0)
    return cents / 100
  })
}

export type EffectiveFinancialStatus = 'pending' | 'overdue' | 'paid' | 'canceled'

export function getEffectiveStatus(
  tx: Pick<FinancialTransaction, 'status' | 'due_date'>,
): EffectiveFinancialStatus {
  if (tx.status === 'paid') return 'paid'
  if (tx.status === 'canceled') return 'canceled'
  const todayKey = toLocalDateKey(new Date())
  if (tx.due_date < todayKey) return 'overdue'
  return 'pending'
}

export function computeCommissionAmount(
  amount: number,
  rate: number | null | undefined,
): number {
  const safeRate = Number(rate ?? 0)
  return Math.round(amount * safeRate) / 100
}
