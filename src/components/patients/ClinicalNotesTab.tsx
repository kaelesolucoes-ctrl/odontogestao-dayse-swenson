import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, Lock, Plus } from 'lucide-react'
import { formatDateTimeBR } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type {
  ClinicalNoteWithDentist,
  Profile,
  UserRole,
} from '@/types/database'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { NoticeBanner } from '@/components/ui/NoticeBanner'
import { Switch } from '@/components/ui/Switch'
import { Textarea } from '@/components/ui/Textarea'

interface ClinicalNotesTabProps {
  patientId: string
  clinicId: string
  userId: string
  userRole: UserRole
}

function getLocalDateTimeDefault(): string {
  const now = new Date()
  const offsetMs = now.getTimezoneOffset() * 60_000
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16)
}

const noteSchema = z.object({
  procedure_title: z
    .string()
    .trim()
    .min(2, 'Informe o procedimento ou título da evolução.'),
  tooth_region: z.string(),
  performed_at: z.string().min(1, 'Informe a data e hora do atendimento.'),
  dentist_id: z.string().min(1, 'Selecione o profissional responsável.'),
  description: z
    .string()
    .trim()
    .min(5, 'Descreva o atendimento (mínimo 5 caracteres).'),
  is_addendum: z.boolean(),
})

type NoteFormValues = z.infer<typeof noteSchema>

export function ClinicalNotesTab({
  patientId,
  clinicId,
  userId,
  userRole,
}: ClinicalNotesTabProps) {
  const queryClient = useQueryClient()
  const [savedNotice, setSavedNotice] = useState(false)

  const {
    data: notes = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['clinical-notes', patientId],
    enabled: Boolean(supabase && patientId),
    queryFn: async () => {
      if (!supabase) return []
      const { data, error: queryErr } = await supabase
        .from('clinical_notes')
        .select('*, dentist:dentist_id(id, full_name, cro)')
        .eq('patient_id', patientId)
        .order('performed_at', { ascending: false })

      if (queryErr) throw queryErr
      return (data ?? []) as ClinicalNoteWithDentist[]
    },
  })

  const { data: professionals = [] } = useQuery({
    queryKey: ['clinical-professionals', clinicId],
    enabled: Boolean(supabase && clinicId && userRole === 'admin'),
    queryFn: async () => {
      if (!supabase) return []
      const { data, error: profErr } = await supabase
        .from('profiles')
        .select('id, full_name, role, cro')
        .eq('clinic_id', clinicId)
        .in('role', ['dentist', 'admin'])
        .eq('is_active', true)
        .order('full_name', { ascending: true })

      if (profErr) throw profErr
      return (data ?? []) as Pick<Profile, 'id' | 'full_name' | 'role' | 'cro'>[]
    },
  })

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<NoteFormValues>({
    resolver: zodResolver(noteSchema),
    defaultValues: {
      procedure_title: '',
      tooth_region: '',
      performed_at: getLocalDateTimeDefault(),
      dentist_id: userId,
      description: '',
      is_addendum: false,
    },
  })

  const isAddendum = watch('is_addendum')

  const createNoteMutation = useMutation({
    mutationFn: async (values: NoteFormValues) => {
      if (!supabase) throw new Error('Supabase não configurado.')

      const performedDate = new Date(values.performed_at)
      if (Number.isNaN(performedDate.getTime())) {
        throw new Error('Data/hora do atendimento inválida.')
      }

      const { error: insertErr } = await supabase.from('clinical_notes').insert({
        clinic_id: clinicId,
        patient_id: patientId,
        dentist_id: userRole === 'admin' ? values.dentist_id : userId,
        procedure_title: values.procedure_title.trim(),
        tooth_region: values.tooth_region.trim() || null,
        description: values.description.trim(),
        is_addendum: values.is_addendum,
        performed_at: performedDate.toISOString(),
        created_by: userId,
      })

      if (insertErr) throw insertErr
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['clinical-notes', patientId],
      })
      reset({
        procedure_title: '',
        tooth_region: '',
        performed_at: getLocalDateTimeDefault(),
        dentist_id: userId,
        description: '',
        is_addendum: false,
      })
      setSavedNotice(true)
    },
  })

  return (
    <div className="space-y-6">
      {/* Formulário para registrar nova evolução */}
      <Card>
        <CardHeader>
          <CardTitle>Registrar evolução clínica</CardTitle>
          <CardDescription>
            Documente o atendimento realizado, materiais aplicados e orientações ao paciente.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-2xl border border-sand-soft bg-ivory/70 p-3.5 text-xs text-ink-muted">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-sage-700" />
            <span>
              Por segurança clínica e conformidade legal, evoluções salvas{' '}
              <strong className="text-ink">não podem ser editadas ou apagadas</strong>. Se precisar corrigir uma informação anterior, ative a opção de <strong className="text-ink">Adendo</strong> em um novo registro.
            </span>
          </div>

          <form
            onSubmit={handleSubmit((values) => {
              setSavedNotice(false)
              createNoteMutation.mutate(values)
            })}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="note-title">Procedimento / Assunto *</Label>
                <Input
                  id="note-title"
                  placeholder="Ex.: Restauração em resina, Profilaxia, Avaliação"
                  {...register('procedure_title')}
                />
                {errors.procedure_title && (
                  <p className="text-xs text-[#A23B3B]">
                    {errors.procedure_title.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="note-tooth">Dente ou região (opcional)</Label>
                <Input
                  id="note-tooth"
                  placeholder="Ex.: Dente 16 (MOD), Arcada superior"
                  {...register('tooth_region')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="note-performed-at">Data e hora *</Label>
                <Input
                  id="note-performed-at"
                  type="datetime-local"
                  {...register('performed_at')}
                />
                {errors.performed_at && (
                  <p className="text-xs text-[#A23B3B]">
                    {errors.performed_at.message}
                  </p>
                )}
              </div>

              {userRole === 'admin' && professionals.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="note-dentist">Profissional responsável</Label>
                  <select
                    id="note-dentist"
                    {...register('dentist_id')}
                    className="flex h-10 w-full rounded-xl border border-sand/80 bg-ivory-surface px-3.5 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500/40"
                  >
                    {professionals.map((prof) => (
                      <option key={prof.id} value={prof.id}>
                        {prof.full_name}
                        {prof.cro ? ` (${prof.cro})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="note-description">Descrição clínica *</Label>
                <Textarea
                  id="note-description"
                  rows={4}
                  placeholder="Descreva os achados clínicos, anestesia utilizada, técnica, medicação prescrita e próximos passos..."
                  {...register('description')}
                />
                {errors.description && (
                  <p className="text-xs text-[#A23B3B]">
                    {errors.description.message}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-sand-soft bg-ivory/50 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-ink">
                  Marcar como Adendo / Retificação
                </p>
                <p className="text-xs text-ink-muted">
                  Use para complementar ou retificar uma evolução anterior.
                </p>
              </div>
              <Switch
                checked={isAddendum}
                onCheckedChange={(v) => setValue('is_addendum', v)}
                label="Marcar como Adendo"
              />
            </div>

            {createNoteMutation.error && (
              <NoticeBanner
                tone="danger"
                title="Erro ao registrar"
                description={(createNoteMutation.error as Error).message}
              />
            )}

            {savedNotice && (
              <NoticeBanner
                tone="success"
                title="Evolução registrada!"
                description="O registro clínico foi salvo no prontuário do paciente."
                onDismiss={() => setSavedNotice(false)}
              />
            )}

            <div className="flex justify-end">
              <Button type="submit" disabled={createNoteMutation.isPending}>
                <Plus className="h-4 w-4" />
                {createNoteMutation.isPending
                  ? 'Registrando...'
                  : 'Registrar evolução'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Linha do tempo de evoluções */}
      <Card>
        <CardHeader>
          <CardTitle>Histórico de evoluções ({notes.length})</CardTitle>
          <CardDescription>
            Ordem cronológica do atendimento mais recente para o mais antigo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="py-6 text-center text-sm text-ink-muted">
              Carregando histórico clínico...
            </p>
          ) : error ? (
            <p className="py-6 text-center text-sm text-[#A23B3B]">
              Erro ao carregar evoluções clínicas. Verifique se o SQL da Etapa 2 foi aplicado.
            </p>
          ) : notes.length === 0 ? (
            <div className="py-10 text-center text-sm text-ink-muted space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ivory text-sage-600">
                <FileText className="h-5 w-5" />
              </div>
              <p>Nenhuma evolução clínica registrada para este paciente ainda.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {notes.map((note) => (
                <article
                  key={note.id}
                  className="rounded-2xl border border-sand-soft bg-ivory/50 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-ink">
                        {note.procedure_title}
                      </h3>
                      {note.tooth_region && (
                        <Badge variant="sage">{note.tooth_region}</Badge>
                      )}
                      {note.is_addendum && (
                        <Badge variant="amber">Adendo</Badge>
                      )}
                    </div>
                    <time className="text-xs font-medium text-ink-muted">
                      {formatDateTimeBR(note.performed_at)}
                    </time>
                  </div>

                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
                    {note.description}
                  </p>

                  <p className="pt-1 text-xs text-ink-muted">
                    Registrado por{' '}
                    <strong className="font-medium text-ink">
                      {note.dentist?.full_name ?? 'Profissional'}
                    </strong>
                    {note.dentist?.cro ? ` • ${note.dentist.cro}` : ''}
                  </p>
                </article>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
