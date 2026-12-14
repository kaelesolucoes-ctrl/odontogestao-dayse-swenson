import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, MessageCircle, UserPlus, Users } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useOfflineSync } from '@/contexts/OfflineSyncContext'
import { useSubscription } from '@/contexts/SubscriptionContext'
import {
  calculateAge,
  formatCpf,
  formatPhone,
  onlyDigits,
} from '@/lib/format'
import {
  getPatientsCache,
  savePatientsCache,
  upsertCachedPatient,
} from '@/lib/offlineDb'
import { supabase } from '@/lib/supabase'
import { buildWhatsAppUrl, WHATSAPP_PATIENT_TEMPLATES } from '@/lib/whatsapp'
import type { Patient } from '@/types/database'
import {
  PatientForm,
  type PatientFormPayload,
} from '@/components/patients/PatientForm'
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
import { SearchInput } from '@/components/ui/SearchInput'
import { Switch } from '@/components/ui/Switch'

export function PatientsPage() {
  const { clinic, profile } = useAuth()
  const { isWriteLocked } = useSubscription()
  const { isOnline, enqueueAction } = useOfflineSync()
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [createdPatient, setCreatedPatient] = useState<Patient | null>(null)
  const [createdOffline, setCreatedOffline] = useState(false)

  const {
    data: patients = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['patients', clinic?.id],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      if (!navigator.onLine) {
        return getPatientsCache(clinic.id)
      }
      try {
        const { data, error: queryErr } = await supabase
          .from('patients')
          .select('*')
          .eq('clinic_id', clinic.id)
          .order('full_name', { ascending: true })

        if (queryErr) throw queryErr
        const rows = (data ?? []) as Patient[]
        await savePatientsCache(clinic.id, rows)
        return rows
      } catch (err) {
        if (!navigator.onLine) {
          return getPatientsCache(clinic.id)
        }
        throw err
      }
    },
  })

  const createPatientMutation = useMutation({
    mutationFn: async (payload: PatientFormPayload) => {
      if (!supabase || !clinic?.id || !profile?.id) {
        throw new Error('Sessão da clínica não carregada.')
      }

      if (!navigator.onLine) {
        const id = crypto.randomUUID()
        const now = new Date().toISOString()
        const localPatient: Patient = {
          id,
          clinic_id: clinic.id,
          created_by: profile.id,
          is_active: true,
          created_at: now,
          updated_at: now,
          ...payload,
        }
        await upsertCachedPatient(localPatient)
        await enqueueAction({
          type: 'create_patient',
          label: `Novo paciente: ${payload.full_name}`,
          payload: {
            id,
            clinic_id: clinic.id,
            created_by: profile.id,
            ...payload,
          },
        })
        setCreatedOffline(true)
        return localPatient
      }

      setCreatedOffline(false)
      const { data, error: insertErr } = await supabase
        .from('patients')
        .insert({
          clinic_id: clinic.id,
          created_by: profile.id,
          ...payload,
        })
        .select('*')
        .single<Patient>()

      if (insertErr) {
        if (insertErr.code === '23505') {
          throw new Error(
            'Já existe um paciente cadastrado com este CPF nesta clínica.',
          )
        }
        throw insertErr
      }

      await upsertCachedPatient(data)
      return data
    },
    onSuccess: async (newPatient) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['patients', clinic?.id] }),
        queryClient.invalidateQueries({
          queryKey: ['agenda-patients', clinic?.id],
        }),
      ])
      setCreateError(null)
      setIsCreating(false)
      setCreatedPatient(newPatient)
    },
    onError: (err) => {
      setCreateError((err as Error).message)
    },
  })

  const filteredPatients = useMemo(() => {
    const term = search.trim().toLowerCase()
    const termDigits = onlyDigits(search)

    return patients.filter((patient) => {
      if (!showArchived && !patient.is_active) return false
      if (!term) return true

      if (patient.full_name.toLowerCase().includes(term)) return true
      if (termDigits) {
        if (patient.cpf && onlyDigits(patient.cpf).includes(termDigits)) {
          return true
        }
        if (onlyDigits(patient.phone).includes(termDigits)) return true
      }
      return false
    })
  }, [patients, search, showArchived])

  const activeCount = useMemo(
    () => patients.filter((p) => p.is_active).length,
    [patients],
  )

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
            Prontuário & Cadastro
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#112A34]">
            Pacientes
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {activeCount}{' '}
            {activeCount === 1 ? 'paciente ativo' : 'pacientes ativos'} na clínica.
          </p>
        </div>

        <Button
          disabled={isWriteLocked}
          onClick={() => {
            setCreateError(null)
            setCreatedPatient(null)
            setIsCreating((prev) => !prev)
          }}
        >
          <UserPlus className="h-4 w-4" />
          {isCreating ? 'Fechar formulário' : 'Novo paciente'}
        </Button>
      </div>

      {createdPatient && (
        <NoticeBanner
          tone="success"
          title={`Paciente ${createdPatient.full_name} cadastrado!`}
          description={
            createdOffline
              ? 'Salvo localmente neste computador (será sincronizado quando a internet voltar).'
              : 'Já está disponível para agendamentos, anamnese e cobranças.'
          }
          onDismiss={() => setCreatedPatient(null)}
          action={
            isOnline && !createdOffline ? (
              <Link to={`/pacientes/${createdPatient.id}`}>
                <Button size="sm">
                  Abrir ficha
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : undefined
          }
        />
      )}

      {/* Formulário de novo paciente */}
      {isCreating && (
        <Card className="border-moss">
          <CardHeader>
            <CardTitle>Cadastrar novo paciente</CardTitle>
            <CardDescription>
              Preencha os dados básicos. Consultas, anamnese e débitos ficam reunidos dentro da ficha do paciente.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PatientForm
              submitLabel="Cadastrar paciente"
              externalError={createError}
              onCancel={() => {
                setIsCreating(false)
                setCreateError(null)
              }}
              onSubmit={async (payload) => {
                setCreateError(null)
                await createPatientMutation.mutateAsync(payload)
              }}
            />
          </CardContent>
        </Card>
      )}

      {/* Busca estilo Calm Kit */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome, CPF ou telefone..."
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

      {/* Lista de pacientes */}
      <Card>
        <CardContent className="pt-6">
          {isLoading ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              Carregando pacientes...
            </p>
          ) : error ? (
            <p className="py-10 text-center text-sm text-[#A23B3B]">
              Erro ao carregar pacientes. Verifique se o SQL da Etapa 2 foi executado no Supabase.
            </p>
          ) : filteredPatients.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ivory text-sage-600">
                <Users className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-ink">
                {patients.length === 0
                  ? 'Nenhum paciente cadastrado ainda.'
                  : 'Nenhum paciente encontrado para essa busca.'}
              </p>
              {patients.length === 0 && (
                <p className="text-xs text-ink-muted">
                  Clique em &ldquo;Novo paciente&rdquo; acima para começar.
                </p>
              )}
            </div>
          ) : (
            <>
              {/* Tabela Desktop */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-sand-soft text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                      <th className="pb-3 pr-4">Paciente</th>
                      <th className="pb-3 pr-4">Telefone</th>
                      <th className="pb-3 pr-4">CPF</th>
                      <th className="pb-3 pr-4">Idade</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-soft/70">
                    {filteredPatients.map((patient) => {
                      const age = calculateAge(patient.birth_date)
                      const greetingUrl = buildWhatsAppUrl(
                        patient.phone,
                        WHATSAPP_PATIENT_TEMPLATES[0].buildMessage(
                          patient.full_name,
                          clinic?.name ?? 'nossa clínica',
                        ),
                      )

                      return (
                        <tr
                          key={patient.id}
                          className="transition-colors hover:bg-ivory/60"
                        >
                          <td className="py-3.5 pr-4 font-semibold text-ink">
                            <Link
                              to={`/pacientes/${patient.id}`}
                              className="hover:text-sage-700 hover:underline"
                            >
                              {patient.full_name}
                            </Link>
                          </td>
                          <td className="py-3.5 pr-4 text-ink-muted">
                            {formatPhone(patient.phone)}
                          </td>
                          <td className="py-3.5 pr-4 tabular-nums text-ink-muted">
                            {formatCpf(patient.cpf)}
                          </td>
                          <td className="py-3.5 pr-4 text-ink-muted">
                            {age !== null ? `${age} anos` : '—'}
                          </td>
                          <td className="py-3.5 pr-4">
                            <Badge variant={patient.is_active ? 'sage' : 'slate'}>
                              {patient.is_active ? 'Ativo' : 'Arquivado'}
                            </Badge>
                          </td>
                          <td className="py-3.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              {greetingUrl && (
                                <a
                                  href={greetingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Abrir WhatsApp"
                                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-moss bg-mist/80 px-3 text-xs font-medium text-[#1E7569] hover:bg-mist"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                  WhatsApp
                                </a>
                              )}
                              <Link to={`/pacientes/${patient.id}`}>
                                <Button size="sm" variant="outline">
                                  Abrir ficha
                                </Button>
                              </Link>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Cards Mobile */}
              <div className="space-y-3 md:hidden">
                {filteredPatients.map((patient) => {
                  const age = calculateAge(patient.birth_date)
                  const greetingUrl = buildWhatsAppUrl(
                    patient.phone,
                    WHATSAPP_PATIENT_TEMPLATES[0].buildMessage(
                      patient.full_name,
                      clinic?.name ?? 'nossa clínica',
                    ),
                  )

                  return (
                    <div
                      key={patient.id}
                      className="rounded-2xl border border-sand-soft bg-ivory/40 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            to={`/pacientes/${patient.id}`}
                            className="font-semibold text-ink hover:text-sage-700"
                          >
                            {patient.full_name}
                          </Link>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {formatPhone(patient.phone)}
                            {age !== null ? ` • ${age} anos` : ''}
                          </p>
                          {patient.cpf && (
                            <p className="text-xs text-ink-muted/80">
                              CPF: {formatCpf(patient.cpf)}
                            </p>
                          )}
                        </div>
                        <Badge variant={patient.is_active ? 'sage' : 'slate'}>
                          {patient.is_active ? 'Ativo' : 'Arquivado'}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2">
                        {greetingUrl && (
                          <a
                            href={greetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full border border-moss bg-mist/80 px-3 text-xs font-medium text-[#1E7569]"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WhatsApp
                          </a>
                        )}
                        <Link to={`/pacientes/${patient.id}`} className="flex-1">
                          <Button size="sm" variant="outline" className="w-full h-9">
                            Abrir ficha
                          </Button>
                        </Link>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
