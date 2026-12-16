// Supabase Edge Function: clinic-ai-assistant
// Chamada segura ao Google Gemini API (gemini-2.5-flash) respeitando JWT, RLS e cargo do usuário.
// Suporta chat contextual E ações estruturadas propostas (Autonomia IA: Odontograma + Evolução Clínica).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

interface AssistantRequestBody {
  messages: ChatMessage[]
  patientId?: string | null
  currentPath?: string
  mode?: 'chat' | 'odontogram_autonomy'
}

const VALID_TEETH = new Set([
  11, 12, 13, 14, 15, 16, 17, 18,
  21, 22, 23, 24, 25, 26, 27, 28,
  31, 32, 33, 34, 35, 36, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48,
])

const VALID_REGIONS = new Set([
  'root',
  'crown',
  'occlusal',
  'mesial',
  'distal',
  'vestibular',
  'lingual',
  'whole',
])

const VALID_CONDITIONS = new Set([
  'caries',
  'restoration',
  'endodontics',
  'fracture',
  'lesion',
  'extraction',
  'implant',
  'prosthesis',
  'absent',
  'observation',
])

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function extractProposedActions(
  rawText: string,
  allowClinicalActions: boolean,
): { cleanReply: string; proposedActions: unknown[] } {
  const regex = /```actions\s*([\s\S]*?)```/i
  const match = regex.exec(rawText)
  if (!match) {
    return { cleanReply: rawText.trim(), proposedActions: [] }
  }

  const cleanReply = rawText.replace(regex, '').trim()
  if (!allowClinicalActions) {
    return { cleanReply, proposedActions: [] }
  }

  try {
    const parsed = JSON.parse(match[1].trim())
    const list = Array.isArray(parsed) ? parsed : []
    const sanitized: unknown[] = []

    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const action = item as Record<string, unknown>

      if (action.type === 'odontogram_mark') {
        const toothNumber = Number(action.toothNumber)
        if (!VALID_TEETH.has(toothNumber)) continue

        const rawRegions = Array.isArray(action.regions)
          ? action.regions
          : action.region
            ? [action.region]
            : ['whole']
        const regions = rawRegions
          .map((r) => String(r))
          .filter((r) => VALID_REGIONS.has(r))
        if (regions.length === 0) continue

        const condition = String(action.condition ?? 'observation')
        if (!VALID_CONDITIONS.has(condition)) continue

        const status =
          action.status === 'completed' || condition === 'absent'
            ? 'completed'
            : 'planned'

        sanitized.push({
          type: 'odontogram_mark',
          toothNumber,
          regions,
          condition,
          status,
          notes:
            typeof action.notes === 'string' && action.notes.trim()
              ? action.notes.trim()
              : null,
        })
      } else if (action.type === 'clinical_note') {
        const title = String(action.procedureTitle ?? '').trim()
        const desc = String(action.description ?? '').trim()
        if (!title || !desc) continue
        sanitized.push({
          type: 'clinical_note',
          procedureTitle: title,
          toothRegion:
            typeof action.toothRegion === 'string' && action.toothRegion.trim()
              ? action.toothRegion.trim()
              : null,
          description: desc,
        })
      }
    }

    return { cleanReply, proposedActions: sanitized }
  } catch {
    return { cleanReply, proposedActions: [] }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método não permitido.' }, 405)
  }

  const geminiApiKey = Deno.env.get('GEMINI_API_KEY')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')

  if (!geminiApiKey) {
    return jsonResponse(
      {
        error:
          'A chave GEMINI_API_KEY ainda não foi configurada nos Secrets da Edge Function no Supabase.',
      },
      503,
    )
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse(
      { error: 'Variáveis internas do Supabase ausentes na Edge Function.' },
      500,
    )
  }

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) {
    return jsonResponse({ error: 'Sessão não autenticada.' }, 401)
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  })

  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser()

  if (userErr || !user) {
    return jsonResponse({ error: 'Token de usuário inválido ou expirado.' }, 401)
  }

  const { data: profile, error: profileErr } = await supabase
    .from('profiles')
    .select('id, clinic_id, full_name, role, cro, is_active')
    .eq('id', user.id)
    .maybeSingle()

  if (profileErr || !profile || !profile.is_active) {
    return jsonResponse(
      { error: 'Perfil da clínica inativo ou não encontrado.' },
      403,
    )
  }

  let body: AssistantRequestBody
  try {
    body = (await req.json()) as AssistantRequestBody
  } catch {
    return jsonResponse({ error: 'Corpo da requisição inválido.' }, 400)
  }

  const messages = Array.isArray(body.messages) ? body.messages.slice(-10) : []
  if (messages.length === 0) {
    return jsonResponse({ error: 'Envie ao menos uma mensagem.' }, 400)
  }

  const role = profile.role as 'admin' | 'dentist' | 'receptionist'
  const clinicId = profile.clinic_id as string
  const allowClinicalActions =
    Boolean(body.patientId) && (role === 'admin' || role === 'dentist')
  const now = new Date()
  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).toISOString()
  const nextWeekEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 7,
    23,
    59,
    59,
  ).toISOString()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    .toISOString()
    .slice(0, 10)
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    .toISOString()
    .slice(0, 10)

  const contextParts: string[] = []
  contextParts.push(
    `Usuário logado: ${profile.full_name} (cargo: ${role}). Data/hora atual: ${now.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`,
  )

  if (body.mode !== 'odontogram_autonomy') {
    let apptQuery = supabase
      .from('appointments')
      .select(
        'starts_at, ends_at, status, procedure_type, notes, patient:patients(full_name), dentist:profiles!appointments_dentist_id_fkey(full_name)',
      )
      .eq('clinic_id', clinicId)
      .gte('starts_at', todayStart)
      .lte('starts_at', nextWeekEnd)
      .neq('status', 'canceled')
      .order('starts_at', { ascending: true })
      .limit(30)

    if (role === 'dentist') {
      apptQuery = apptQuery.eq('dentist_id', profile.id)
    }

    const { data: appointments } = await apptQuery
    if (appointments && appointments.length > 0) {
      const formatted = appointments.map((a) => {
        const p = Array.isArray(a.patient) ? a.patient[0] : a.patient
        const d = Array.isArray(a.dentist) ? a.dentist[0] : a.dentist
        return `- ${a.starts_at} | ${p?.full_name ?? 'Paciente'} | Status: ${a.status} | Proc: ${a.procedure_type ?? 'Não informado'} | Dentista: ${d?.full_name ?? '—'}`
      })
      contextParts.push(
        `AGENDA (hoje e próximos 7 dias):\n${formatted.join('\n')}`,
      )
    }

    const { data: products } = await supabase
      .from('products')
      .select('name, unit, min_stock, batches:stock_batches(quantity, expires_at)')
      .eq('clinic_id', clinicId)
      .eq('is_active', true)
      .limit(60)

    if (products && products.length > 0) {
      const stockAlerts: string[] = []
      const in30Days = now.getTime() + 30 * 24 * 60 * 60 * 1000
      for (const prod of products) {
        const batches = Array.isArray(prod.batches) ? prod.batches : []
        const total = batches.reduce(
          (acc, b) => acc + Number(b.quantity ?? 0),
          0,
        )
        const expiring = batches.filter(
          (b) =>
            Number(b.quantity ?? 0) > 0 &&
            b.expires_at &&
            new Date(b.expires_at).getTime() <= in30Days,
        )
        if (total <= Number(prod.min_stock ?? 0) || expiring.length > 0) {
          stockAlerts.push(
            `- ${prod.name}: saldo ${total} ${prod.unit} (mínimo ${prod.min_stock})${expiring.length > 0 ? ` | ${expiring.length} lote(s) vencendo/vencido(s)` : ''}`,
          )
        }
      }
      if (stockAlerts.length > 0) {
        contextParts.push(`ALERTAS DE ESTOQUE:\n${stockAlerts.join('\n')}`)
      }
    }

    if (role === 'admin' || role === 'receptionist') {
      let finQuery = supabase
        .from('financial_transactions')
        .select('type, status, amount, due_date')
        .eq('clinic_id', clinicId)
        .gte('due_date', monthStart)
        .lte('due_date', monthEnd)
        .neq('status', 'canceled')
        .limit(120)

      if (role === 'receptionist') {
        finQuery = finQuery.eq('type', 'income')
      }

      const { data: txs } = await finQuery
      if (txs) {
        const todayKey = now.toISOString().slice(0, 10)
        let incomePaid = 0
        let incomePending = 0
        let incomeOverdue = 0
        let expensePaid = 0
        let expensePending = 0

        for (const tx of txs) {
          const val = Number(tx.amount ?? 0)
          if (tx.type === 'income') {
            if (tx.status === 'paid') incomePaid += val
            else if (tx.due_date < todayKey) incomeOverdue += val
            else incomePending += val
          } else if (role === 'admin' && tx.type === 'expense') {
            if (tx.status === 'paid') expensePaid += val
            else expensePending += val
          }
        }

        const finSummary =
          role === 'admin'
            ? `FINANCEIRO DO MÊS (Admin): Recebido R$ ${incomePaid.toFixed(2)} | A receber R$ ${incomePending.toFixed(2)} | Em atraso R$ ${incomeOverdue.toFixed(2)} | Despesas pagas R$ ${expensePaid.toFixed(2)} | Despesas pendentes R$ ${expensePending.toFixed(2)}.`
            : `CONTAS A RECEBER DO MÊS (Recepção): Recebido R$ ${incomePaid.toFixed(2)} | A receber R$ ${incomePending.toFixed(2)} | Em atraso R$ ${incomeOverdue.toFixed(2)}.`
        contextParts.push(finSummary)
      }
    }
  }

  if (body.patientId) {
    const { data: patient } = await supabase
      .from('patients')
      .select('id, full_name, birth_date, notes, is_active')
      .eq('clinic_id', clinicId)
      .eq('id', body.patientId)
      .maybeSingle()

    if (patient) {
      contextParts.push(
        `PACIENTE ABERTO NA TELA: ${patient.full_name} | Nascimento: ${patient.birth_date ?? 'Não informado'} | Obs: ${patient.notes ?? 'Nenhuma'}.`,
      )

      if (role === 'admin' || role === 'dentist') {
        const [{ data: anamnesis }, { data: notes }, { data: odonto }] =
          await Promise.all([
            supabase
              .from('patient_anamneses')
              .select(
                'has_allergies, allergies_details, uses_medications, medications_details, has_chronic_disease, chronic_disease_details, is_pregnant_or_lactating, has_bleeding_disorder, is_smoker, general_observations',
              )
              .eq('clinic_id', clinicId)
              .eq('patient_id', patient.id)
              .maybeSingle(),
            supabase
              .from('clinical_notes')
              .select('performed_at, procedure_title, tooth_region, description')
              .eq('clinic_id', clinicId)
              .eq('patient_id', patient.id)
              .order('performed_at', { ascending: false })
              .limit(6),
            supabase
              .from('patient_odontogram_records')
              .select('tooth_number, region, condition, status, notes')
              .eq('clinic_id', clinicId)
              .eq('patient_id', patient.id)
              .limit(40),
          ])

        if (anamnesis) {
          contextParts.push(`ANAMNESE DO PACIENTE: ${JSON.stringify(anamnesis)}`)
        }
        if (notes && notes.length > 0) {
          contextParts.push(
            `ÚLTIMAS EVOLUÇÕES:\n${notes
              .map(
                (n) =>
                  `- ${n.performed_at} | ${n.procedure_title}${n.tooth_region ? ` (${n.tooth_region})` : ''}: ${n.description}`,
              )
              .join('\n')}`,
          )
        }
        if (odonto && odonto.length > 0) {
          contextParts.push(
            `ODONTOGRAMA ATUAL:\n${odonto
              .map(
                (o) =>
                  `- Dente ${o.tooth_number} (${o.region}): ${o.condition} [${o.status}]${o.notes ? ` — ${o.notes}` : ''}`,
              )
              .join('\n')}`,
          )
        }
      }

      if (role === 'admin' || role === 'receptionist') {
        const { data: debts } = await supabase
          .from('financial_transactions')
          .select('description, amount, due_date, status')
          .eq('clinic_id', clinicId)
          .eq('patient_id', patient.id)
          .eq('type', 'income')
          .neq('status', 'canceled')
          .order('due_date', { ascending: true })
          .limit(15)

        if (debts && debts.length > 0) {
          contextParts.push(
            `FINANCEIRO DO PACIENTE:\n${debts
              .map(
                (d) =>
                  `- ${d.due_date} | ${d.description} | R$ ${Number(d.amount).toFixed(2)} | Status: ${d.status}`,
              )
              .join('\n')}`,
          )
        }
      }
    }
  }

  const autonomyInstructions = allowClinicalActions
    ? `
AUTONOMIA CLÍNICA (AÇÕES ESTRUTURADAS):
Quando o dentista/administrador descrever achados, problemas, restaurações, dentes ausentes ou procedimentos para marcar no odontograma (ou pedir para registrar evolução clínica), ALÉM da resposta amigável em texto, inclua NO FINAL da resposta um bloco JSON delimitado exatamente por \`\`\`actions e \`\`\` contendo um array de ações propostas para o profissional confirmar e aplicar em 1 clique.

Formatos permitidos dentro de \`\`\`actions:
1) Marcação no Odontograma:
{
  "type": "odontogram_mark",
  "toothNumber": 16,
  "regions": ["mesial", "occlusal"],
  "condition": "caries" | "restoration" | "endodontics" | "fracture" | "lesion" | "extraction" | "implant" | "prosthesis" | "absent" | "observation",
  "status": "planned" | "completed",
  "notes": "Descrição curta do que fazer ou do que foi feito (ex: Restauração 16 MO • Resina Composta • Cor A2)"
}
- Regiões válidas: "root", "crown", "occlusal", "mesial", "distal", "vestibular", "lingual", "whole".
- Para "fratura coronária": use condition "fracture" e regions ["crown"].
- Para "fratura radicular": use condition "fracture" e regions ["root"].
- Para "dente ausente": use condition "absent", regions ["whole"], status "completed".
- Para restaurações multi-face (ex.: MOD, MO, OD): liste todas as faces no array "regions" (ex.: ["mesial", "occlusal", "distal"]).
- Só inclua dentes FDI válidos (11-18, 21-28, 31-38, 41-48).

2) Registro de Evolução Clínica (apenas quando o usuário pedir para anotar/registrar a evolução ou procedimento realizado):
{
  "type": "clinical_note",
  "procedureTitle": "Ex.: Restauração em resina composta",
  "toothRegion": "Ex.: Dente 16 (MO)",
  "description": "Descrição clínica objetiva do procedimento realizado ou planejado."
}

Se o usuário apenas fez uma pergunta de consulta (ex.: resumo de agenda ou estoque) sem pedir para marcar nada, NÃO inclua o bloco \`\`\`actions.`
    : ''

  const systemInstruction = `Você é o Copiloto Clínico de IA do consultório odontológico Dra. Dayse Swenson (Endodontista).
Regras obrigatórias:
1. Responda sempre em Português do Brasil, de forma clara, objetiva e organizada.
2. Respeite o cargo do usuário (${role}):
   - Se "receptionist", NUNCA discuta anamnese, odontograma, evolução clínica, despesas ou comissões.
   - Se "dentist", NUNCA discuta faturamento geral ou despesas da clínica.
3. Use apenas os dados fornecidos no contexto abaixo.
${autonomyInstructions}

CONTEXTO ATUAL DO CONSULTÓRIO:
${contextParts.join('\n\n')}`

  const geminiContents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }))

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemInstruction }] },
          contents: geminiContents,
          generationConfig: {
            temperature: 0.25,
            maxOutputTokens: 1536,
          },
        }),
      },
    )

    if (!geminiRes.ok) {
      const errBody = await geminiRes.text()
      return jsonResponse(
        {
          error: `Erro na API do Google Gemini (${geminiRes.status}). Verifique a chave GEMINI_API_KEY e a cota.`,
          details: errBody.slice(0, 300),
        },
        502,
      )
    }

    const geminiJson = await geminiRes.json()
    const rawReply =
      geminiJson?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? '')
        .join('')
        .trim() ||
      'Não consegui gerar uma resposta agora. Tente reformular sua solicitação.'

    const { cleanReply, proposedActions } = extractProposedActions(
      rawReply,
      allowClinicalActions,
    )

    return jsonResponse({
      reply:
        cleanReply ||
        (proposedActions.length > 0
          ? 'Identifiquei as marcações abaixo. Revise e clique em Aplicar para registrar automaticamente.'
          : rawReply),
      proposedActions,
    })
  } catch (err) {
    return jsonResponse(
      {
        error: `Falha ao conectar com a IA: ${(err as Error).message}`,
      },
      502,
    )
  }
})
