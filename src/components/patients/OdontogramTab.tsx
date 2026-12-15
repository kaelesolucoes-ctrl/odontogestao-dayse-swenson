import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  Clock,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/contexts/SubscriptionContext'
import { cn } from '@/lib/cn'
import { formatDateTimeBR } from '@/lib/format'
import {
  CONDITION_META,
  getToothName,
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
import { Label } from '@/components/ui/Label'
import { NoticeBanner } from '@/components/ui/NoticeBanner'
import { Textarea } from '@/components/ui/Textarea'

interface OdontogramTabProps {
  patientId: string
  patientName: string
}

const REGION_OPTIONS: OdontogramRegion[] = [
  'root',
  'crown',
  'occlusal',
  'vestibular',
  'lingual',
  'mesial',
  'distal',
  'whole',
]

const CONDITION_OPTIONS: OdontogramCondition[] = [
  'caries',
  'endodontics',
  'lesion',
  'fracture',
  'restoration',
  'prosthesis',
  'implant',
  'extraction',
  'absent',
  'observation',
]

export function OdontogramTab({ patientId, patientName }: OdontogramTabProps) {
  const { clinic, profile, user } = useAuth()
  const { isWriteLocked } = useSubscription()
  const queryClient = useQueryClient()

  const [selectedTooth, setSelectedTooth] = useState<number>(11)
  const [selectedRegion, setSelectedRegion] =
    useState<OdontogramRegion>('crown')
  const [selectedCondition, setSelectedCondition] =
    useState<OdontogramCondition>('caries')
  const [selectedStatus, setSelectedStatus] =
    useState<OdontogramStatus>('planned')
  const [notes, setNotes] = useState('')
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

  const selectedToothRecords = recordsByTooth.get(selectedTooth) ?? []
  const plannedCount = records.filter((r) => r.status === 'planned').length
  const completedCount = records.filter((r) => r.status === 'completed').length

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!supabase || !clinic?.id || !user?.id) {
        throw new Error('Sessão inválida.')
      }
      const { error: insertErr } = await supabase
        .from('patient_odontogram_records')
        .insert({
          clinic_id: clinic.id,
          patient_id: patientId,
          tooth_number: selectedTooth,
          region: selectedRegion,
          condition: selectedCondition,
          status: selectedStatus,
          notes: notes.trim() || null,
          dentist_id: profile?.id ?? null,
          created_by: user.id,
        })
      if (insertErr) throw insertErr
    },
    onSuccess: async () => {
      setNotes('')
      setActionError(null)
      setFeedback(
        `Marcação salva no dente ${selectedTooth} (${REGION_LABELS[selectedRegion]}).`,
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

  const handleSelectToothRegion = (
    toothNumber: number,
    region: OdontogramRegion,
  ) => {
    setSelectedTooth(toothNumber)
    setSelectedRegion(region)
    setFeedback(null)
  }

  const handleSelectCondition = (cond: OdontogramCondition) => {
    setSelectedCondition(cond)
    // Se estiver em "whole", sugere automaticamente a região anatômica mais comum da condição
    if (selectedRegion === 'whole') {
      setSelectedRegion(CONDITION_META[cond].defaultRegion)
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (isWriteLocked) return
    createMutation.mutate()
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

      {/* Arcada Anatômica Interativa */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Odontograma Anatômico — {patientName}</CardTitle>
              <CardDescription>
                Clique diretamente na <strong>Raiz</strong>, <strong>Coroa</strong> ou nas <strong>5 faces (vista de cima)</strong> de qualquer dente para sinalizar problemas, traumas ou tratamentos realizados.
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
                          isSelected={selectedTooth === num}
                          selectedRegion={
                            selectedTooth === num ? selectedRegion : null
                          }
                          onSelect={handleSelectToothRegion}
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
                          isSelected={selectedTooth === num}
                          selectedRegion={
                            selectedTooth === num ? selectedRegion : null
                          }
                          onSelect={handleSelectToothRegion}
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
                          isSelected={selectedTooth === num}
                          selectedRegion={
                            selectedTooth === num ? selectedRegion : null
                          }
                          onSelect={handleSelectToothRegion}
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
                          isSelected={selectedTooth === num}
                          selectedRegion={
                            selectedTooth === num ? selectedRegion : null
                          }
                          onSelect={handleSelectToothRegion}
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

          {/* Legenda Rápida */}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#D5E0DE] pt-4 text-xs text-[#6C7A78]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D64545]" />
              Problema / A fazer
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" />
              Fratura / Restauração pendente
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#259688]" />
              Tratamento já realizado
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#6C7A78]" />
              Dente ausente / extraído
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Painel do Dente Selecionado + Histórico do Dente */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#259688]">
                  Dente selecionado
                </p>
                <CardTitle className="mt-0.5">
                  Dente {selectedTooth} — {getToothName(selectedTooth)}
                </CardTitle>
              </div>
              <Badge variant="petrol">{REGION_LABELS[selectedRegion]}</Badge>
            </div>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Seleção da Região Anatômica */}
              <div className="space-y-2">
                <Label>1. Onde está o problema / procedimento?</Label>
                <div className="flex flex-wrap gap-1.5">
                  {REGION_OPTIONS.map((reg) => (
                    <button
                      key={reg}
                      type="button"
                      onClick={() => setSelectedRegion(reg)}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                        selectedRegion === reg
                          ? 'border-[#112A34] bg-[#112A34] text-white'
                          : 'border-[#D5E0DE] bg-white text-[#112A34] hover:bg-[#EBF3F1]',
                      )}
                    >
                      {REGION_LABELS[reg]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Seleção da Condição / Trauma */}
              <div className="space-y-2">
                <Label>2. Condição, trauma ou procedimento</Label>
                <div className="flex flex-wrap gap-1.5">
                  {CONDITION_OPTIONS.map((cond) => {
                    const meta = CONDITION_META[cond]
                    return (
                      <button
                        key={cond}
                        type="button"
                        onClick={() => handleSelectCondition(cond)}
                        className={cn(
                          'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                          selectedCondition === cond
                            ? 'border-[#259688] bg-[#259688] text-white'
                            : 'border-[#D5E0DE] bg-white text-[#112A34] hover:bg-[#EBF3F1]',
                        )}
                      >
                        {meta.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Status: A fazer vs Já realizado */}
              <div className="space-y-2">
                <Label>3. Situação</Label>
                <div className="grid grid-cols-2 gap-2.5 max-w-sm">
                  <button
                    type="button"
                    onClick={() => setSelectedStatus('planned')}
                    className={cn(
                      'flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors cursor-pointer',
                      selectedStatus === 'planned'
                        ? 'border-[#C04848] bg-[#FDF0F0] text-[#A23B3B]'
                        : 'border-[#D5E0DE] bg-white text-[#6C7A78] hover:bg-[#EBF3F1]/60',
                    )}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    A fazer (Problema)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedStatus('completed')}
                    className={cn(
                      'flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors cursor-pointer',
                      selectedStatus === 'completed'
                        ? 'border-[#259688] bg-[#EBF3F1] text-[#1E7569]'
                        : 'border-[#D5E0DE] bg-white text-[#6C7A78] hover:bg-[#EBF3F1]/60',
                    )}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Já realizado
                  </button>
                </div>
              </div>

              {/* Observações */}
              <div className="space-y-1.5">
                <Label htmlFor="odontogram-notes">
                  4. Observações (o que deverá ser feito ou o que já foi feito)
                </Label>
                <Textarea
                  id="odontogram-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: Lesão periapical na raiz mesial, planejar retratamento endodôntico em 2 sessões..."
                  disabled={isWriteLocked || migrationPending}
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    isWriteLocked ||
                    migrationPending ||
                    createMutation.isPending
                  }
                >
                  <Plus className="h-4 w-4" />
                  {createMutation.isPending
                    ? 'Salvando...'
                    : `Sinalizar no dente ${selectedTooth}`}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Registros do Dente Selecionado */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Registros do dente {selectedTooth}</CardTitle>
            <CardDescription>
              {selectedToothRecords.length === 0
                ? 'Nenhuma marcação neste dente ainda.'
                : `${selectedToothRecords.length} registro(s) encontrado(s).`}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {selectedToothRecords.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D5E0DE] bg-[#F8FBFA] p-6 text-center text-xs text-[#6C7A78]">
                Selecione a região, condição e observação ao lado para sinalizar este dente.
              </div>
            ) : (
              selectedToothRecords.map((rec) => {
                const condMeta = CONDITION_META[rec.condition]
                const stMeta = STATUS_META[rec.status]
                return (
                  <div
                    key={rec.id}
                    className="rounded-2xl border border-[#D5E0DE] bg-[#F8FBFA] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={stMeta.badgeVariant}>
                          {stMeta.label}
                        </Badge>
                        <span className="text-xs font-bold text-[#112A34]">
                          {condMeta.label}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-[#1E7569]">
                        {REGION_LABELS[rec.region]}
                      </span>
                    </div>

                    {rec.notes && (
                      <p className="text-xs leading-relaxed text-[#112A34]">
                        {rec.notes}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#D5E0DE]/70">
                      <span className="text-[11px] text-[#6C7A78]">
                        {formatDateTimeBR(rec.created_at)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={
                            isWriteLocked || toggleStatusMutation.isPending
                          }
                          onClick={() => toggleStatusMutation.mutate(rec)}
                        >
                          {rec.status === 'planned' ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#259688]" />
                              Concluir
                            </>
                          ) : (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" />
                              Reabrir
                            </>
                          )}
                        </Button>
                        <button
                          type="button"
                          disabled={isWriteLocked || deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(rec.id)}
                          aria-label="Excluir marcação"
                          className="rounded-full p-1.5 text-[#6C7A78] hover:bg-[#FDF0F0] hover:text-[#A23B3B] disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Resumo Geral de Todos os Dentes Sinalizados do Paciente */}
      {records.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Resumo do Plano Clínico ({records.length})</CardTitle>
            <CardDescription>
              Todas as sinalizações registradas na arcada de {patientName}. Clique no dente para editar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-[#D5E0DE]">
              {records.map((rec) => {
                const condMeta = CONDITION_META[rec.condition]
                const stMeta = STATUS_META[rec.status]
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
                            handleSelectToothRegion(rec.tooth_number, rec.region)
                          }
                          className="rounded-full bg-[#112A34] px-2.5 py-0.5 text-xs font-bold tabular-nums text-white hover:bg-[#1E7569] cursor-pointer"
                        >
                          Dente {rec.tooth_number}
                        </button>
                        <Badge variant={stMeta.badgeVariant}>
                          {stMeta.label}
                        </Badge>
                        <span className="text-xs font-bold text-[#112A34]">
                          {condMeta.label}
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
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
