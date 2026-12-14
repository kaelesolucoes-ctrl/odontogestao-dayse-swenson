import { toLocalDateKey } from '@/lib/appointments'
import { formatCpf, formatDateBR, formatPhone } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { FinancialTransaction, Patient } from '@/types/database'

const BACKUP_STORAGE_PREFIX = 'odontogestao_last_backup_'

export function getLastBackupDate(clinicId: string): string | null {
  try {
    return localStorage.getItem(`${BACKUP_STORAGE_PREFIX}${clinicId}`)
  } catch {
    return null
  }
}

export function setLastBackupDate(clinicId: string, isoDate: string): void {
  try {
    localStorage.setItem(`${BACKUP_STORAGE_PREFIX}${clinicId}`, isoDate)
  } catch {
    // noop
  }
}

function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value)
  const safe = str.replace(/"/g, '""')
  return `"${safe}"`
}

export interface BackupSummary {
  patients: number
  appointments: number
  clinicalNotes: number
  products: number
  transactions: number
}

export async function exportClinicBackupJson(
  clinicId: string,
  clinicName: string,
): Promise<BackupSummary> {
  if (!supabase) {
    throw new Error('Supabase não configurado.')
  }

  const [
    clinicRes,
    profilesRes,
    patientsRes,
    anamnesesRes,
    notesRes,
    appointmentsRes,
    productsRes,
    batchesRes,
    movementsRes,
    transactionsRes,
  ] = await Promise.all([
    supabase.from('clinics').select('*').eq('id', clinicId),
    supabase.from('profiles').select('*').eq('clinic_id', clinicId),
    supabase.from('patients').select('*').eq('clinic_id', clinicId),
    supabase.from('patient_anamneses').select('*').eq('clinic_id', clinicId),
    supabase.from('clinical_notes').select('*').eq('clinic_id', clinicId),
    supabase.from('appointments').select('*').eq('clinic_id', clinicId),
    supabase.from('products').select('*').eq('clinic_id', clinicId),
    supabase.from('product_batches').select('*').eq('clinic_id', clinicId),
    supabase.from('stock_movements').select('*').eq('clinic_id', clinicId),
    supabase
      .from('financial_transactions')
      .select('*')
      .eq('clinic_id', clinicId),
  ])

  const responses = [
    clinicRes,
    profilesRes,
    patientsRes,
    anamnesesRes,
    notesRes,
    appointmentsRes,
    productsRes,
    batchesRes,
    movementsRes,
    transactionsRes,
  ]

  for (const res of responses) {
    if (res.error) throw res.error
  }

  const exportedAt = new Date().toISOString()
  const payload = {
    version: '1.0',
    exported_at: exportedAt,
    clinic_name: clinicName,
    clinic_id: clinicId,
    tables: {
      clinics: clinicRes.data ?? [],
      profiles: profilesRes.data ?? [],
      patients: patientsRes.data ?? [],
      patient_anamneses: anamnesesRes.data ?? [],
      clinical_notes: notesRes.data ?? [],
      appointments: appointmentsRes.data ?? [],
      products: productsRes.data ?? [],
      product_batches: batchesRes.data ?? [],
      stock_movements: movementsRes.data ?? [],
      financial_transactions: transactionsRes.data ?? [],
    },
  }

  const dateKey = toLocalDateKey(new Date())
  triggerFileDownload(
    JSON.stringify(payload, null, 2),
    `backup-odontogestao-${dateKey}.json`,
    'application/json;charset=utf-8',
  )
  setLastBackupDate(clinicId, exportedAt)

  return {
    patients: payload.tables.patients.length,
    appointments: payload.tables.appointments.length,
    clinicalNotes: payload.tables.clinical_notes.length,
    products: payload.tables.products.length,
    transactions: payload.tables.financial_transactions.length,
  }
}

export async function exportPatientsCsv(clinicId: string): Promise<number> {
  if (!supabase) throw new Error('Supabase não configurado.')

  const { data, error } = await supabase
    .from('patients')
    .select('*')
    .eq('clinic_id', clinicId)
    .order('full_name', { ascending: true })

  if (error) throw error
  const rows = (data ?? []) as Patient[]

  const header = [
    'Nome Completo',
    'Telefone',
    'CPF',
    'Data de Nascimento',
    'E-mail',
    'Endereço',
    'Responsável',
    'Status',
  ]

  const lines = [
    header.map(escapeCsvCell).join(';'),
    ...rows.map((p) =>
      [
        p.full_name,
        formatPhone(p.phone),
        p.cpf ? formatCpf(p.cpf) : '',
        p.birth_date ? formatDateBR(p.birth_date) : '',
        p.email ?? '',
        p.address ?? '',
        p.guardian_name ?? '',
        p.is_active ? 'Ativo' : 'Arquivado',
      ]
        .map(escapeCsvCell)
        .join(';'),
    ),
  ]

  const dateKey = toLocalDateKey(new Date())
  triggerFileDownload(
    `\uFEFF${lines.join('\r\n')}`,
    `pacientes-odontogestao-${dateKey}.csv`,
    'text/csv;charset=utf-8',
  )
  return rows.length
}

export async function exportFinanceCsv(clinicId: string): Promise<number> {
  if (!supabase) throw new Error('Supabase não configurado.')

  const { data, error } = await supabase
    .from('financial_transactions')
    .select('*')
    .eq('clinic_id', clinicId)
    .order('due_date', { ascending: true })

  if (error) throw error
  const rows = (data ?? []) as FinancialTransaction[]

  const header = [
    'Tipo',
    'Descrição',
    'Categoria',
    'Valor (R$)',
    'Vencimento',
    'Status',
    'Parcela',
    'Forma de Pagamento',
    'Data Pagamento',
    'Comissão (%)',
  ]

  const lines = [
    header.map(escapeCsvCell).join(';'),
    ...rows.map((tx) =>
      [
        tx.type === 'income' ? 'Receita' : 'Despesa',
        tx.description,
        tx.category ?? '',
        Number(tx.amount).toFixed(2).replace('.', ','),
        formatDateBR(tx.due_date),
        tx.status === 'paid'
          ? 'Pago'
          : tx.status === 'canceled'
            ? 'Cancelado'
            : 'Pendente',
        `${tx.installment_number}/${tx.installment_total}`,
        tx.payment_method ?? '',
        tx.paid_at ? formatDateBR(tx.paid_at.slice(0, 10)) : '',
        tx.commission_rate !== null ? String(tx.commission_rate) : '',
      ]
        .map(escapeCsvCell)
        .join(';'),
    ),
  ]

  const dateKey = toLocalDateKey(new Date())
  triggerFileDownload(
    `\uFEFF${lines.join('\r\n')}`,
    `financeiro-odontogestao-${dateKey}.csv`,
    'text/csv;charset=utf-8',
  )
  return rows.length
}
