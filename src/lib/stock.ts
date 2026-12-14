import { parseLocalDateKey, toLocalDateKey } from '@/lib/appointments'
import type { Product, ProductBatch } from '@/types/database'

export const PRODUCT_CATEGORIES = [
  'Descartáveis e EPI',
  'Anestésicos e Medicamentos',
  'Resinas e Adesivos',
  'Endodontia',
  'Moldagem e Prótese',
  'Esterilização e Limpeza',
  'Outros',
] as const

export const PRODUCT_UNITS = [
  { value: 'un', label: 'Unidade (un)' },
  { value: 'cx', label: 'Caixa (cx)' },
  { value: 'pct', label: 'Pacote (pct)' },
  { value: 'fr', label: 'Frasco (fr)' },
  { value: 'tb', label: 'Tubo / Bisnaga (tb)' },
  { value: 'kit', label: 'Kit' },
] as const

export const EXIT_REASON_SUGGESTIONS = [
  'Uso em atendimento',
  'Reposição da sala clínica',
  'Descarte por validade',
  'Ajuste de inventário',
] as const

export const EXPIRING_SOON_DAYS = 30

export type ExpirationStatus = 'none' | 'expired' | 'expiring_soon' | 'ok'

export interface ExpirationInfo {
  status: ExpirationStatus
  daysUntilExpiry: number | null
}

export function getExpirationStatus(
  expirationDate: string | null | undefined,
): ExpirationInfo {
  if (!expirationDate) {
    return { status: 'none', daysUntilExpiry: null }
  }

  const today = parseLocalDateKey(toLocalDateKey(new Date()))
  const expiry = parseLocalDateKey(expirationDate.slice(0, 10))
  const diffDays = Math.round(
    (expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
  )

  if (diffDays < 0) {
    return { status: 'expired', daysUntilExpiry: diffDays }
  }
  if (diffDays <= EXPIRING_SOON_DAYS) {
    return { status: 'expiring_soon', daysUntilExpiry: diffDays }
  }
  return { status: 'ok', daysUntilExpiry: diffDays }
}

/**
 * Ordena lotes pela regra FEFO (First Expired, First Out — vence primeiro sai primeiro).
 * Lotes sem validade informada ficam por último.
 */
export function sortBatchesFEFO(batches: ProductBatch[]): ProductBatch[] {
  return [...batches].sort((a, b) => {
    if (a.expiration_date && b.expiration_date) {
      return a.expiration_date.localeCompare(b.expiration_date)
    }
    if (a.expiration_date && !b.expiration_date) return -1
    if (!a.expiration_date && b.expiration_date) return 1
    return a.batch_number.localeCompare(b.batch_number)
  })
}

export function computeProductTotalStock(batches: ProductBatch[]): number {
  return batches.reduce((acc, batch) => acc + Number(batch.quantity_current), 0)
}

export function isLowStock(product: Product, totalStock: number): boolean {
  return totalStock <= Number(product.min_stock) && (Number(product.min_stock) > 0 || totalStock === 0)
}

export function formatQuantity(qty: number, unit: string): string {
  const formatted = new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 2,
  }).format(qty)
  return `${formatted} ${unit}`
}
