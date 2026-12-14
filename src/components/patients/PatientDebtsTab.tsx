import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  MessageCircle,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import {
  formatCurrencyBRL,
  getEffectiveStatus,
  PAYMENT_METHOD_LABELS,
} from '@/lib/finance'
import { formatDateBR } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { buildPaymentReminderMessage, buildWhatsAppUrl } from '@/lib/whatsapp'
import type { FinancialTransactionWithRelations } from '@/types/database'
import { PayTransactionModal } from '@/components/finance/PayTransactionModal'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card'

interface PatientDebtsTabProps {
  patientId: string
  patientName: string
  patientPhone: string
  clinicId: string
  clinicName: string
}

export function PatientDebtsTab({
  patientId,
  patientName,
  patientPhone,
  clinicId,
  clinicName,
}: PatientDebtsTabProps) {
  const queryClient = useQueryClient()
  const [payingTx, setPayingTx] =
    useState<FinancialTransactionWithRelations | null>(null)

  const {
    data: transactions = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['patient-debts', patientId],
    enabled: Boolean(supabase && patientId),
    queryFn: async () => {
      if (!supabase) return []
      const { data, error: queryErr } = await supabase
        .from('financial_transactions')
        .select(
          '*, patient:patient_id(id, full_name, phone), dentist:dentist_id(id, full_name, cro, commission_rate)',
        )
        .eq('patient_id', patientId)
        .eq('type', 'income')
        .order('due_date', { ascending: true })

      if (queryErr) throw queryErr
      return (data ?? []).map((row) => {
        const tx = row as FinancialTransactionWithRelations
        return {
          ...tx,
          amount: Number(tx.amount ?? 0),
          commission_rate:
            tx.commission_rate !== null ? Number(tx.commission_rate) : null,
        }
      })
    },
  })

  const totals = useMemo(() => {
    let open = 0
    let overdue = 0
    let paid = 0

    for (const tx of transactions) {
      const effective = getEffectiveStatus(tx)
      if (effective === 'canceled') continue
      if (effective === 'paid') paid += tx.amount
      else if (effective === 'overdue') {
        open += tx.amount
        overdue += tx.amount
      } else {
        open += tx.amount
      }
    }

    return { open, overdue, paid }
  }, [transactions])

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-ink-muted">
          Carregando débitos e pagamentos...
        </CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-[#A23B3B]">
          Erro ao carregar lançamentos financeiros do paciente.
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
              Em aberto
            </p>
            <p className="mt-2 text-xl font-bold tabular-nums text-ink">
              {formatCurrencyBRL(totals.open)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
              Em atraso
            </p>
            <p className="mt-2 text-xl font-bold tabular-nums text-[#A23B3B]">
              {formatCurrencyBRL(totals.overdue)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
              Já pago
            </p>
            <p className="mt-2 text-xl font-bold tabular-nums text-sage-700">
              {formatCurrencyBRL(totals.paid)}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Parcelas e Pagamentos ({transactions.length})</CardTitle>
              <CardDescription>
                Dê baixa em parcelas recebidas ou envie lembrete no WhatsApp.
              </CardDescription>
            </div>
            <Link to="/financeiro">
              <Button size="sm" variant="outline">
                Ir para Financeiro
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </CardHeader>

        <CardContent>
          {transactions.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ivory text-sage-600">
                <CircleDollarSign className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-ink">
                Nenhum lançamento financeiro vinculado a este paciente.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-sand-soft/70">
              {transactions.map((tx) => {
                const effective = getEffectiveStatus(tx)
                const installmentLabel =
                  tx.installment_total > 1
                    ? `Parcela ${tx.installment_number}/${tx.installment_total}`
                    : undefined

                const waUrl =
                  (effective === 'pending' || effective === 'overdue') &&
                  patientPhone
                    ? buildWhatsAppUrl(
                        patientPhone,
                        buildPaymentReminderMessage({
                          patientName,
                          clinicName,
                          description: tx.description,
                          amountFormatted: formatCurrencyBRL(tx.amount),
                          dueDateBR: formatDateBR(tx.due_date),
                          installmentLabel,
                          isOverdue: effective === 'overdue',
                        }),
                      )
                    : null

                return (
                  <div
                    key={tx.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {effective === 'paid' ? (
                          <Badge variant="sage">Pago</Badge>
                        ) : effective === 'overdue' ? (
                          <Badge variant="rose">Atrasado</Badge>
                        ) : effective === 'canceled' ? (
                          <Badge variant="slate">Cancelado</Badge>
                        ) : (
                          <Badge variant="amber">Pendente</Badge>
                        )}
                        {installmentLabel && (
                          <Badge variant="default">{installmentLabel}</Badge>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-ink">
                        {tx.description}
                      </p>
                      <p className="text-xs text-ink-muted">
                        Vencimento: <strong>{formatDateBR(tx.due_date)}</strong>
                        {tx.payment_method
                          ? ` • ${PAYMENT_METHOD_LABELS[tx.payment_method]}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
                      <span
                        className={cn(
                          'text-base font-semibold tabular-nums',
                          effective === 'canceled'
                            ? 'text-ink-muted line-through'
                            : 'text-ink',
                        )}
                      >
                        {formatCurrencyBRL(tx.amount)}
                      </span>

                      {(effective === 'pending' || effective === 'overdue') && (
                        <>
                          <Button size="sm" onClick={() => setPayingTx(tx)}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Dar baixa
                          </Button>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-moss bg-mist/80 px-3 text-xs font-medium text-[#1E7569] hover:bg-mist"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              Cobrar
                            </a>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <PayTransactionModal
        transaction={payingTx}
        onClose={() => setPayingTx(null)}
        onSaved={async () => {
          await Promise.all([
            queryClient.invalidateQueries({
              queryKey: ['patient-debts', patientId],
            }),
            queryClient.invalidateQueries({
              queryKey: ['finance-transactions', clinicId],
            }),
            queryClient.invalidateQueries({
              queryKey: ['dashboard-finance', clinicId],
            }),
            queryClient.invalidateQueries({
              queryKey: ['commissions-paid', clinicId],
            }),
          ])
        }}
      />
    </div>
  )
}
