import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  BellRing,
  CheckCircle2,
  Clock,
  History,
  Package,
  PackagePlus,
  Pencil,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/contexts/SubscriptionContext'
import { cn } from '@/lib/cn'
import { formatDateBR, formatDateTimeBR } from '@/lib/format'
import {
  computeProductTotalStock,
  formatQuantity,
  getExpirationStatus,
  isLowStock,
  sortBatchesFEFO,
  type ExpirationInfo,
} from '@/lib/stock'
import { supabase } from '@/lib/supabase'
import type {
  Product,
  ProductBatch,
  ProductWithBatches,
  StockMovementWithRelations,
} from '@/types/database'
import { ProductFormModal } from '@/components/stock/ProductFormModal'
import { StockEntryModal } from '@/components/stock/StockEntryModal'
import { StockExitModal } from '@/components/stock/StockExitModal'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card'
import { SearchInput } from '@/components/ui/SearchInput'
import { SegmentedTabs } from '@/components/ui/SegmentedTabs'
import { Switch } from '@/components/ui/Switch'

type StockTab = 'catalog' | 'alerts' | 'history'
type CatalogFilter = 'all' | 'low_stock' | 'expiry_alert'

interface BatchAlertItem {
  product: ProductWithBatches
  batch: ProductBatch
  info: ExpirationInfo
}

export function StockPage() {
  const { clinic, profile } = useAuth()
  const { isWriteLocked } = useSubscription()
  const queryClient = useQueryClient()

  const canManageCatalog =
    profile?.role === 'admin' || profile?.role === 'receptionist'

  const [activeTab, setActiveTab] = useState<StockTab>('catalog')
  const [search, setSearch] = useState('')
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>('all')
  const [showArchived, setShowArchived] = useState(false)

  const [productModalOpen, setProductModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)

  const [entryModalOpen, setEntryModalOpen] = useState(false)
  const [entryDefaultProductId, setEntryDefaultProductId] = useState<
    string | undefined
  >(undefined)

  const [exitModalOpen, setExitModalOpen] = useState(false)
  const [exitDefaultProductId, setExitDefaultProductId] = useState<
    string | undefined
  >(undefined)
  const [exitDefaultBatchId, setExitDefaultBatchId] = useState<
    string | undefined
  >(undefined)
  const [exitDefaultReason, setExitDefaultReason] = useState<
    string | undefined
  >(undefined)

  const {
    data: products = [],
    isLoading: loadingProducts,
    error: productsError,
  } = useQuery({
    queryKey: ['stock-products', clinic?.id],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      const { data, error } = await supabase
        .from('products')
        .select('*, batches:product_batches(*)')
        .eq('clinic_id', clinic.id)
        .order('name', { ascending: true })

      if (error) throw error
      return (data ?? []).map((row) => {
        const p = row as ProductWithBatches
        return {
          ...p,
          min_stock: Number(p.min_stock ?? 0),
          batches: (p.batches ?? []).map((b) => ({
            ...b,
            quantity_current: Number(b.quantity_current ?? 0),
          })),
        }
      })
    },
  })

  const {
    data: movements = [],
    isLoading: loadingMovements,
    error: movementsError,
  } = useQuery({
    queryKey: ['stock-movements', clinic?.id],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      const { data, error } = await supabase
        .from('stock_movements')
        .select(
          '*, product:product_id(id, name, unit), batch:batch_id(id, batch_number, expiration_date), author:created_by(id, full_name)',
        )
        .eq('clinic_id', clinic.id)
        .order('created_at', { ascending: false })
        .limit(100)

      if (error) throw error
      return (data ?? []).map((row) => {
        const m = row as StockMovementWithRelations
        return {
          ...m,
          quantity: Number(m.quantity ?? 0),
        }
      })
    },
  })

  const invalidateStock = async () => {
    if (!clinic?.id) return
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['stock-products', clinic.id] }),
      queryClient.invalidateQueries({
        queryKey: ['stock-movements', clinic.id],
      }),
      queryClient.invalidateQueries({
        queryKey: ['dashboard-stock-alerts', clinic.id],
      }),
    ])
  }

  const alerts = useMemo(() => {
    const lowStock: { product: ProductWithBatches; totalStock: number }[] = []
    const expired: BatchAlertItem[] = []
    const expiringSoon: BatchAlertItem[] = []

    for (const product of products) {
      if (!product.is_active) continue
      const total = computeProductTotalStock(product.batches)
      if (isLowStock(product, total)) {
        lowStock.push({ product, totalStock: total })
      }
      for (const batch of sortBatchesFEFO(product.batches)) {
        if (batch.quantity_current <= 0) continue
        const info = getExpirationStatus(batch.expiration_date)
        if (info.status === 'expired') {
          expired.push({ product, batch, info })
        } else if (info.status === 'expiring_soon') {
          expiringSoon.push({ product, batch, info })
        }
      }
    }

    return {
      lowStock,
      expired,
      expiringSoon,
      totalAlerts: lowStock.length + expired.length + expiringSoon.length,
    }
  }, [products])

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase()

    return products.filter((product) => {
      if (!showArchived && !product.is_active) return false

      const totalStock = computeProductTotalStock(product.batches)
      const hasLow = isLowStock(product, totalStock)
      const hasExpiryAlert = product.batches.some((b) => {
        if (b.quantity_current <= 0) return false
        const st = getExpirationStatus(b.expiration_date).status
        return st === 'expired' || st === 'expiring_soon'
      })

      if (catalogFilter === 'low_stock' && !hasLow) return false
      if (catalogFilter === 'expiry_alert' && !hasExpiryAlert) return false

      if (!term) return true
      if (product.name.toLowerCase().includes(term)) return true
      if (product.category?.toLowerCase().includes(term)) return true
      if (
        product.batches.some((b) =>
          b.batch_number.toLowerCase().includes(term),
        )
      ) {
        return true
      }
      return false
    })
  }, [products, showArchived, catalogFilter, search])

  const openEntry = (productId?: string) => {
    setEntryDefaultProductId(productId)
    setEntryModalOpen(true)
  }

  const openExit = (params?: {
    productId?: string
    batchId?: string
    reason?: string
  }) => {
    setExitDefaultProductId(params?.productId)
    setExitDefaultBatchId(params?.batchId)
    setExitDefaultReason(params?.reason)
    setExitModalOpen(true)
  }

  const openNewProduct = () => {
    setEditingProduct(null)
    setProductModalOpen(true)
  }

  const openEditProduct = (product: Product) => {
    setEditingProduct(product)
    setProductModalOpen(true)
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
            Insumos & Validade
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#112A34]">
            Estoque e Lotes
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Controle por lote, validade (FEFO) e alertas de reposição.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={isWriteLocked}
            onClick={() => openExit()}
          >
            <ArrowUpFromLine className="h-4 w-4 text-[#946016]" />
            Registrar saída / uso
          </Button>

          {canManageCatalog && (
            <>
              <Button
                variant="secondary"
                disabled={isWriteLocked}
                onClick={() => openEntry()}
              >
                <ArrowDownToLine className="h-4 w-4 text-sage-700" />
                Registrar entrada
              </Button>
              <Button disabled={isWriteLocked} onClick={openNewProduct}>
                <PackagePlus className="h-4 w-4" />
                Novo produto
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Cartões de resumo */}
      <div className="grid gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setActiveTab('alerts')}
          className="text-left group cursor-pointer"
        >
          <Card className="h-full transition-all group-hover:border-[#F2D9AE]">
            <CardContent className="pt-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                  Estoque baixo
                </span>
                <span
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-full',
                    alerts.lowStock.length > 0
                      ? 'bg-[#FFF6E6] text-[#946016]'
                      : 'bg-mist/80 text-sage-700',
                  )}
                >
                  <BellRing className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold tabular-nums text-ink">
                {alerts.lowStock.length}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {alerts.lowStock.length === 1
                  ? 'produto no mínimo ou zerado'
                  : 'produtos no mínimo ou zerados'}
              </p>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('alerts')}
          className="text-left group cursor-pointer"
        >
          <Card className="h-full transition-all group-hover:border-[#F2D9AE]">
            <CardContent className="pt-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                  Vencendo em 30 dias
                </span>
                <span
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-full',
                    alerts.expiringSoon.length > 0
                      ? 'bg-[#FFF6E6] text-[#946016]'
                      : 'bg-mist/80 text-sage-700',
                  )}
                >
                  <Clock className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold tabular-nums text-ink">
                {alerts.expiringSoon.length}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {alerts.expiringSoon.length === 1
                  ? 'lote com validade próxima'
                  : 'lotes com validade próxima'}
              </p>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('alerts')}
          className="text-left group cursor-pointer"
        >
          <Card className="h-full transition-all group-hover:border-[#F0CACA]">
            <CardContent className="pt-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                  Lotes vencidos
                </span>
                <span
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-full',
                    alerts.expired.length > 0
                      ? 'bg-[#FDF0F0] text-[#A23B3B]'
                      : 'bg-mist/80 text-sage-700',
                  )}
                >
                  <AlertTriangle className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold tabular-nums text-ink">
                {alerts.expired.length}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {alerts.expired.length === 1
                  ? 'lote vencido com saldo'
                  : 'lotes vencidos com saldo'}
              </p>
            </CardContent>
          </Card>
        </button>
      </div>

      {/* Abas segmentadas */}
      <SegmentedTabs
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'catalog', label: 'Produtos e Lotes', icon: Package },
          {
            id: 'alerts',
            label: 'Alertas ativos',
            icon: AlertTriangle,
            count: alerts.totalAlerts,
          },
          { id: 'history', label: 'Movimentações', icon: History },
        ]}
      />

      {/* Aba 1: Catálogo e Lotes */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por produto, categoria ou número do lote..."
              containerClassName="flex-1"
              rightSlot={
                <div className="flex items-center gap-2 text-xs text-ink-muted whitespace-nowrap">
                  <span>Arquivados</span>
                  <Switch
                    checked={showArchived}
                    onCheckedChange={setShowArchived}
                    label="Mostrar arquivados"
                  />
                </div>
              }
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'low_stock', label: 'Estoque baixo' },
                { id: 'expiry_alert', label: 'Alerta de validade' },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setCatalogFilter(pill.id)}
                className={cn(
                  'rounded-full border px-3.5 py-1 text-xs font-medium cursor-pointer transition-colors',
                  catalogFilter === pill.id
                    ? 'border-sage-600 bg-sage-600 text-white'
                    : 'border-sand bg-ivory-surface text-ink-muted hover:bg-ivory',
                )}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {loadingProducts ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-ink-muted">
                Carregando produtos e lotes...
              </CardContent>
            </Card>
          ) : productsError ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-[#A23B3B]">
                Erro ao carregar estoque. Verifique se o SQL da Etapa 4 foi executado no Supabase.
              </CardContent>
            </Card>
          ) : filteredProducts.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-2.5">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ivory text-sage-600">
                  <Package className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-ink">
                  {products.length === 0
                    ? 'Nenhum produto cadastrado no estoque ainda.'
                    : 'Nenhum produto encontrado para este filtro.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredProducts.map((product) => {
                const totalStock = computeProductTotalStock(product.batches)
                const low = isLowStock(product, totalStock)
                const neededToMin = Math.max(
                  0,
                  Number(product.min_stock) - totalStock,
                )
                const activeBatches = sortBatchesFEFO(
                  product.batches.filter((b) => b.quantity_current > 0),
                )

                return (
                  <Card key={product.id}>
                    <CardContent className="pt-6 space-y-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-base font-semibold text-ink">
                              {product.name}
                            </h2>
                            {product.category && (
                              <Badge variant="default">
                                {product.category}
                              </Badge>
                            )}
                            {!product.is_active && (
                              <Badge variant="slate">Arquivado</Badge>
                            )}
                            {product.is_active && low && (
                              <Badge variant="amber">Estoque baixo</Badge>
                            )}
                          </div>

                          <p className="text-sm text-ink-muted">
                            Saldo total:{' '}
                            <strong
                              className={
                                low ? 'text-[#946016]' : 'text-ink'
                              }
                            >
                              {formatQuantity(totalStock, product.unit)}
                            </strong>{' '}
                            <span className="text-xs">
                              (mínimo:{' '}
                              {formatQuantity(product.min_stock, product.unit)}
                              {low && neededToMin > 0
                                ? ` • Repor pelo menos ${formatQuantity(neededToMin, product.unit)}`
                                : ''}
                              )
                            </span>
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2 shrink-0">
                          {activeBatches.length > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                openExit({ productId: product.id })
                              }
                            >
                              <ArrowUpFromLine className="h-3.5 w-3.5 text-[#946016]" />
                              Saída
                            </Button>
                          )}

                          {canManageCatalog && (
                            <>
                              {product.is_active && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => openEntry(product.id)}
                                >
                                  <ArrowDownToLine className="h-3.5 w-3.5 text-sage-700" />
                                  Entrada
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditProduct(product)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Editar
                              </Button>
                            </>
                          )}
                        </div>
                      </div>

                      {activeBatches.length === 0 ? (
                        <p className="rounded-2xl bg-ivory px-3.5 py-2.5 text-xs text-ink-muted">
                          Sem lotes com saldo disponível.
                        </p>
                      ) : (
                        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                          {activeBatches.map((batch) => {
                            const expInfo = getExpirationStatus(
                              batch.expiration_date,
                            )
                            return (
                              <div
                                key={batch.id}
                                className={cn(
                                  'rounded-2xl border px-3.5 py-3 text-xs space-y-1',
                                  expInfo.status === 'expired'
                                    ? 'border-[#F0CACA] bg-[#FDF0F0]/75'
                                    : expInfo.status === 'expiring_soon'
                                      ? 'border-[#F2D9AE] bg-[#FFF6E6]/75'
                                      : 'border-sand-soft bg-ivory/60',
                                )}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-ink">
                                    Lote {batch.batch_number}
                                  </span>
                                  {expInfo.status === 'expired' ? (
                                    <Badge variant="rose">Vencido</Badge>
                                  ) : expInfo.status === 'expiring_soon' ? (
                                    <Badge variant="amber">
                                      Vence em {expInfo.daysUntilExpiry}d
                                    </Badge>
                                  ) : (
                                    <Badge variant="sage">No prazo</Badge>
                                  )}
                                </div>
                                <p className="text-ink-muted">
                                  Saldo:{' '}
                                  <strong className="text-ink">
                                    {formatQuantity(
                                      batch.quantity_current,
                                      product.unit,
                                    )}
                                  </strong>
                                </p>
                                <p className="text-ink-muted">
                                  Validade:{' '}
                                  {batch.expiration_date
                                    ? formatDateBR(batch.expiration_date)
                                    : 'Não informada'}
                                </p>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Aba 2: Alertas ativos */}
      {activeTab === 'alerts' && (
        <div className="space-y-5">
          {alerts.totalAlerts === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-2.5">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-mist text-sage-700">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-ink">
                  Tudo em ordem no estoque!
                </p>
                <p className="text-xs text-ink-muted">
                  Nenhum lote vencido, vencendo em 30 dias ou produto abaixo do mínimo.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              {alerts.expired.length > 0 && (
                <Card className="border-[#F0CACA]">
                  <CardHeader>
                    <CardTitle className="text-[#A23B3B]">
                      Lotes vencidos com saldo ({alerts.expired.length})
                    </CardTitle>
                    <CardDescription>
                      Retire estes lotes do uso clínico e registre o descarte.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="divide-y divide-sand-soft/70">
                    {alerts.expired.map(({ product, batch, info }) => (
                      <div
                        key={batch.id}
                        className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-semibold text-ink">
                            {product.name} — Lote {batch.batch_number}
                          </p>
                          <p className="text-xs text-[#A23B3B]">
                            Venceu em {formatDateBR(batch.expiration_date)} (
                            {Math.abs(info.daysUntilExpiry ?? 0)} dias atrás) •
                            Saldo:{' '}
                            {formatQuantity(
                              batch.quantity_current,
                              product.unit,
                            )}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            openExit({
                              productId: product.id,
                              batchId: batch.id,
                              reason: 'Descarte por validade',
                            })
                          }
                        >
                          Descartar lote
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {alerts.expiringSoon.length > 0 && (
                <Card className="border-[#F2D9AE]">
                  <CardHeader>
                    <CardTitle className="text-[#946016]">
                      Lotes vencendo nos próximos 30 dias (
                      {alerts.expiringSoon.length})
                    </CardTitle>
                    <CardDescription>
                      Priorize o uso destes lotes nos próximos atendimentos (FEFO).
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="divide-y divide-sand-soft/70">
                    {alerts.expiringSoon.map(({ product, batch, info }) => (
                      <div
                        key={batch.id}
                        className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-semibold text-ink">
                            {product.name} — Lote {batch.batch_number}
                          </p>
                          <p className="text-xs text-[#946016]">
                            Vence em {formatDateBR(batch.expiration_date)} (
                            {info.daysUntilExpiry === 0
                              ? 'vence hoje'
                              : `em ${info.daysUntilExpiry} dias`}
                            ) • Saldo:{' '}
                            {formatQuantity(
                              batch.quantity_current,
                              product.unit,
                            )}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            openExit({
                              productId: product.id,
                              batchId: batch.id,
                              reason: 'Uso em atendimento',
                            })
                          }
                        >
                          Dar saída
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {alerts.lowStock.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>
                      Produtos com estoque baixo ({alerts.lowStock.length})
                    </CardTitle>
                    <CardDescription>
                      Itens cujo saldo total atingiu ou ficou abaixo do mínimo definido.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="divide-y divide-sand-soft/70">
                    {alerts.lowStock.map(({ product, totalStock }) => (
                      <div
                        key={product.id}
                        className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-semibold text-ink">
                            {product.name}
                          </p>
                          <p className="text-xs text-ink-muted">
                            Saldo atual:{' '}
                            <strong className="text-[#946016]">
                              {formatQuantity(totalStock, product.unit)}
                            </strong>{' '}
                            • Mínimo:{' '}
                            {formatQuantity(product.min_stock, product.unit)}
                          </p>
                        </div>
                        {canManageCatalog && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openEntry(product.id)}
                          >
                            <ArrowDownToLine className="h-3.5 w-3.5 text-sage-700" />
                            Registrar entrada
                          </Button>
                        )}
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </div>
      )}

      {/* Aba 3: Histórico de Movimentações */}
      {activeTab === 'history' && (
        <Card>
          <CardHeader>
            <CardTitle>Últimas movimentações</CardTitle>
            <CardDescription>
              Registro imutável de entradas e saídas por lote (últimos 100 lançamentos).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loadingMovements ? (
              <p className="py-8 text-center text-sm text-ink-muted">
                Carregando movimentações...
              </p>
            ) : movementsError ? (
              <p className="py-8 text-center text-sm text-[#A23B3B]">
                Erro ao carregar histórico de movimentações.
              </p>
            ) : movements.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-muted">
                Nenhuma movimentação registrada até o momento.
              </p>
            ) : (
              <div className="divide-y divide-sand-soft/70">
                {movements.map((mov) => (
                  <div
                    key={mov.id}
                    className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            mov.movement_type === 'in' ? 'sage' : 'amber'
                          }
                        >
                          {mov.movement_type === 'in' ? 'Entrada' : 'Saída'}
                        </Badge>
                        <span className="text-sm font-semibold text-ink">
                          {mov.product?.name ?? 'Produto'}
                        </span>
                        <span className="text-xs text-ink-muted">
                          • Lote {mov.batch?.batch_number ?? '—'}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted">
                        {mov.reason || 'Sem observação'} • por{' '}
                        {mov.author?.full_name ?? 'Usuário'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:flex-col sm:items-end">
                      <span
                        className={cn(
                          'text-sm font-semibold tabular-nums',
                          mov.movement_type === 'in'
                            ? 'text-sage-700'
                            : 'text-[#946016]',
                        )}
                      >
                        {mov.movement_type === 'in' ? '+' : '-'}
                        {formatQuantity(
                          mov.quantity,
                          mov.product?.unit ?? 'un',
                        )}
                      </span>
                      <span className="text-[11px] text-ink-muted">
                        {formatDateTimeBR(mov.created_at)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {clinic && profile && (
        <>
          <ProductFormModal
            isOpen={productModalOpen}
            onClose={() => setProductModalOpen(false)}
            clinicId={clinic.id}
            userId={profile.id}
            editingProduct={editingProduct}
            onSaved={invalidateStock}
          />

          <StockEntryModal
            isOpen={entryModalOpen}
            onClose={() => setEntryModalOpen(false)}
            clinicId={clinic.id}
            userId={profile.id}
            products={products}
            defaultProductId={entryDefaultProductId}
            onSaved={invalidateStock}
          />

          <StockExitModal
            isOpen={exitModalOpen}
            onClose={() => setExitModalOpen(false)}
            clinicId={clinic.id}
            userId={profile.id}
            products={products}
            defaultProductId={exitDefaultProductId}
            defaultBatchId={exitDefaultBatchId}
            defaultReason={exitDefaultReason}
            onSaved={invalidateStock}
          />
        </>
      )}
    </div>
  )
}
