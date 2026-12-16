import { supabase } from '@/lib/supabase'
import type {
  OdontogramCondition,
  OdontogramRegion,
  OdontogramStatus,
} from '@/types/database'

export interface ProposedOdontogramAction {
  type: 'odontogram_mark'
  toothNumber: number
  regions: OdontogramRegion[]
  condition: OdontogramCondition
  status: OdontogramStatus
  notes: string | null
}

export interface ProposedClinicalNoteAction {
  type: 'clinical_note'
  procedureTitle: string
  toothRegion: string | null
  description: string
}

export type AiProposedAction =
  | ProposedOdontogramAction
  | ProposedClinicalNoteAction

export interface AiChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  proposedActions?: AiProposedAction[]
  applied?: boolean
}

export interface AskClinicAiParams {
  messages: Pick<AiChatMessage, 'role' | 'content'>[]
  patientId?: string | null
  currentPath?: string
  mode?: 'chat' | 'odontogram_autonomy'
}

export async function askClinicAi(params: AskClinicAiParams): Promise<{
  reply?: string
  proposedActions?: AiProposedAction[]
  error?: string
}> {
  if (!supabase) {
    return { error: 'Supabase não configurado neste ambiente.' }
  }

  const { data, error } = await supabase.functions.invoke(
    'clinic-ai-assistant',
    {
      body: {
        messages: params.messages,
        patientId: params.patientId ?? null,
        currentPath: params.currentPath ?? '/',
        mode: params.mode ?? 'chat',
      },
    },
  )

  if (error) {
    const rawMsg = error.message || 'Falha ao chamar o Assistente de IA.'
    if (
      rawMsg.includes('Failed to send a request') ||
      rawMsg.includes('404') ||
      rawMsg.includes('not found')
    ) {
      return {
        error:
          'A Edge Function "clinic-ai-assistant" ainda não foi publicada no Supabase (ou a chave GEMINI_API_KEY não foi configurada).',
      }
    }
    return { error: rawMsg }
  }

  if (data && typeof data === 'object' && 'error' in data && data.error) {
    return { error: String(data.error) }
  }

  const reply =
    data && typeof data === 'object' && 'reply' in data
      ? String(data.reply ?? '')
      : ''

  const proposedActions =
    data &&
    typeof data === 'object' &&
    'proposedActions' in data &&
    Array.isArray(data.proposedActions)
      ? (data.proposedActions as AiProposedAction[])
      : []

  if (!reply && proposedActions.length === 0) {
    return { error: 'O Assistente de IA retornou uma resposta vazia.' }
  }

  return { reply, proposedActions }
}

export async function applyAiProposedActions(params: {
  actions: AiProposedAction[]
  clinicId: string
  patientId: string
  userId: string
  dentistId: string | null
}): Promise<{ odontogramCount: number; clinicalNoteCount: number }> {
  if (!supabase) {
    throw new Error('Supabase não configurado neste ambiente.')
  }

  const odontoRows: {
    clinic_id: string
    patient_id: string
    tooth_number: number
    region: OdontogramRegion
    condition: OdontogramCondition
    status: OdontogramStatus
    notes: string | null
    dentist_id: string | null
    created_by: string
  }[] = []

  const noteRows: {
    clinic_id: string
    patient_id: string
    dentist_id: string
    procedure_title: string
    tooth_region: string | null
    description: string
    is_addendum: boolean
    performed_at: string
    created_by: string
  }[] = []

  const nowIso = new Date().toISOString()

  for (const action of params.actions) {
    if (action.type === 'odontogram_mark') {
      for (const region of action.regions) {
        odontoRows.push({
          clinic_id: params.clinicId,
          patient_id: params.patientId,
          tooth_number: action.toothNumber,
          region,
          condition: action.condition,
          status: action.status,
          notes: action.notes,
          dentist_id: params.dentistId,
          created_by: params.userId,
        })
      }
    } else if (action.type === 'clinical_note') {
      noteRows.push({
        clinic_id: params.clinicId,
        patient_id: params.patientId,
        dentist_id: params.dentistId ?? params.userId,
        procedure_title: action.procedureTitle,
        tooth_region: action.toothRegion,
        description: action.description,
        is_addendum: false,
        performed_at: nowIso,
        created_by: params.userId,
      })
    }
  }

  if (odontoRows.length > 0) {
    const { error } = await supabase
      .from('patient_odontogram_records')
      .insert(odontoRows)
    if (error) throw error
  }

  if (noteRows.length > 0) {
    const { error } = await supabase.from('clinical_notes').insert(noteRows)
    if (error) throw error
  }

  return {
    odontogramCount: odontoRows.length,
    clinicalNoteCount: noteRows.length,
  }
}
