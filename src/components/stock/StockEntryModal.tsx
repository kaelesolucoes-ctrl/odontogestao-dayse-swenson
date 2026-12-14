import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle, ArrowDownToLine, X } from 'lucide-react'
import { formatDateBR } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { ProductBatch, ProductWithBatches } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'

const entrySchema = z.object({
  product_id: z.string().min(1, 'Selecione o produto.'),
  batch_number: z
    .string()
    .trim()
    .min(1, 'Informe o número do lote.'),
  expiration_date: z.string(),
  quantity: z
    .number({ invalid_type_error: 'Informe a quantidade.' })
    .positive('A quantidade deve ser maior que zero.'),
  reason: z.string(),
})

type EntryFormValues = z.infer<typeof entrySchema>

interface StockEntryModalProps {
  isOpen: boolean
  onClose: () => void
  clinicId: string
  userId: string
  products: ProductWithBatches[]
  defaultProductId?: string
  onSaved: () => Promise<void>
}

export function StockEntryModal({
  isOpen,
  onClose,
  clinicId,
  userId,
  products,
  defaultProductId,
  onSaved,
}: StockEntryModalProps) {
  const [submitError, setSubmitError] = useState<string | null>(null)

  const activeProducts = useMemo(
    () => products.filter((p) => p.is_active),
    [products],
  )

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<EntryFormValues>({
    resolver: zodResolver(entrySchema),
    defaultValues: {
      product_id: '',
      batch_number: '',
      expiration_date: '',
      quantity: 1,
      reason: 'Compra / Reposição',
    },
  })

  useEffect(() => {
    if (!isOpen) return
    setSubmitError(null)
    reset({
      product_id: defaultProductId || activeProducts[0]?.id || '',
      batch_number: '',
      expiration_date: '',
      quantity: 1,
      reason: 'Compra / Reposição',
    })
  }, [isOpen, defaultProductId, activeProducts, reset])

  const selectedProductId = watch('product_id')
  const selectedProduct = useMemo(
    () => activeProducts.find((p) => p.id === selectedProductId) ?? null,
    [activeProducts, selectedProductId],
  )

  if (!isOpen) return null

  const onSubmit = async (values: EntryFormValues) => {
    if (!supabase) {
      setSubmitError('Supabase não configurado.')
      return
    }
    setSubmitError(null)

    const cleanBatch = values.batch_number.trim().toUpperCase()
    const cleanExpiry = values.expiration_date.trim() || null

    // Verifica se o lote já existe para este produto na clínica
    const { data: existingBatch, error: findErr } = await supabase
      .from('product_batches')
      .select('*')
      .eq('clinic_id', clinicId)
      .eq('product_id', values.product_id)
      .eq('batch_number', cleanBatch)
      .maybeSingle<ProductBatch>()

    if (findErr) {
      setSubmitError(findErr.message)
      return
    }

    let batchId = existingBatch?.id

    if (!batchId) {
      const { data: createdBatch, error: createBatchErr } = await supabase
        .from('product_batches')
        .insert({
          clinic_id: clinicId,
          product_id: values.product_id,
          batch_number: cleanBatch,
          expiration_date: cleanExpiry,
          quantity_current: 0,
        })
        .select('*')
        .single<ProductBatch>()

      if (createBatchErr) {
        setSubmitError(createBatchErr.message)
        return
      }
      batchId = createdBatch.id
    } else if (!existingBatch?.expiration_date && cleanExpiry) {
      await supabase
        .from('product_batches')
        .update({ expiration_date: cleanExpiry })
        .eq('id', batchId)
    }

    const { error: moveErr } = await supabase.from('stock_movements').insert({
      clinic_id: clinicId,
      product_id: values.product_id,
      batch_id: batchId,
      movement_type: 'in',
      quantity: values.quantity,
      reason: values.reason.trim() || 'Entrada de estoque',
      created_by: userId,
    })

    if (moveErr) {
      setSubmitError(moveErr.message)
      return
    }

    await onSaved()
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-entry-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[24px] border border-sand-soft bg-ivory-surface p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-mist text-sage-700">
              <ArrowDownToLine className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="stock-entry-title"
                className="text-base font-semibold text-ink"
              >
                Registrar entrada de estoque
              </h2>
              <p className="text-xs text-ink-muted">
                Informe o lote e a validade para controle automático de alertas.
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

        {activeProducts.length === 0 ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Cadastre pelo menos um produto ativo antes de registrar uma entrada.
          </p>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="entry-product">Produto *</Label>
              <select
                id="entry-product"
                {...register('product_id')}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.unit})
                  </option>
                ))}
              </select>
              {errors.product_id && (
                <p className="text-xs text-rose-600">
                  {errors.product_id.message}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="entry-batch">Número do lote *</Label>
                <Input
                  id="entry-batch"
                  placeholder="Ex.: L2026-01"
                  {...register('batch_number')}
                />
                {errors.batch_number && (
                  <p className="text-xs text-rose-600">
                    {errors.batch_number.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="entry-expiry">Data de validade</Label>
                <Input
                  id="entry-expiry"
                  type="date"
                  {...register('expiration_date')}
                />
              </div>
            </div>

            {selectedProduct && selectedProduct.batches.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-600">
                  Ou reutilizar um lote já cadastrado:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedProduct.batches.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setValue('batch_number', b.batch_number)
                        setValue('expiration_date', b.expiration_date ?? '')
                      }}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      {b.batch_number}
                      {b.expiration_date
                        ? ` (val. ${formatDateBR(b.expiration_date)})`
                        : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="entry-qty">
                  Quantidade ({selectedProduct?.unit ?? 'un'}) *
                </Label>
                <Input
                  id="entry-qty"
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
                <Label htmlFor="entry-reason">Motivo / Nota</Label>
                <Input
                  id="entry-reason"
                  placeholder="Compra, bonificação..."
                  {...register('reason')}
                />
              </div>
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
                {isSubmitting ? 'Registrando...' : 'Confirmar entrada'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
