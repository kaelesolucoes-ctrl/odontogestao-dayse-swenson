import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle, CircleDollarSign, X } from 'lucide-react'
import { toLocalDateKey } from '@/lib/appointments'
import {
  addMonthsSafe,
  EXPENSE_CATEGORIES,
  formatCurrencyBRL,
  INCOME_CATEGORIES,
  PAYMENT_METHOD_OPTIONS,
  splitInstallments,
} from '@/lib/finance'
import { formatPhone } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type {
  FinancialType,
  Patient,
  PaymentMethod,
  Profile,
  UserRole,
} from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Textarea } from '@/components/ui/Textarea'

const transactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  description: z
    .string()
    .trim()
    .min(2, 'Informe a descrição do lançamento.'),
  category: z.string(),
  total_amount: z
    .number({ invalid_type_error: 'Informe o valor total.' })
    .positive('O valor deve ser maior que zero.'),
  installments: z
    .number({ invalid_type_error: 'Informe o número de parcelas.' })
    .int()
    .min(1, 'Mínimo de 1 parcela.')
    .max(24, 'Máximo de 24 parcelas.'),
  first_due_date: z.string().min(1, 'Informe a data do 1º vencimento.'),
  payment_method: z.enum([
    'pix',
    'cash',
    'credit_card',
    'debit_card',
    'boleto',
    'transfer',
    'other',
  ]),
  mark_first_paid: z.boolean(),
  patient_id: z.string(),
  dentist_id: z.string(),
  commission_rate: z
    .number({ invalid_type_error: 'Percentual inválido.' })
    .min(0, 'Mínimo 0%.')
    .max(100, 'Máximo 100%.'),
  notes: z.string(),
})

type TransactionFormValues = z.infer<typeof transactionSchema>

interface TransactionFormModalProps {
  isOpen: boolean
  onClose: () => void
  clinicId: string
  userId: string
  userRole: UserRole
  defaultType: FinancialType
  patients: Pick<Patient, 'id' | 'full_name' | 'phone'>[]
  dentists: Pick<
    Profile,
    'id' | 'full_name' | 'cro' | 'role' | 'commission_rate'
  >[]
  onSaved: () => Promise<void>
}

export function TransactionFormModal({
  isOpen,
  onClose,
  clinicId,
  userId,
  userRole,
  defaultType,
  patients,
  dentists,
  onSaved,
}: TransactionFormModalProps) {
  const [patientFilter, setPatientFilter] = useState('')
  const [submitError, setSubmitError] = useState<string | null>(null)

  const canCreateExpense = userRole === 'admin'
  const todayKey = useMemo(() => toLocalDateKey(new Date()), [])

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      type: 'income',
      description: '',
      category: INCOME_CATEGORIES[0],
      total_amount: 0,
      installments: 1,
      first_due_date: todayKey,
      payment_method: 'pix',
      mark_first_paid: false,
      patient_id: '',
      dentist_id: '',
      commission_rate: 0,
      notes: '',
    },
  })

  useEffect(() => {
    if (!isOpen) return
    setSubmitError(null)
    setPatientFilter('')
    const effectiveType: FinancialType = canCreateExpense
      ? defaultType
      : 'income'

    reset({
      type: effectiveType,
      description: '',
      category:
        effectiveType === 'income'
          ? INCOME_CATEGORIES[0]
          : EXPENSE_CATEGORIES[0],
      total_amount: 0,
      installments: 1,
      first_due_date: todayKey,
      payment_method: 'pix',
      mark_first_paid: false,
      patient_id: '',
      dentist_id: '',
      commission_rate: 0,
      notes: '',
    })
  }, [isOpen, defaultType, canCreateExpense, todayKey, reset])

  const selectedType = watch('type')
  const totalAmount = watch('total_amount')
  const installments = watch('installments')
  const selectedDentistId = watch('dentist_id')

  const filteredPatients = useMemo(() => {
    const term = patientFilter.trim().toLowerCase()
    if (!term) return patients
    return patients.filter(
      (p) => p.full_name.toLowerCase().includes(term) || p.phone.includes(term),
    )
  }, [patients, patientFilter])

  const installmentPreview = useMemo(() => {
    if (!totalAmount || Number.isNaN(totalAmount) || totalAmount <= 0) return ''
    const count = Math.max(1, Math.min(24, Number(installments) || 1))
    const parts = splitInstallments(totalAmount, count)
    if (count === 1) {
      return `Parcela única de ${formatCurrencyBRL(parts[0])}`
    }
    return `${count}x de ${formatCurrencyBRL(parts[count - 1])} (total ${formatCurrencyBRL(totalAmount)})`
  }, [totalAmount, installments])

  if (!isOpen) return null

  const handleTypeChange = (nextType: FinancialType) => {
    setValue('type', nextType)
    setValue(
      'category',
      nextType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0],
    )
    if (nextType === 'expense') {
      setValue('patient_id', '')
      setValue('dentist_id', '')
      setValue('commission_rate', 0)
    }
  }

  const handleDentistChange = (nextDentistId: string) => {
    setValue('dentist_id', nextDentistId)
    const found = dentists.find((d) => d.id === nextDentistId)
    setValue('commission_rate', found ? Number(found.commission_rate ?? 0) : 0)
  }

  const onSubmit = async (values: TransactionFormValues) => {
    if (!supabase) {
      setSubmitError('Supabase não configurado.')
      return
    }
    setSubmitError(null)

    const count = Math.max(1, Math.min(24, values.installments))
    const amounts = splitInstallments(values.total_amount, count)
    const groupId = count > 1 ? crypto.randomUUID() : null
    const paidSingleNow = count === 1 && values.mark_first_paid

    const rows = amounts.map((partAmount, idx) => ({
      clinic_id: clinicId,
      type: canCreateExpense ? values.type : 'income',
      description: values.description.trim(),
      category: values.category || null,
      amount: partAmount,
      due_date: addMonthsSafe(values.first_due_date, idx),
      status: paidSingleNow ? 'paid' : 'pending',
      paid_at: paidSingleNow ? new Date().toISOString() : null,
      payment_method: values.payment_method as PaymentMethod,
      installment_group_id: groupId,
      installment_number: idx + 1,
      installment_total: count,
      patient_id:
        values.type === 'income' && values.patient_id
          ? values.patient_id
          : null,
      dentist_id:
        values.type === 'income' && values.dentist_id
          ? values.dentist_id
          : null,
      commission_rate:
        values.type === 'income' && values.dentist_id && userRole === 'admin'
          ? values.commission_rate
          : null,
      notes: values.notes.trim() || null,
      created_by: userId,
    }))

    const { error } = await supabase.from('financial_transactions').insert(rows)

    if (error) {
      setSubmitError(error.message)
      return
    }

    await onSaved()
    onClose()
  }

  const categoryOptions =
    selectedType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fin-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-[24px] border border-sand-soft bg-ivory-surface p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-mist text-sage-700">
              <CircleDollarSign className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="fin-modal-title"
                className="text-base font-semibold text-ink"
              >
                {selectedType === 'income'
                  ? 'Nova receita / parcelamento'
                  : 'Nova despesa'}
              </h2>
              <p className="text-xs text-ink-muted">
                {selectedType === 'income'
                  ? 'Lance à vista ou divida em parcelas mensais com cálculo automático de comissão.'
                  : 'Registre contas a pagar, fornecedores ou custos fixos da clínica.'}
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

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {canCreateExpense && (
            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-sand-soft bg-ivory p-1">
              <button
                type="button"
                onClick={() => handleTypeChange('income')}
                className={
                  selectedType === 'income'
                    ? 'rounded-xl bg-sage-600 py-2 text-xs font-semibold text-white shadow-xs cursor-pointer'
                    : 'rounded-xl py-2 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer'
                }
              >
                Receita (A Receber)
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange('expense')}
                className={
                  selectedType === 'expense'
                    ? 'rounded-xl bg-[#C04848] py-2 text-xs font-semibold text-white shadow-xs cursor-pointer'
                    : 'rounded-xl py-2 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer'
                }
              >
                Despesa (A Pagar)
              </button>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="fin-desc">Descrição *</Label>
              <Input
                id="fin-desc"
                placeholder={
                  selectedType === 'income'
                    ? 'Ex.: Tratamento endodôntico dente 16, Clareamento...'
                    : 'Ex.: Compra de luvas/anestésicos, Aluguel...'
                }
                {...register('description')}
              />
              {errors.description && (
                <p className="text-xs text-rose-600">
                  {errors.description.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fin-category">Categoria</Label>
              <select
                id="fin-category"
                {...register('category')}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fin-method">Forma de pagamento</Label>
              <select
                id="fin-method"
                {...register('payment_method')}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                {PAYMENT_METHOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fin-amount">Valor total (R$) *</Label>
              <Input
                id="fin-amount"
                type="number"
                min={0.01}
                step="0.01"
                placeholder="0,00"
                {...register('total_amount', { valueAsNumber: true })}
              />
              {errors.total_amount && (
                <p className="text-xs text-rose-600">
                  {errors.total_amount.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fin-installments">Parcelas (1 a 24)</Label>
              <Input
                id="fin-installments"
                type="number"
                min={1}
                max={24}
                step={1}
                {...register('installments', { valueAsNumber: true })}
              />
              {errors.installments && (
                <p className="text-xs text-rose-600">
                  {errors.installments.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="fin-due">Data do 1º vencimento *</Label>
              <Input
                id="fin-due"
                type="date"
                {...register('first_due_date')}
              />
              {installmentPreview && (
                <p className="text-xs font-medium text-teal-800">
                  Previsão: {installmentPreview}
                </p>
              )}
            </div>
          </div>

          {installments === 1 && (
            <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-800">
                  Marcar como pago / recebido agora
                </p>
                <p className="text-xs text-slate-500">
                  Se já foi quitado no balcão hoje, registra a baixa automaticamente.
                </p>
              </div>
              <input
                type="checkbox"
                {...register('mark_first_paid')}
                className="h-4 w-4 accent-teal-700 cursor-pointer"
              />
            </label>
          )}

          {/* Campos exclusivos de Receita */}
          {selectedType === 'income' && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="space-y-1.5">
                <Label htmlFor="fin-patient-filter">
                  Paciente (opcional, recomendado para cobrança no WhatsApp)
                </Label>
                <Input
                  id="fin-patient-filter"
                  placeholder="Filtrar paciente pelo nome ou telefone..."
                  value={patientFilter}
                  onChange={(e) => setPatientFilter(e.target.value)}
                />
                <select
                  aria-label="Selecionar paciente"
                  {...register('patient_id')}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <option value="">Sem paciente vinculado</option>
                  {filteredPatients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({formatPhone(p.phone)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="fin-dentist">
                    Dentista responsável (para comissão)
                  </Label>
                  <select
                    id="fin-dentist"
                    value={selectedDentistId}
                    onChange={(e) => handleDentistChange(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  >
                    <option value="">Sem comissão / clínica</option>
                    {dentists.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name}
                        {userRole === 'admin'
                          ? ` (${Number(d.commission_rate ?? 0)}%)`
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {userRole === 'admin' && selectedDentistId && (
                  <div className="space-y-1.5">
                    <Label htmlFor="fin-commission">
                      Comissão neste lançamento (%)
                    </Label>
                    <Input
                      id="fin-commission"
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      {...register('commission_rate', { valueAsNumber: true })}
                    />
                    {errors.commission_rate && (
                      <p className="text-xs text-rose-600">
                        {errors.commission_rate.message}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="fin-notes">Observações</Label>
            <Textarea
              id="fin-notes"
              rows={2}
              placeholder="Informações adicionais..."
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
            <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Salvando...' : 'Salvar lançamento'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
