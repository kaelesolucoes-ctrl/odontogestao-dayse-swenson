// Supabase Edge Function: clinic-ai-assistant
// Chamada segura ao Google Gemini API (gemini-2.5-flash) respeitando JWT, RLS e cargo do usuário.
// Deploy: supabase functions deploy clinic-ai-assistant
// Secret obrigatório no Supabase: supabase secrets set GEMINI_API_KEY=sua_chave_aqui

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
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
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

  // Cliente autenticado com o JWT do usuário: aplica automaticamente todas as regras de RLS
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
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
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

  // Monta contexto estruturado respeitando rigorosamente o cargo do usuário e LGPD (sem CPF)
  const contextParts: string[] = []
  contextParts.push(
    `Usuário logado: ${profile.full_name} (cargo: ${role}). Data/hora atual: ${now.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`,
  )

  // 1. Agenda (hoje + próximos 7 dias)
  let apptQuery = supabase
    .from('appointments')
    .select('starts_at, ends_at, status, procedure_type, notes, patient:patients(full_name), dentist:profiles!appointments_dentist_id_fkey(full_name)')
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
    contextParts.push(`AGENDA (hoje e próximos 7 dias):\n${formatted.join('\n')}`)
  } else {
    contextParts.push('AGENDA (hoje e próximos 7 dias): Nenhuma consulta agendada.')
  }

  // 2. Estoque (produtos ativos + lotes para alertas de mínimo/validade)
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
    contextParts.push(
      stockAlerts.length > 0
        ? `ALERTAS DE ESTOQUE:\n${stockAlerts.join('\n')}`
        : 'ALERTAS DE ESTOQUE: Todos os itens ativos estão dentro do estoque mínimo e validade.',
    )
  }

  // 3. Financeiro do mês (somente admin e receptionist — secretária vê apenas receitas, nunca despesas nem comissões)
  if (role === 'admin' || role === 'receptionist') {
    let finQuery = supabase
      .from('financial_transactions')
      .select('type, status, amount, due_date, description')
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
          ? `FINANCEIRO DO MÊS (Admin): Recebido R$ ${incomePaid.toFixed(2)} | A receber R$ ${incomePending.toFixed(2)} | Receitas em atraso R$ ${incomeOverdue.toFixed(2)} | Despesas pagas R$ ${expensePaid.toFixed(2)} | Despesas pendentes R$ ${expensePending.toFixed(2)}.`
          : `CONTAS A RECEBER DO MÊS (Recepção): Recebido R$ ${incomePaid.toFixed(2)} | A receber R$ ${incomePending.toFixed(2)} | Em atraso R$ ${incomeOverdue.toFixed(2)}.`
      contextParts.push(finSummary)
    }
  }

  // 4. Contexto da ficha do paciente aberto (se patientId foi enviado)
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

      // Anamnese e evolução clínica: ESTRITAMENTE apenas admin e dentist
      if (role === 'admin' || role === 'dentist') {
        const [{ data: anamnesis }, { data: notes }] = await Promise.all([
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
            .limit(8),
        ])

        if (anamnesis) {
          contextParts.push(`ANAMNESE DO PACIENTE: ${JSON.stringify(anamnesis)}`)
        }
        if (notes && notes.length > 0) {
          const notesText = notes
            .map(
              (n) =>
                `- ${n.performed_at} | ${n.procedure_title}${n.tooth_region ? ` (${n.tooth_region})` : ''}: ${n.description}`,
            )
            .join('\n')
          contextParts.push(`ÚLTIMAS EVOLUÇÕES CLÍNICAS:\n${notesText}`)
        }
      }

      // Pendências financeiras do paciente: apenas admin e receptionist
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
          const debtsText = debts
            .map(
              (d) =>
                `- ${d.due_date} | ${d.description} | R$ ${Number(d.amount).toFixed(2)} | Status: ${d.status}`,
            )
            .join('\n')
          contextParts.push(`FINANCEIRO DO PACIENTE:\n${debtsText}`)
        }
      }
    }
  }

  const systemInstruction = `Você é o Copiloto Clínico de IA do consultório odontológico Dra. Dayse Swenson (Endodontista).
Regras obrigatórias:
1. Responda sempre em Português do Brasil, de forma clara, objetiva e organizada (use listas curtas quando útil).
2. Respeite o cargo do usuário (${role}):
   - Se o cargo for "receptionist", NUNCA invente ou discuta anamnese, prontuário clínico, despesas da clínica ou comissões.
   - Se o cargo for "dentist", NUNCA invente ou discuta faturamento geral ou despesas da clínica.
3. Use APENAS os dados fornecidos no contexto abaixo. Se uma informação não estiver presente, diga claramente que não consta no sistema.
4. Ao ajudar a redigir uma evolução clínica, entregue um rascunho pronto para copiar (Procedimento, Região/Dente, Descrição e Orientações) e lembre que o profissional deve revisar antes de registrar no prontuário.
5. Ao sugerir mensagens de WhatsApp, escreva em tom acolhedor, educado e pronto para envio.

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
            temperature: 0.35,
            maxOutputTokens: 1024,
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
    const reply =
      geminiJson?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? '')
        .join('')
        .trim() || 'Não consegui gerar uma resposta agora. Tente reformular sua pergunta.'

    return jsonResponse({ reply })
  } catch (err) {
    return jsonResponse(
      {
        error: `Falha ao conectar com a IA: ${(err as Error).message}`,
      },
      502,
    )
  }
})
