import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Save } from 'lucide-react'
import { formatDateTimeBR } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { PatientAnamnesis } from '@/types/database'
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
import { Switch } from '@/components/ui/Switch'
import { Textarea } from '@/components/ui/Textarea'

interface AnamnesisTabProps {
  patientId: string
  clinicId: string
  userId: string
}

interface AnamnesisDraft {
  has_allergies: boolean
  allergies_details: string
  uses_medications: boolean
  medications_details: string
  has_chronic_disease: boolean
  chronic_disease_details: string
  is_pregnant_or_lactating: boolean
  has_bleeding_disorder: boolean
  is_smoker: boolean
  previous_dental_issues: string
  general_observations: string
}

const emptyDraft: AnamnesisDraft = {
  has_allergies: false,
  allergies_details: '',
  uses_medications: false,
  medications_details: '',
  has_chronic_disease: false,
  chronic_disease_details: '',
  is_pregnant_or_lactating: false,
  has_bleeding_disorder: false,
  is_smoker: false,
  previous_dental_issues: '',
  general_observations: '',
}

export function AnamnesisTab({
  patientId,
  clinicId,
  userId,
}: AnamnesisTabProps) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<AnamnesisDraft>(emptyDraft)
  const [savedNotice, setSavedNotice] = useState(false)

  const { data: anamnesis, isLoading, error } = useQuery({
    queryKey: ['patient-anamnesis', patientId],
    enabled: Boolean(supabase && patientId),
    queryFn: async () => {
      if (!supabase) return null
      const { data, error: queryErr } = await supabase
        .from('patient_anamneses')
        .select('*')
        .eq('patient_id', patientId)
        .maybeSingle<PatientAnamnesis>()

      if (queryErr) throw queryErr
      return data
    },
  })

  useEffect(() => {
    if (!anamnesis) {
      setDraft(emptyDraft)
      return
    }
    setDraft({
      has_allergies: anamnesis.has_allergies,
      allergies_details: anamnesis.allergies_details ?? '',
      uses_medications: anamnesis.uses_medications,
      medications_details: anamnesis.medications_details ?? '',
      has_chronic_disease: anamnesis.has_chronic_disease,
      chronic_disease_details: anamnesis.chronic_disease_details ?? '',
      is_pregnant_or_lactating: anamnesis.is_pregnant_or_lactating,
      has_bleeding_disorder: anamnesis.has_bleeding_disorder,
      is_smoker: anamnesis.is_smoker,
      previous_dental_issues: anamnesis.previous_dental_issues ?? '',
      general_observations: anamnesis.general_observations ?? '',
    })
  }, [anamnesis])

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase não configurado.')

      const { error: upsertErr } = await supabase
        .from('patient_anamneses')
        .upsert(
          {
            clinic_id: clinicId,
            patient_id: patientId,
            has_allergies: draft.has_allergies,
            allergies_details: draft.has_allergies
              ? draft.allergies_details.trim() || null
              : null,
            uses_medications: draft.uses_medications,
            medications_details: draft.uses_medications
              ? draft.medications_details.trim() || null
              : null,
            has_chronic_disease: draft.has_chronic_disease,
            chronic_disease_details: draft.has_chronic_disease
              ? draft.chronic_disease_details.trim() || null
              : null,
            is_pregnant_or_lactating: draft.is_pregnant_or_lactating,
            has_bleeding_disorder: draft.has_bleeding_disorder,
            is_smoker: draft.is_smoker,
            previous_dental_issues: draft.previous_dental_issues.trim() || null,
            general_observations: draft.general_observations.trim() || null,
            updated_by: userId,
          },
          { onConflict: 'patient_id' },
        )

      if (upsertErr) throw upsertErr
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['patient-anamnesis', patientId],
      })
      setSavedNotice(true)
    },
  })

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-ink-muted">
          Carregando ficha de anamnese...
        </CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-[#A23B3B]">
          Não foi possível carregar a anamnese. Verifique se o SQL da Etapa 2 foi aplicado.
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Ficha de Anamnese</CardTitle>
            <CardDescription>
              Informações clínicas confidenciais (acesso exclusivo de Dentistas e Administradores).
            </CardDescription>
          </div>
          {anamnesis?.updated_at && (
            <span className="text-xs text-ink-muted">
              Atualizado em: {formatDateTimeBR(anamnesis.updated_at)}
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setSavedNotice(false)
            saveMutation.mutate()
          }}
          className="space-y-5"
        >
          {/* Alergias */}
          <div
            className={
              draft.has_allergies
                ? 'rounded-2xl border border-[#F0CACA] bg-[#FDF0F0]/75 p-4 space-y-3'
                : 'rounded-2xl border border-sand-soft bg-ivory/60 p-4 space-y-3'
            }
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {draft.has_allergies && (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#C04848]" />
                )}
                <div>
                  <p className="text-sm font-semibold text-ink">
                    Possui alergias?
                  </p>
                  <p className="text-xs text-ink-muted">
                    Anestésicos, antibióticos, látex, anti-inflamatórios etc.
                  </p>
                </div>
              </div>
              <Switch
                checked={draft.has_allergies}
                onCheckedChange={(v) => setDraft({ ...draft, has_allergies: v })}
                label="Possui alergias?"
              />
            </div>

            {draft.has_allergies && (
              <div className="space-y-1.5">
                <Label htmlFor="allergies-details">Quais alergias?</Label>
                <Textarea
                  id="allergies-details"
                  rows={2}
                  placeholder="Descreva as substâncias e reações relatadas..."
                  value={draft.allergies_details}
                  onChange={(e) =>
                    setDraft({ ...draft, allergies_details: e.target.value })
                  }
                />
              </div>
            )}
          </div>

          {/* Medicamentos em uso */}
          <div className="rounded-2xl border border-sand-soft bg-ivory/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-ink">
                  Faz uso contínuo de medicamentos?
                </p>
                <p className="text-xs text-ink-muted">
                  Anticoagulantes, anti-hipertensivos, bifosfonatos, insulina etc.
                </p>
              </div>
              <Switch
                checked={draft.uses_medications}
                onCheckedChange={(v) =>
                  setDraft({ ...draft, uses_medications: v })
                }
                label="Faz uso contínuo de medicamentos?"
              />
            </div>

            {draft.uses_medications && (
              <div className="space-y-1.5">
                <Label htmlFor="medications-details">Quais medicamentos?</Label>
                <Textarea
                  id="medications-details"
                  rows={2}
                  placeholder="Informe nomes e dosagens aproximadas..."
                  value={draft.medications_details}
                  onChange={(e) =>
                    setDraft({ ...draft, medications_details: e.target.value })
                  }
                />
              </div>
            )}
          </div>

          {/* Doenças crônicas / sistêmicas */}
          <div className="rounded-2xl border border-sand-soft bg-ivory/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-ink">
                  Possui doença crônica ou condição sistêmica?
                </p>
                <p className="text-xs text-ink-muted">
                  Diabetes, hipertensão, cardiopatia, hepatite, asma etc.
                </p>
              </div>
              <Switch
                checked={draft.has_chronic_disease}
                onCheckedChange={(v) =>
                  setDraft({ ...draft, has_chronic_disease: v })
                }
                label="Possui doença crônica ou condição sistêmica?"
              />
            </div>

            {draft.has_chronic_disease && (
              <div className="space-y-1.5">
                <Label htmlFor="chronic-details">Quais condições?</Label>
                <Textarea
                  id="chronic-details"
                  rows={2}
                  placeholder="Detalhe a condição e se está controlada..."
                  value={draft.chronic_disease_details}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      chronic_disease_details: e.target.value,
                    })
                  }
                />
              </div>
            )}
          </div>

          {/* Sinais rápidos */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-sand-soft bg-ivory/40 p-3.5 text-sm">
              <span className="font-medium text-ink">Gestante / Lactante</span>
              <Switch
                checked={draft.is_pregnant_or_lactating}
                onCheckedChange={(v) =>
                  setDraft({ ...draft, is_pregnant_or_lactating: v })
                }
                label="Gestante ou lactante"
              />
            </div>

            <div className="flex items-center justify-between gap-2 rounded-2xl border border-sand-soft bg-ivory/40 p-3.5 text-sm">
              <span className="font-medium text-ink">Sangramento excessivo</span>
              <Switch
                checked={draft.has_bleeding_disorder}
                onCheckedChange={(v) =>
                  setDraft({ ...draft, has_bleeding_disorder: v })
                }
                label="Sangramento excessivo"
              />
            </div>

            <div className="flex items-center justify-between gap-2 rounded-2xl border border-sand-soft bg-ivory/40 p-3.5 text-sm">
              <span className="font-medium text-ink">Fumante</span>
              <Switch
                checked={draft.is_smoker}
                onCheckedChange={(v) => setDraft({ ...draft, is_smoker: v })}
                label="Fumante"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prev-dental">
                Histórico odontológico / reações à anestesia
              </Label>
              <Textarea
                id="prev-dental"
                rows={3}
                placeholder="Ex.: Desmaio em anestesia anterior, sensibilidade..."
                value={draft.previous_dental_issues}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    previous_dental_issues: e.target.value,
                  })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="general-obs">Observações clínicas gerais</Label>
              <Textarea
                id="general-obs"
                rows={3}
                placeholder="Pressão arterial aferida, observações do exame clínico..."
                value={draft.general_observations}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    general_observations: e.target.value,
                  })
                }
              />
            </div>
          </div>

          {saveMutation.error && (
            <NoticeBanner
              tone="danger"
              title="Erro ao salvar anamnese"
              description={(saveMutation.error as Error).message}
            />
          )}

          {savedNotice && (
            <NoticeBanner
              tone="success"
              title="Tudo certo!"
              description="Ficha de anamnese atualizada com sucesso."
              onDismiss={() => setSavedNotice(false)}
            />
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={saveMutation.isPending}>
              <Save className="h-4 w-4" />
              {saveMutation.isPending ? 'Salvando...' : 'Salvar anamnese'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
