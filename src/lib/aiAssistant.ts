import { supabase } from '@/lib/supabase'

export interface AiChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
}

export interface AskClinicAiParams {
  messages: Pick<AiChatMessage, 'role' | 'content'>[]
  patientId?: string | null
  currentPath?: string
}

export async function askClinicAi(
  params: AskClinicAiParams,
): Promise<{ reply?: string; error?: string }> {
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

  if (!reply) {
    return { error: 'O Assistente de IA retornou uma resposta vazia.' }
  }

  return { reply }
}
