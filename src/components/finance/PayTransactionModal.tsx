import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { combineLocalDateAndTime, toLocalDateKey } from '@/lib/appointments'
import { formatCurrencyBRL, PAYMENT_METHOD_OPTIONS } from '@/lib/finance'
import { supabase } from '@/lib/supabase'
import type {
  FinancialTransactionWithRelations,
  PaymentMethod,
} from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'

interface PayTransactionModalProps {
  transaction: FinancialTransactionWithRelations | null
  onClose: () => void
  onSaved: () => Promise<void>
}

export function PayTransactionModal({
  transaction,
  onClose,
  onSaved,
}: PayTransactionModalProps) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix')
  const [paidDate, setPaidDate] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!transaction) return
    setPaymentMethod(transaction.payment_method ?? 'pix')
    setPaidDate(toLocalDateKey(new Date()))
    setError(null)
  }, [transaction])

  if (!transaction) return null

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase) return

    setIsSubmitting(true)
    setError(null)

    try {
      const paidAtDate = paidDate
        ? combineLocalDateAndTime(paidDate, '12:00')
        : new Date()

      const { error: updateErr } = await supabase
        .from('financial_transactions')
        .update({
          status: 'paid',
          payment_method: paymentMethod,
          paid_at: paidAtDate.toISOString(),
        })
        .eq('id', transaction.id)

      if (updateErr) throw updateErr

      await onSaved()
      onClose()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pay-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-[24px] border border-sand-soft bg-ivory-surface p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-mist text-sage-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="pay-modal-title"
                className="text-base font-semibold text-ink"
              >
                {transaction.type === 'income'
                  ? 'Confirmar recebimento'
                  : 'Confirmar pagamento'}
              </h2>
              <p className="text-xs text-ink-muted">
                {transaction.description}
                {transaction.installment_total > 1
                  ? ` (${transaction.installment_number}/${transaction.installment_total})`
                  : ''}{' '}
                • {formatCurrencyBRL(transaction.amount)}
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

        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pay-method">Forma de pagamento</Label>
            <select
              id="pay-method"
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(e.target.value as PaymentMethod)
              }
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
            <Label htmlFor="pay-date">
              Data do {transaction.type === 'income' ? 'recebimento' : 'pagamento'}
            </Label>
            <Input
              id="pay-date"
              type="date"
              value={paidDate}
              onChange={(e) => setPaidDate(e.target.value)}
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Salvando...' : 'Confirmar baixa'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
