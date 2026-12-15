import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarDays,
  CircleDollarSign,
  ClipboardList,
  FileText,
  Lock,
  MessageCircle,
  User,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { formatCurrencyBRL, getEffectiveStatus } from '@/lib/finance'
import { calculateAge, formatCpf, formatDateBR, formatPhone } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type {
  FinancialTransaction,
  Patient,
  PatientAnamnesis,
} from '@/types/database'
import { AnamnesisTab } from '@/components/patients/AnamnesisTab'
import { ClinicalNotesTab } from '@/components/patients/ClinicalNotesTab'
import { OdontogramTab } from '@/components/patients/OdontogramTab'
import { PatientAppointmentsTab } from '@/components/patients/PatientAppointmentsTab'
import { PatientDebtsTab } from '@/components/patients/PatientDebtsTab'
import {
  PatientForm,
  type PatientFormPayload,
} from '@/components/patients/PatientForm'
import { WhatsAppQuickModal } from '@/components/patients/WhatsAppQuickModal'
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
import { SegmentedTabs, type SegmentedTabItem } from '@/components/ui/SegmentedTabs'

type DetailTab =
  | 'dados'
  | 'consultas'
  | 'odontograma'
  | 'anamnese'
  | 'evolucao'
  | 'debitos'

export function PatientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { profile, clinic } = useAuth()
  const queryClient = useQueryClient()

  const [activeTab, setActiveTab] = useState<DetailTab>('dados')
  const [whatsAppOpen, setWhatsAppOpen] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [savedNotice, setSavedNotice] = useState(false)

  const canAccessClinical =
    profile?.role === 'admin' || profile?.role === 'dentist'
  const canAccessDebts =
    profile?.role === 'admin' || profile?.role === 'receptionist'

  const {
    data: patient,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['patient', id],
    enabled: Boolean(supabase && id),
    queryFn: async () => {
      if (!supabase || !id) return null
      const { data, error: queryErr } = await supabase
        .from('patients')
        .select('*')
        .eq('id', id)
        .maybeSingle<Patient>()

      if (queryErr) throw queryErr
      return data
    },
  })

  const { data: anamnesis } = useQuery({
    queryKey: ['patient-anamnesis', id],
    enabled: Boolean(supabase && id && canAccessClinical),
    queryFn: async () => {
      if (!supabase || !id) return null
      const { data, error: queryErr } = await supabase
        .from('patient_anamneses')
        .select('*')
        .eq('patient_id', id)
        .maybeSingle<PatientAnamnesis>()

      if (queryErr) throw queryErr
      return data
    },
  })

  const { data: debtRows = [] } = useQuery({
    queryKey: ['patient-debts', id],
    enabled: Boolean(supabase && id && canAccessDebts),
    queryFn: async () => {
      if (!supabase || !id) return []
      const { data, error: debtErr } = await supabase
        .from('financial_transactions')
        .select('id, amount, status, due_date')
        .eq('patient_id', id)
        .eq('type', 'income')

      if (debtErr) return []
      return (data ?? []) as Pick<
        FinancialTransaction,
        'id' | 'amount' | 'status' | 'due_date'
      >[]
    },
  })

  const debtSummary = useMemo(() => {
    let open = 0
    let overdue = 0
    for (const row of debtRows) {
      const effective = getEffectiveStatus(row)
      if (effective === 'overdue') {
        open += Number(row.amount ?? 0)
        overdue += Number(row.amount ?? 0)
      } else if (effective === 'pending') {
        open += Number(row.amount ?? 0)
      }
    }
    return { open, overdue }
  }, [debtRows])

  const updatePatientMutation = useMutation({
    mutationFn: async (payload: PatientFormPayload) => {
      if (!supabase || !id) throw new Error('Paciente não encontrado.')

      const { error: updateErr } = await supabase
        .from('patients')
        .update(payload)
        .eq('id', id)

      if (updateErr) {
        if (updateErr.code === '23505') {
          throw new Error(
            'Já existe outro paciente cadastrado com este CPF na clínica.',
          )
        }
        throw updateErr
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['patient', id] }),
        queryClient.invalidateQueries({ queryKey: ['patients', clinic?.id] }),
      ])
      setUpdateError(null)
      setSavedNotice(true)
    },
    onError: (err) => {
      setUpdateError((err as Error).message)
    },
  })

  const toggleActiveMutation = useMutation({
    mutationFn: async (nextActive: boolean) => {
      if (!supabase || !id) throw new Error('Paciente não encontrado.')
      const { error: toggleErr } = await supabase
        .from('patients')
        .update({ is_active: nextActive })
        .eq('id', id)

      if (toggleErr) throw toggleErr
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['patient', id] }),
        queryClient.invalidateQueries({ queryKey: ['patients', clinic?.id] }),
      ])
    },
  })

  if (isLoading) {
    return (
      <div className="py-16 text-center text-sm text-ink-muted">
        Carregando ficha do paciente...
      </div>
    )
  }

  if (error || !patient) {
    return (
      <Card>
        <CardContent className="py-10 text-center space-y-4">
          <p className="text-sm font-medium text-ink">
            {error
              ? 'Erro ao carregar a ficha do paciente.'
              : 'Paciente não encontrado ou sem permissão de acesso.'}
          </p>
          <Link to="/pacientes">
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4" />
              Voltar para Pacientes
            </Button>
          </Link>
        </CardContent>
      </Card>
    )
  }

  const age = calculateAge(patient.birth_date)

  const tabItems: SegmentedTabItem<DetailTab>[] = [
    { id: 'dados', label: 'Dados cadastrais', icon: User },
    { id: 'consultas', label: 'Consultas', icon: CalendarDays },
    ...(canAccessClinical
      ? ([
          { id: 'odontograma', label: 'Odontograma', icon: Activity },
          { id: 'anamnese', label: 'Anamnese', icon: ClipboardList },
          { id: 'evolucao', label: 'Evolução Clínica', icon: FileText },
        ] as SegmentedTabItem<DetailTab>[])
      : []),
    ...(canAccessDebts
      ? ([
          { id: 'debitos', label: 'Débitos', icon: CircleDollarSign },
        ] as SegmentedTabItem<DetailTab>[])
      : []),
  ]

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/pacientes"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-sage-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para lista de pacientes
        </Link>
      </div>

      {/* Alerta visual de alergia (visível apenas para Dentista e Admin) */}
      {canAccessClinical && anamnesis?.has_allergies && (
        <NoticeBanner
          tone="danger"
          title="Alerta de Alergia na Anamnese"
          description={
            anamnesis.allergies_details ||
            'Paciente marcou possuir alergias. Confira a aba Anamnese antes de prescrever ou anestesiar.'
          }
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveTab('anamnese')}
            >
              Ver Anamnese
            </Button>
          }
        />
      )}

      {/* Cabeçalho do paciente com atalhos rápidos inspirados no Simples Dental */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-[#112A34]">
                  {patient.full_name}
                </h1>
                <Badge variant={patient.is_active ? 'sage' : 'slate'}>
                  {patient.is_active ? 'Ativo' : 'Arquivado'}
                </Badge>
              </div>
              <p className="text-sm text-ink-muted">
                Tel: {formatPhone(patient.phone)}
                {patient.cpf ? ` • CPF: ${formatCpf(patient.cpf)}` : ''}
                {patient.birth_date
                  ? ` • Nasc.: ${formatDateBR(patient.birth_date)}${
                      age !== null ? ` (${age} anos)` : ''
                    }`
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canAccessClinical && anamnesis?.has_allergies && (
                <button
                  type="button"
                  onClick={() => setActiveTab('anamnese')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#F0CACA] bg-[#FDF0F0] px-3.5 text-xs font-semibold text-[#A23B3B] cursor-pointer"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Alergia
                </button>
              )}

              {canAccessDebts && debtSummary.open > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('debitos')}
                  className={
                    debtSummary.overdue > 0
                      ? 'inline-flex h-9 items-center gap-1.5 rounded-full border border-[#F0CACA] bg-[#FDF0F0] px-3.5 text-xs font-semibold text-[#A23B3B] cursor-pointer'
                      : 'inline-flex h-9 items-center gap-1.5 rounded-full border border-[#F2D9AE] bg-[#FFF6E6] px-3.5 text-xs font-semibold text-[#946016] cursor-pointer'
                  }
                >
                  <CircleDollarSign className="h-3.5 w-3.5" />
                  {debtSummary.overdue > 0
                    ? `Atraso: ${formatCurrencyBRL(debtSummary.overdue)}`
                    : `Em aberto: ${formatCurrencyBRL(debtSummary.open)}`}
                </button>
              )}

              <Button
                variant="secondary"
                onClick={() => setWhatsAppOpen(true)}
              >
                <MessageCircle className="h-4 w-4 text-sage-700" />
                WhatsApp
              </Button>

              {profile?.role === 'admin' && (
                <Button
                  variant="outline"
                  disabled={toggleActiveMutation.isPending}
                  onClick={() =>
                    toggleActiveMutation.mutate(!patient.is_active)
                  }
                >
                  {patient.is_active ? (
                    <>
                      <Archive className="h-4 w-4" />
                      Arquivar
                    </>
                  ) : (
                    <>
                      <ArchiveRestore className="h-4 w-4" />
                      Reativar
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Abas segmentadas estilo Calm Kit */}
      <SegmentedTabs
        items={tabItems}
        value={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'dados' && (
        <div className="space-y-4">
          {savedNotice && (
            <NoticeBanner
              tone="success"
              title="Dados atualizados!"
              description="O cadastro do paciente foi salvo com sucesso."
              onDismiss={() => setSavedNotice(false)}
            />
          )}

          <Card>
            <CardHeader>
              <CardTitle>Dados do paciente</CardTitle>
              <CardDescription>
                Informações de contato, identificação e preferências de atendimento.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PatientForm
                initialData={patient}
                submitLabel="Salvar alterações"
                externalError={updateError}
                onSubmit={async (payload) => {
                  setSavedNotice(false)
                  setUpdateError(null)
                  await updatePatientMutation.mutateAsync(payload)
                }}
              />
            </CardContent>
          </Card>

          {!canAccessClinical && (
            <div className="flex items-start gap-3 rounded-2xl border border-sand-soft bg-ivory-surface p-4 text-sm text-ink-muted">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-sage-600" />
              <div>
                <p className="font-semibold text-ink">
                  Prontuário protegido (LGPD)
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  As abas de <strong>Anamnese</strong> e{' '}
                  <strong>Evolução Clínica</strong> são restritas a Dentistas e Administradores.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'consultas' && (
        <PatientAppointmentsTab patientId={patient.id} />
      )}

      {activeTab === 'odontograma' && canAccessClinical && (
        <OdontogramTab
          patientId={patient.id}
          patientName={patient.full_name}
        />
      )}

      {activeTab === 'anamnese' && canAccessClinical && clinic && profile && (
        <AnamnesisTab
          patientId={patient.id}
          clinicId={clinic.id}
          userId={profile.id}
        />
      )}

      {activeTab === 'evolucao' && canAccessClinical && clinic && profile && (
        <ClinicalNotesTab
          patientId={patient.id}
          clinicId={clinic.id}
          userId={profile.id}
          userRole={profile.role}
        />
      )}

      {activeTab === 'debitos' && canAccessDebts && clinic && (
        <PatientDebtsTab
          patientId={patient.id}
          patientName={patient.full_name}
          patientPhone={patient.phone}
          clinicId={clinic.id}
          clinicName={clinic.name}
        />
      )}

      <WhatsAppQuickModal
        isOpen={whatsAppOpen}
        onClose={() => setWhatsAppOpen(false)}
        patientName={patient.full_name}
        patientPhone={patient.phone}
        clinicName={clinic?.name ?? 'Consultório Odontológico'}
      />
    </div>
  )
}
