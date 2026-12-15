import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, CheckCircle2, Clock } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/contexts/SubscriptionContext'
import {
  getConditionDisplayLabel,
  LOWER_LEFT_TEETH,
  LOWER_RIGHT_TEETH,
  REGION_LABELS,
  STATUS_META,
  UPPER_LEFT_TEETH,
  UPPER_RIGHT_TEETH,
} from '@/lib/odontogram'
import { supabase } from '@/lib/supabase'
import type {
  OdontogramCondition,
  OdontogramRecord,
  OdontogramRegion,
  OdontogramStatus,
} from '@/types/database'
import { OdontogramToothModal } from '@/components/patients/OdontogramToothModal'
import { OdontogramToothSvg } from '@/components/patients/OdontogramToothSvg'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card'
import { NoticeBanner } from '@/components/ui/NoticeBanner'

interface OdontogramTabProps {
  patientId: string
  patientName: string
}

export function OdontogramTab({ patientId, patientName }: OdontogramTabProps) {
  const { clinic, profile, user } = useAuth()
  const { isWriteLocked } = useSubscription()
  const queryClient = useQueryClient()

  const [modalTooth, setModalTooth] = useState<number | null>(null)
  const [modalInitialRegion, setModalInitialRegion] =
    useState<OdontogramRegion>('crown')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const {
    data: records = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['patient-odontogram', clinic?.id, patientId],
    enabled: Boolean(supabase && clinic?.id && patientId),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      const { data, error: queryErr } = await supabase
        .from('patient_odontogram_records')
        .select('*')
        .eq('clinic_id', clinic.id)
        .eq('patient_id', patientId)
        .order('created_at', { ascending: false })

      if (queryErr) throw queryErr
      return (data ?? []) as OdontogramRecord[]
    },
  })

  const migrationPending =
    (error as { code?: string } | null)?.code === '42P01' ||
    (error as { code?: string } | null)?.code === 'PGRST205'

  const recordsByTooth = useMemo(() => {
    const map = new Map<number, OdontogramRecord[]>()
    for (const r of records) {
      const list = map.get(r.tooth_number) ?? []
      list.push(r)
      map.set(r.tooth_number, list)
    }
    return map
  }, [records])

  const plannedCount = records.filter((r) => r.status === 'planned').length
  const completedCount = records.filter(
    (r) => r.status === 'completed' && r.condition !== 'absent',
  ).length
  const absentCount = records.filter((r) => r.condition === 'absent').length

  const createBatchMutation = useMutation({
    mutationFn: async (payload: {
      toothNumber: number
      regions: OdontogramRegion[]
      condition: OdontogramCondition
      status: OdontogramStatus
      notes: string | null
    }) => {
      if (!supabase || !clinic?.id || !user?.id) {
        throw new Error('Sessão inválida.')
      }
      const rows = payload.regions.map((region) => ({
        clinic_id: clinic.id,
        patient_id: patientId,
        tooth_number: payload.toothNumber,
        region,
        condition: payload.condition,
        status: payload.status,
        notes: payload.notes,
        dentist_id: profile?.id ?? null,
        created_by: user.id,
      }))
      const { error: insertErr } = await supabase
        .from('patient_odontogram_records')
        .insert(rows)
      if (insertErr) throw insertErr
      return payload
    },
    onSuccess: async (payload) => {
      setActionError(null)
      setFeedback(
        `Marcação salva no dente ${payload.toothNumber} (${payload.regions
          .map((r) => REGION_LABELS[r])
          .join(' + ')}).`,
      )
      await queryClient.invalidateQueries({
        queryKey: ['patient-odontogram', clinic?.id, patientId],
      })
    },
    onError: (err) => {
      setActionError((err as Error).message)
    },
  })

  const toggleAbsentMutation = useMutation({
    mutationFn: async (args: {
      toothNumber: number
      existingAbsentRecord?: OdontogramRecord
    }) => {
      if (!supabase || !clinic?.id || !user?.id) {
        throw new Error('Sessão inválida.')
      }
      if (args.existingAbsentRecord) {
        const { error: delErr } = await supabase
          .from('patient_odontogram_records')
          .delete()
          .eq('id', args.existingAbsentRecord.id)
        if (delErr) throw delErr
        return { action: 'restored' as const, toothNumber: args.toothNumber }
      }
      const { error: insErr } = await supabase
        .from('patient_odontogram_records')
        .insert({
          clinic_id: clinic.id,
          patient_id: patientId,
          tooth_number: args.toothNumber,
          region: 'whole',
          condition: 'absent',
          status: 'completed',
          notes: 'Dente ausente na arcada.',
          dentist_id: profile?.id ?? null,
          created_by: user.id,
        })
      if (insErr) throw insErr
      return { action: 'marked_absent' as const, toothNumber: args.toothNumber }
    },
    onSuccess: async (res) => {
      setActionError(null)
      setFeedback(
        res.action === 'marked_absent'
          ? `Dente ${res.toothNumber} marcado como ausente na arcada.`
          : `Dente ${res.toothNumber} restaurado na arcada.`,
      )
      await queryClient.invalidateQueries({
        queryKey: ['patient-odontogram', clinic?.id, patientId],
      })
    },
    onError: (err) => {
      setActionError((err as Error).message)
    },
  })

  const toggleStatusMutation = useMutation({
    mutationFn: async (record: OdontogramRecord) => {
      if (!supabase) throw new Error('Supabase não configurado.')
      const nextStatus: OdontogramStatus =
        record.status === 'planned' ? 'completed' : 'planned'
      const { error: updateErr } = await supabase
        .from('patient_odontogram_records')
        .update({ status: nextStatus })
        .eq('id', record.id)
      if (updateErr) throw updateErr
    },
    onSuccess: async () => {
      setActionError(null)
      await queryClient.invalidateQueries({
        queryKey: ['patient-odontogram', clinic?.id, patientId],
      })
    },
    onError: (err) => {
      setActionError((err as Error).message)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (recordId: string) => {
      if (!supabase) throw new Error('Supabase não configurado.')
      const { error: delErr } = await supabase
        .from('patient_odontogram_records')
        .delete()
        .eq('id', recordId)
      if (delErr) throw delErr
    },
    onSuccess: async () => {
      setActionError(null)
      await queryClient.invalidateQueries({
        queryKey: ['patient-odontogram', clinic?.id, patientId],
      })
    },
    onError: (err) => {
      setActionError((err as Error).message)
    },
  })

  const openToothModal = (toothNumber: number, region: OdontogramRegion) => {
    setModalTooth(toothNumber)
    setModalInitialRegion(region)
    setFeedback(null)
  }

  return (
    <div className="space-y-6">
      {migrationPending && (
        <NoticeBanner
          tone="warning"
          title="Tabela do Odontograma ainda não criada no Supabase"
          description="Execute o script supabase/migrations/010_odontograma.sql no SQL Editor do Supabase para salvar as marcações anatômicas de cada paciente."
        />
      )}

      {feedback && (
        <NoticeBanner
          tone="success"
          title="Odontograma atualizado"
          description={feedback}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {actionError && (
        <NoticeBanner
          tone="danger"
          title="Não foi possível salvar no odontograma"
          description={actionError}
          onDismiss={() => setActionError(null)}
        />
      )}

      {/* Arcada Anatômica + Geométrica Interativa */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Odontograma Anatômico — {patientName}</CardTitle>
              <CardDescription>
                Clique em qualquer dente para abrir a <strong>janela ampliada individual</strong> e marcar cáries, restaurações (multi-face), fraturas, endodontia, observações ou dente ausente.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="rose">
                <Clock className="h-3 w-3" />
                {plannedCount} a fazer
              </Badge>
              <Badge variant="teal">
                <CheckCircle2 className="h-3 w-3" />
                {completedCount} realizado(s)
              </Badge>
              {absentCount > 0 && (
                <Badge variant="slate">
                  <Ban className="h-3 w-3" />
                  {absentCount} ausente(s)
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p className="py-10 text-center text-sm text-[#6C7A78]">
              Carregando odontograma...
            </p>
          ) : (
            <div className="overflow-x-auto pb-2">
              <div className="min-w-[840px] space-y-5">
                {/* Arcada Superior */}
                <div>
                  <div className="mb-2 flex items-center justify-between px-2 text-[11px] font-medium uppercase tracking-[0.14em] text-[#6C7A78]">
                    <span>Superior Direito (18–11)</span>
                    <span>Arcada Superior</span>
                    <span>Superior Esquerdo (21–28)</span>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl border border-[#D5E0DE] bg-[#F8FBFA] px-2 py-3">
                    <div className="flex items-center gap-0.5">
                      {UPPER_RIGHT_TEETH.map((num) => (
                        <OdontogramToothSvg
                          key={num}
                          toothNumber={num}
                          records={recordsByTooth.get(num) ?? []}
                          isSelected={modalTooth === num}
                          selectedRegion={
                            modalTooth === num ? modalInitialRegion : null
                          }
                          onSelect={openToothModal}
                        />
                      ))}
                    </div>

                    <div
                      aria-hidden="true"
                      className="mx-1.5 h-28 w-px bg-[#D5E0DE]"
                    />

                    <div className="flex items-center gap-0.5">
                      {UPPER_LEFT_TEETH.map((num) => (
                        <OdontogramToothSvg
                          key={num}
                          toothNumber={num}
                          records={recordsByTooth.get(num) ?? []}
                          isSelected={modalTooth === num}
                          selectedRegion={
                            modalTooth === num ? modalInitialRegion : null
                          }
                          onSelect={openToothModal}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Arcada Inferior */}
                <div>
                  <div className="flex items-center justify-between rounded-2xl border border-[#D5E0DE] bg-[#F8FBFA] px-2 py-3">
                    <div className="flex items-center gap-0.5">
                      {LOWER_RIGHT_TEETH.map((num) => (
                        <OdontogramToothSvg
                          key={num}
                          toothNumber={num}
                          records={recordsByTooth.get(num) ?? []}
                          isSelected={modalTooth === num}
                          selectedRegion={
                            modalTooth === num ? modalInitialRegion : null
                          }
                          onSelect={openToothModal}
                        />
                      ))}
                    </div>

                    <div
                      aria-hidden="true"
                      className="mx-1.5 h-28 w-px bg-[#D5E0DE]"
                    />

                    <div className="flex items-center gap-0.5">
                      {LOWER_LEFT_TEETH.map((num) => (
                        <OdontogramToothSvg
                          key={num}
                          toothNumber={num}
                          records={recordsByTooth.get(num) ?? []}
                          isSelected={modalTooth === num}
                          selectedRegion={
                            modalTooth === num ? modalInitialRegion : null
                          }
                          onSelect={openToothModal}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between px-2 text-[11px] font-medium uppercase tracking-[0.14em] text-[#6C7A78]">
                    <span>Inferior Direito (48–41)</span>
                    <span>Arcada Inferior</span>
                    <span>Inferior Esquerdo (31–38)</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Legenda Visual Ilustrada (Padrão Plandentic) */}
          <div className="mt-4 grid gap-2.5 border-t border-[#D5E0DE] pt-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="flex items-center gap-2 rounded-xl border border-[#D5E0DE]/80 bg-[#F8FBFA] px-2.5 py-2">
              <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true">
                <rect x="2" y="2" width="24" height="24" rx="4" fill="#FFF" stroke="#9BB0AC" strokeWidth="1.2" />
                <polygon points="2,2 10,10 10,18 2,26" fill="#D6454530" stroke="#D64545" strokeWidth="1.8" />
                <rect x="10" y="10" width="8" height="8" fill="#D6454530" stroke="#D64545" strokeWidth="1.8" />
              </svg>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#112A34]">Cárie</p>
                <p className="truncate text-[10px] text-[#6C7A78]">Faces marcadas</p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[#D5E0DE]/80 bg-[#F8FBFA] px-2.5 py-2">
              <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true">
                <rect x="2" y="2" width="24" height="24" rx="4" fill="#FFF" stroke="#9BB0AC" strokeWidth="1.2" />
                <rect x="9" y="9" width="10" height="10" rx="2" fill="#2563EBCC" stroke="#2563EB" strokeWidth="1.5" />
              </svg>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#112A34]">Restauração</p>
                <p className="truncate text-[10px] text-[#6C7A78]">Azul / Vermelho</p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[#D5E0DE]/80 bg-[#F8FBFA] px-2.5 py-2">
              <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true">
                <rect x="2" y="2" width="24" height="24" rx="4" fill="#FFF" stroke="#9BB0AC" strokeWidth="1.2" />
                <polyline points="3,15 8,10 13,17 18,10 25,15" fill="none" stroke="#D64545" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#112A34]">Frat. coronária</p>
                <p className="truncate text-[10px] text-[#6C7A78]">Trinca na coroa</p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[#D5E0DE]/80 bg-[#F8FBFA] px-2.5 py-2">
              <svg viewBox="0 0 28 32" className="h-6 w-6 shrink-0" aria-hidden="true">
                <rect x="3" y="2" width="22" height="20" rx="4" fill="#FFF" stroke="#9BB0AC" strokeWidth="1.2" />
                <polyline points="12,23 16,26 11,29 15,31" fill="none" stroke="#D64545" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#112A34]">Frat. radicular</p>
                <p className="truncate text-[10px] text-[#6C7A78]">Trinca na raiz</p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[#D5E0DE]/80 bg-[#F8FBFA] px-2.5 py-2">
              <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden="true">
                <rect x="2" y="2" width="24" height="24" rx="4" fill="#F8FBFA" stroke="#9BA9A6" strokeWidth="1.4" strokeDasharray="3 2" />
                <line x1="7" y1="7" x2="21" y2="21" stroke="#9BA9A6" strokeWidth="1.5" strokeDasharray="2.5 2" />
                <line x1="21" y1="7" x2="7" y2="21" stroke="#9BA9A6" strokeWidth="1.5" strokeDasharray="2.5 2" />
              </svg>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#112A34]">Dente ausente</p>
                <p className="truncate text-[10px] text-[#6C7A78]">Oculto na arcada</p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[#D5E0DE]/80 bg-[#EBF3F1]/70 px-2.5 py-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#259688] text-white">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#1E7569]">Concluído</p>
                <p className="truncate text-[10px] text-[#6C7A78]">Tratamento feito</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Resumo Geral do Plano Clínico */}
      <Card>
        <CardHeader>
          <CardTitle>Resumo do Plano Clínico ({records.length})</CardTitle>
          <CardDescription>
            {records.length === 0
              ? 'Clique em qualquer dente acima para iniciar o mapeamento clínico deste paciente.'
              : `Todas as sinalizações registradas na arcada de ${patientName}. Clique no dente para abrir a janela individual.`}
          </CardDescription>
        </CardHeader>
        {records.length > 0 && (
          <CardContent>
            <div className="divide-y divide-[#D5E0DE]">
              {records.map((rec) => {
                const stMeta = STATUS_META[rec.status]
                const condLabel = getConditionDisplayLabel(
                  rec.condition,
                  rec.region,
                )
                return (
                  <div
                    key={rec.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openToothModal(rec.tooth_number, rec.region)
                          }
                          className="rounded-full bg-[#112A34] px-2.5 py-0.5 text-xs font-bold tabular-nums text-white hover:bg-[#1E7569] cursor-pointer"
                        >
                          Dente {rec.tooth_number}
                        </button>
                        <Badge
                          variant={
                            rec.condition === 'absent'
                              ? 'slate'
                              : stMeta.badgeVariant
                          }
                        >
                          {rec.condition === 'absent'
                            ? 'Ausente'
                            : stMeta.label}
                        </Badge>
                        <span className="text-xs font-bold text-[#112A34]">
                          {condLabel}
                        </span>
                        <span className="text-xs text-[#6C7A78]">
                          • {REGION_LABELS[rec.region]}
                        </span>
                      </div>
                      {rec.notes && (
                        <p className="text-xs text-[#6C7A78]">{rec.notes}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {rec.condition !== 'absent' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={
                            isWriteLocked || toggleStatusMutation.isPending
                          }
                          onClick={() => toggleStatusMutation.mutate(rec)}
                        >
                          {rec.status === 'planned'
                            ? 'Marcar como feito'
                            : 'Voltar p/ a fazer'}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isWriteLocked || deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(rec.id)}
                        >
                          Restaurar dente
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        )}
      </Card>

      {/* Pop-up Individual Ampliado do Dente */}
      {modalTooth !== null && (
        <OdontogramToothModal
          isOpen={modalTooth !== null}
          toothNumber={modalTooth}
          initialRegion={modalInitialRegion}
          records={recordsByTooth.get(modalTooth) ?? []}
          isWriteLocked={isWriteLocked}
          migrationPending={migrationPending}
          isSaving={createBatchMutation.isPending}
          isTogglingAbsent={toggleAbsentMutation.isPending}
          isUpdatingStatus={toggleStatusMutation.isPending}
          isDeleting={deleteMutation.isPending}
          onClose={() => setModalTooth(null)}
          onSaveRecords={async (payload) => {
            await createBatchMutation.mutateAsync(payload)
          }}
          onToggleAbsent={(toothNumber, existingAbsentRecord) =>
            toggleAbsentMutation.mutate({ toothNumber, existingAbsentRecord })
          }
          onToggleStatus={(rec) => toggleStatusMutation.mutate(rec)}
          onDeleteRecord={(recordId) => deleteMutation.mutate(recordId)}
        />
      )}
    </div>
  )
}
