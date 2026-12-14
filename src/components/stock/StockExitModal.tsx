import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpFromLine,
  Sparkles,
  X,
} from 'lucide-react'
import { formatDateBR } from '@/lib/format'
import {
  EXIT_REASON_SUGGESTIONS,
  formatQuantity,
  getExpirationStatus,
  sortBatchesFEFO,
} from '@/lib/stock'
import { supabase } from '@/lib/supabase'
import type { ProductWithBatches } from '@/types/database'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'

const exitSchema = z.object({
  product_id: z.string().min(1, 'Selecione o produto.'),
  batch_id: z.string().min(1, 'Selecione o lote.'),
  quantity: z
    .number({ invalid_type_error: 'Informe a quantidade.' })
    .positive('A quantidade deve ser maior que zero.'),
  reason: z.string(),
})

type ExitFormValues = z.infer<typeof exitSchema>

interface StockExitModalProps {
  isOpen: boolean
  onClose: () => void
  clinicId: string
  userId: string
  products: ProductWithBatches[]
  defaultProductId?: string
  defaultBatchId?: string
  defaultReason?: string
  onSaved: () => Promise<void>
}

export function StockExitModal({
  isOpen,
  onClose,
  clinicId,
  userId,
  products,
  defaultProductId,
  defaultBatchId,
  defaultReason,
  onSaved,
}: StockExitModalProps) {
  const [submitError, setSubmitError] = useState<string | null>(null)

  const productsWithBalance = useMemo(
    () =>
      products.filter((p) =>
        p.batches.some((b) => Number(b.quantity_current) > 0),
      ),
    [products],
  )

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ExitFormValues>({
    resolver: zodResolver(exitSchema),
    defaultValues: {
      product_id: '',
      batch_id: '',
      quantity: 1,
      reason: 'Uso em atendimento',
    },
  })

  const selectedProductId = watch('product_id')
  const selectedBatchId = watch('batch_id')

  const selectedProduct = useMemo(
    () => productsWithBalance.find((p) => p.id === selectedProductId) ?? null,
    [productsWithBalance, selectedProductId],
  )

  const sortedAvailableBatches = useMemo(() => {
    if (!selectedProduct) return []
    return sortBatchesFEFO(
      selectedProduct.batches.filter((b) => Number(b.quantity_current) > 0),
    )
  }, [selectedProduct])

  // Lote recomendado pela regra FEFO: primeiro não vencido com validade mais próxima (ou o primeiro da lista)
  const recommendedBatch = useMemo(() => {
    if (sortedAvailableBatches.length === 0) return null
    const nonExpired = sortedAvailableBatches.find(
      (b) => getExpirationStatus(b.expiration_date).status !== 'expired',
    )
    return nonExpired ?? sortedAvailableBatches[0]
  }, [sortedAvailableBatches])

  useEffect(() => {
    if (!isOpen) return
    setSubmitError(null)

    const initialProduct =
      productsWithBalance.find((p) => p.id === defaultProductId) ??
      productsWithBalance[0] ??
      null

    const batches = initialProduct
      ? sortBatchesFEFO(
          initialProduct.batches.filter((b) => Number(b.quantity_current) > 0),
        )
      : []

    const fefoBatch =
      batches.find(
        (b) => getExpirationStatus(b.expiration_date).status !== 'expired',
      ) ?? batches[0]

    const chosenBatchId =
      defaultBatchId && batches.some((b) => b.id === defaultBatchId)
        ? defaultBatchId
        : fefoBatch?.id ?? ''

    reset({
      product_id: initialProduct?.id ?? '',
      batch_id: chosenBatchId,
      quantity: 1,
      reason: defaultReason || 'Uso em atendimento',
    })
  }, [
    isOpen,
    defaultProductId,
    defaultBatchId,
    defaultReason,
    productsWithBalance,
    reset,
  ])

  const selectedBatch = useMemo(
    () =>
      sortedAvailableBatches.find((b) => b.id === selectedBatchId) ?? null,
    [sortedAvailableBatches, selectedBatchId],
  )

  const selectedBatchExpiryInfo = selectedBatch
    ? getExpirationStatus(selectedBatch.expiration_date)
    : null

  if (!isOpen) return null

  const handleProductChange = (nextProductId: string) => {
    setValue('product_id', nextProductId)
    const prod = productsWithBalance.find((p) => p.id === nextProductId)
    if (!prod) {
      setValue('batch_id', '')
      return
    }
    const batches = sortBatchesFEFO(
      prod.batches.filter((b) => Number(b.quantity_current) > 0),
    )
    const fefo =
      batches.find(
        (b) => getExpirationStatus(b.expiration_date).status !== 'expired',
      ) ?? batches[0]
    setValue('batch_id', fefo?.id ?? '')
  }

  const onSubmit = async (values: ExitFormValues) => {
    if (!supabase) {
      setSubmitError('Supabase não configurado.')
      return
    }
    setSubmitError(null)

    if (
      selectedBatch &&
      values.quantity > Number(selectedBatch.quantity_current)
    ) {
      setSubmitError(
        `Quantidade maior que o saldo do lote (disponível: ${formatQuantity(
          Number(selectedBatch.quantity_current),
          selectedProduct?.unit ?? 'un',
        )}).`,
      )
      return
    }

    const { error } = await supabase.from('stock_movements').insert({
      clinic_id: clinicId,
      product_id: values.product_id,
      batch_id: values.batch_id,
      movement_type: 'out',
      quantity: values.quantity,
      reason: values.reason.trim() || 'Saída de estoque',
      created_by: userId,
    })

    if (error) {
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
      aria-labelledby="stock-exit-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[24px] border border-sand-soft bg-ivory-surface p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FFF6E6] text-[#946016]">
              <ArrowUpFromLine className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="stock-exit-title"
                className="text-base font-semibold text-ink"
              >
                Registrar saída / uso de estoque
              </h2>
              <p className="text-xs text-ink-muted">
                Sugestão automática pelo lote que vence primeiro (FEFO).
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

        {productsWithBalance.length === 0 ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Não há produtos com saldo disponível em estoque no momento.
          </p>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="exit-product">Produto *</Label>
              <select
                id="exit-product"
                value={selectedProductId}
                onChange={(e) => handleProductChange(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                {productsWithBalance.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.unit})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="exit-batch">Lote *</Label>
                {recommendedBatch &&
                  selectedBatchId === recommendedBatch.id && (
                    <Badge variant="teal">
                      <Sparkles className="h-3 w-3" />
                      Sugestão FEFO (vence primeiro)
                    </Badge>
                  )}
              </div>

              <select
                id="exit-batch"
                {...register('batch_id')}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                {sortedAvailableBatches.map((b) => {
                  const expInfo = getExpirationStatus(b.expiration_date)
                  const expiryLabel = b.expiration_date
                    ? `Val. ${formatDateBR(b.expiration_date)}`
                    : 'Sem validade'
                  const statusSuffix =
                    expInfo.status === 'expired'
                      ? ' [VENCIDO]'
                      : expInfo.status === 'expiring_soon'
                        ? ' [Vence em breve]'
                        : ''
                  return (
                    <option key={b.id} value={b.id}>
                      Lote {b.batch_number} • {expiryLabel} • Saldo:{' '}
                      {formatQuantity(
                        Number(b.quantity_current),
                        selectedProduct?.unit ?? 'un',
                      )}
                      {statusSuffix}
                    </option>
                  )
                })}
              </select>
              {errors.batch_id && (
                <p className="text-xs text-rose-600">
                  {errors.batch_id.message}
                </p>
              )}
            </div>

            {selectedBatchExpiryInfo?.status === 'expired' && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  Atenção: este lote está <strong>vencido</strong>. Utilize esta saída apenas para descarte ou baixa por validade.
                </span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="exit-qty">
                  Quantidade ({selectedProduct?.unit ?? 'un'}) *
                </Label>
                <Input
                  id="exit-qty"
                  type="number"
                  min={0.01}
                  step="any"
                  {...register('quantity', { valueAsNumber: true })}
                />
                {errors.quantity && (
                  <p className="text-xs text-rose-600">
                    {errors.quantity.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="exit-reason">Motivo</Label>
                <Input id="exit-reason" {...register('reason')} />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {EXIT_REASON_SUGGESTIONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setValue('reason', reason)}
                  className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200 cursor-pointer"
                >
                  {reason}
                </button>
              ))}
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
                {isSubmitting ? 'Registrando...' : 'Confirmar saída'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
