import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle, PackagePlus, X } from 'lucide-react'
import { PRODUCT_CATEGORIES, PRODUCT_UNITS } from '@/lib/stock'
import { supabase } from '@/lib/supabase'
import type { Product } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Textarea } from '@/components/ui/Textarea'

const productSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Informe o nome do produto (mínimo 2 caracteres).'),
  category: z.string(),
  unit: z.string().min(1, 'Selecione a unidade.'),
  min_stock: z
    .number({ invalid_type_error: 'Informe um número válido.' })
    .min(0, 'O estoque mínimo não pode ser negativo.'),
  notes: z.string(),
  is_active: z.boolean(),
})

type ProductFormValues = z.infer<typeof productSchema>

interface ProductFormModalProps {
  isOpen: boolean
  onClose: () => void
  clinicId: string
  userId: string
  editingProduct?: Product | null
  onSaved: () => Promise<void>
}

export function ProductFormModal({
  isOpen,
  onClose,
  clinicId,
  userId,
  editingProduct,
  onSaved,
}: ProductFormModalProps) {
  const [submitError, setSubmitError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: '',
      category: PRODUCT_CATEGORIES[0],
      unit: 'cx',
      min_stock: 5,
      notes: '',
      is_active: true,
    },
  })

  useEffect(() => {
    if (!isOpen) return
    setSubmitError(null)

    if (editingProduct) {
      reset({
        name: editingProduct.name,
        category: editingProduct.category ?? PRODUCT_CATEGORIES[0],
        unit: editingProduct.unit,
        min_stock: Number(editingProduct.min_stock ?? 0),
        notes: editingProduct.notes ?? '',
        is_active: editingProduct.is_active,
      })
      return
    }

    reset({
      name: '',
      category: PRODUCT_CATEGORIES[0],
      unit: 'cx',
      min_stock: 5,
      notes: '',
      is_active: true,
    })
  }, [isOpen, editingProduct, reset])

  if (!isOpen) return null

  const onSubmit = async (values: ProductFormValues) => {
    if (!supabase) {
      setSubmitError('Supabase não configurado.')
      return
    }
    setSubmitError(null)

    const payload = {
      clinic_id: clinicId,
      name: values.name.trim(),
      category: values.category.trim() || null,
      unit: values.unit,
      min_stock: values.min_stock,
      notes: values.notes.trim() || null,
      is_active: values.is_active,
    }

    const { error } = editingProduct
      ? await supabase
          .from('products')
          .update(payload)
          .eq('id', editingProduct.id)
      : await supabase.from('products').insert({
          ...payload,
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
      aria-labelledby="product-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[24px] border border-sand-soft bg-ivory-surface p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-mist text-sage-700">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="product-modal-title"
                className="text-base font-semibold text-ink"
              >
                {editingProduct ? 'Editar produto' : 'Novo produto'}
              </h2>
              <p className="text-xs text-ink-muted">
                Cadastre o item e defina o alerta de estoque mínimo.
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
          <div className="space-y-1.5">
            <Label htmlFor="prod-name">Nome do produto *</Label>
            <Input
              id="prod-name"
              placeholder="Ex.: Luva de procedimento P, Anestésico Lidocaína 2%"
              {...register('name')}
            />
            {errors.name && (
              <p className="text-xs text-rose-600">{errors.name.message}</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prod-category">Categoria</Label>
              <select
                id="prod-category"
                {...register('category')}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prod-unit">Unidade de controle *</Label>
              <select
                id="prod-unit"
                {...register('unit')}
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                {PRODUCT_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-min">
              Estoque mínimo para alerta
            </Label>
            <Input
              id="prod-min"
              type="number"
              min={0}
              step="1"
              {...register('min_stock', { valueAsNumber: true })}
            />
            {errors.min_stock && (
              <p className="text-xs text-rose-600">{errors.min_stock.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-notes">Observações / Fornecedor habitual</Label>
            <Textarea
              id="prod-notes"
              rows={2}
              placeholder="Ex.: Marca preferida ou referência de pedido."
              {...register('notes')}
            />
          </div>

          {editingProduct && (
            <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-800">
                  Produto ativo no catálogo
                </p>
                <p className="text-xs text-slate-500">
                  Produtos arquivados não aparecem na tela padrão de estoque.
                </p>
              </div>
              <input
                type="checkbox"
                {...register('is_active')}
                className="h-4 w-4 accent-teal-700 cursor-pointer"
              />
            </label>
          )}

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
              {isSubmitting
                ? 'Salvando...'
                : editingProduct
                  ? 'Salvar alterações'
                  : 'Cadastrar produto'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
