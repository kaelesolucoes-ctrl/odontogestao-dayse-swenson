import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  Check,
  CheckCircle2,
  Copy,
  Send,
  Sparkles,
  Trash2,
  UserRound,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useOfflineSync } from '@/contexts/OfflineSyncContext'
import { useSubscription } from '@/contexts/SubscriptionContext'
import {
  applyAiProposedActions,
  askClinicAi,
  type AiChatMessage,
  type AiProposedAction,
} from '@/lib/aiAssistant'
import {
  getConditionDisplayLabel,
  REGION_LABELS,
  STATUS_META,
} from '@/lib/odontogram'
import { ROLE_LABELS } from '@/lib/roles'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { NoticeBanner } from '@/components/ui/NoticeBanner'

function extractPatientId(pathname: string): string | null {
  const match = /^\/pacientes\/([0-9a-fA-F-]{36})$/.exec(pathname)
  return match ? match[1] : null
}

function summarizeAction(action: AiProposedAction): string {
  if (action.type === 'odontogram_mark') {
    const condLabel = getConditionDisplayLabel(
      action.condition,
      action.regions[0] ?? 'whole',
    )
    const regionsLabel = action.regions.map((r) => REGION_LABELS[r]).join(' + ')
    const statusLabel =
      action.condition === 'absent'
        ? 'Ausente'
        : STATUS_META[action.status].label
    return `Dente ${action.toothNumber} • ${condLabel} (${regionsLabel}) — ${statusLabel}`
  }
  return `Evolução: ${action.procedureTitle}${action.toothRegion ? ` (${action.toothRegion})` : ''}`
}

export function ClinicAiDrawer() {
  const { profile, clinic, user } = useAuth()
  const { isOnline } = useOfflineSync()
  const { isWriteLocked } = useSubscription()
  const location = useLocation()
  const queryClient = useQueryClient()

  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<AiChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [applyingMsgId, setApplyingMsgId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const scrollRef = useRef<HTMLDivElement | null>(null)

  const patientId = useMemo(
    () => extractPatientId(location.pathname),
    [location.pathname],
  )

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, isSending, open])

  if (!profile) return null

  const quickPrompts: string[] = []
  if (patientId) {
    if (profile.role === 'admin' || profile.role === 'dentist') {
      quickPrompts.push(
        'Resuma o histórico deste paciente destacando alergias, medicamentos e odontograma atual.',
      )
      quickPrompts.push(
        'Marcar no odontograma: cárie mesial e oclusal no dente 16, canal a fazer no 26 e dente 38 ausente.',
      )
    }
    if (profile.role === 'admin' || profile.role === 'receptionist') {
      quickPrompts.push(
        'Verifique pendências financeiras deste paciente e sugira uma mensagem educada de WhatsApp.',
      )
    }
  } else {
    quickPrompts.push('Faça um resumo da agenda de hoje e dos próximos dias.')
    quickPrompts.push(
      'Quais itens de estoque estão abaixo do mínimo ou próximos do vencimento?',
    )
    if (profile.role === 'admin') {
      quickPrompts.push(
        'Faça um resumo financeiro do mês atual (recebido, a receber, atrasos e despesas).',
      )
    } else if (profile.role === 'receptionist') {
      quickPrompts.push(
        'Faça um resumo das contas a receber e valores em atraso deste mês.',
      )
    }
  }

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || isSending || !isOnline) return

    setError(null)
    const userMsg: AiChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    }

    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)
    setInput('')
    setIsSending(true)

    try {
      const {
        reply,
        proposedActions,
        error: apiErr,
      } = await askClinicAi({
        messages: nextHistory.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        patientId,
        currentPath: location.pathname,
      })

      if (apiErr || !reply) {
        setError(apiErr ?? 'Não foi possível obter resposta da IA.')
        return
      }

      const assistantMsg: AiChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: reply,
        createdAt: new Date().toISOString(),
        proposedActions:
          proposedActions && proposedActions.length > 0
            ? proposedActions
            : undefined,
      }
      setMessages((prev) => [...prev, assistantMsg])
    } finally {
      setIsSending(false)
    }
  }

  const handleApplyActions = async (msg: AiChatMessage) => {
    if (
      !msg.proposedActions ||
      msg.proposedActions.length === 0 ||
      !clinic?.id ||
      !patientId ||
      !user?.id ||
      isWriteLocked
    ) {
      return
    }

    setError(null)
    setApplyingMsgId(msg.id)
    try {
      await applyAiProposedActions({
        actions: msg.proposedActions,
        clinicId: clinic.id,
        patientId,
        userId: user.id,
        dentistId: profile.id,
      })

      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, applied: true } : m)),
      )

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['patient-odontogram', clinic.id, patientId],
        }),
        queryClient.invalidateQueries({
          queryKey: ['clinical-notes', clinic.id, patientId],
        }),
      ])
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setApplyingMsgId(null)
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    void sendPrompt(input)
  }

  const handleCopy = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content)
      setCopiedId(id)
      window.setTimeout(() => setCopiedId(null), 1800)
    } catch {
      // Ignora caso navegador bloqueie clipboard
    }
  }

  return (
    <>
      {/* Botão Flutuante Discreto */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir Assistente IA"
          className="fixed bottom-24 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-[#112A34] px-4 py-3 text-sm font-bold text-white shadow-[0_14px_30px_-10px_rgba(17,42,52,0.55)] transition-all hover:bg-[#1E7569] hover:scale-[1.02] cursor-pointer md:bottom-6 md:right-6"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#259688] text-white">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <span>Assistente IA</span>
        </button>
      )}

      {/* Drawer Lateral */}
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#112A34]/25 backdrop-blur-[2px]">
          <div
            role="dialog"
            aria-label="Copiloto Clínico de IA"
            className="flex h-full w-full max-w-md flex-col border-l border-[#D5E0DE] bg-white shadow-2xl"
          >
            {/* Cabeçalho */}
            <div className="flex items-start justify-between gap-3 border-b border-[#D5E0DE] bg-[#EBF3F1]/75 px-5 py-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#259688] text-white shadow-xs">
                  <Sparkles className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#112A34]">
                    Copiloto Clínico IA
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <Badge variant="teal">{ROLE_LABELS[profile.role]}</Badge>
                    {patientId && (
                      <Badge variant="petrol">
                        <UserRound className="h-3 w-3" />
                        Ficha aberta
                      </Badge>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([])
                      setError(null)
                    }}
                    title="Limpar conversa"
                    aria-label="Limpar conversa"
                    className="rounded-full p-2 text-[#6C7A78] hover:bg-white hover:text-[#112A34] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Fechar Assistente IA"
                  className="rounded-full p-2 text-[#6C7A78] hover:bg-white hover:text-[#112A34] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Corpo de Mensagens */}
            <div
              ref={scrollRef}
              className="flex-1 space-y-4 overflow-y-auto px-5 py-5 bg-[#F8FBFA]"
            >
              {!isOnline && (
                <NoticeBanner
                  tone="warning"
                  title="Você está offline"
                  description="O Assistente de IA precisa de conexão com a internet para consultar o servidor com segurança."
                />
              )}

              {messages.length === 0 && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[#D5E0DE] bg-[#EBF3F1] p-4">
                    <p className="text-sm font-bold text-[#1E7569]">
                      Olá, {profile.full_name}!
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#1E7569]/90">
                      Descreva procedimentos ou achados com a ficha de um paciente aberta e eu preparo automaticamente as marcações no <strong>Odontograma</strong> e na <strong>Evolução Clínica</strong> para você aplicar em 1 clique.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6C7A78]">
                      Atalhos rápidos
                    </p>
                    <div className="space-y-2">
                      {quickPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          disabled={!isOnline || isSending}
                          onClick={() => void sendPrompt(prompt)}
                          className="w-full rounded-xl border border-[#D5E0DE] bg-white px-3.5 py-2.5 text-left text-xs font-medium text-[#112A34] transition-colors hover:border-[#259688] hover:bg-[#EBF3F1]/60 disabled:opacity-50 cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.role === 'user'
                      ? 'flex justify-end'
                      : 'flex justify-start'
                  }
                >
                  <div
                    className={
                      msg.role === 'user'
                        ? 'max-w-[85%] rounded-2xl rounded-br-md bg-[#112A34] px-4 py-2.5 text-sm text-white'
                        : 'max-w-[94%] rounded-2xl rounded-bl-md border border-[#D5E0DE] bg-white px-4 py-3 text-sm text-[#112A34] shadow-xs space-y-3'
                    }
                  >
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {msg.content}
                    </p>

                    {/* Cartão de Ações Propostas (Autonomia IA) */}
                    {msg.role === 'assistant' &&
                      msg.proposedActions &&
                      msg.proposedActions.length > 0 && (
                        <div className="rounded-xl border border-[#259688]/35 bg-[#EBF3F1]/75 p-3 space-y-2.5">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E7569]">
                            <Wand2 className="h-3.5 w-3.5" />
                            <span>
                              Ações prontas para aplicar (
                              {msg.proposedActions.length})
                            </span>
                          </div>

                          <ul className="space-y-1.5">
                            {msg.proposedActions.map((act, idx) => (
                              <li
                                key={idx}
                                className="rounded-lg border border-[#D5E0DE] bg-white px-2.5 py-1.5 text-xs text-[#112A34]"
                              >
                                <p className="font-bold">
                                  {summarizeAction(act)}
                                </p>
                                {act.type === 'odontogram_mark' &&
                                  act.notes && (
                                    <p className="mt-0.5 text-[11px] text-[#6C7A78]">
                                      {act.notes}
                                    </p>
                                  )}
                                {act.type === 'clinical_note' && (
                                  <p className="mt-0.5 text-[11px] text-[#6C7A78]">
                                    {act.description}
                                  </p>
                                )}
                              </li>
                            ))}
                          </ul>

                          {msg.applied ? (
                            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E7569]">
                              <CheckCircle2 className="h-4 w-4 text-[#259688]" />
                              Aplicado automaticamente no prontuário!
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              variant="primary"
                              className="w-full"
                              disabled={
                                isWriteLocked ||
                                !patientId ||
                                applyingMsgId === msg.id
                              }
                              onClick={() => void handleApplyActions(msg)}
                            >
                              <Wand2 className="h-3.5 w-3.5" />
                              {applyingMsgId === msg.id
                                ? 'Aplicando...'
                                : 'Aplicar no Odontograma / Prontuário'}
                            </Button>
                          )}
                        </div>
                      )}

                    {msg.role === 'assistant' && (
                      <div className="flex justify-end border-t border-[#EBF3F1] pt-2">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[#1E7569] hover:bg-[#EBF3F1] cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copiar texto
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {isSending && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-2xl border border-[#D5E0DE] bg-white px-4 py-2.5 text-xs font-medium text-[#6C7A78]">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-[#259688]" />
                    Analisando dados do consultório...
                  </div>
                </div>
              )}

              {error && (
                <NoticeBanner
                  tone="danger"
                  title="Não foi possível consultar a IA"
                  description={error}
                  onDismiss={() => setError(null)}
                />
              )}
            </div>

            {/* Campo de Pergunta */}
            <form
              onSubmit={handleSubmit}
              className="border-t border-[#D5E0DE] bg-white p-4"
            >
              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      void sendPrompt(input)
                    }
                  }}
                  placeholder={
                    isOnline
                      ? 'Ex.: Marcar cárie MO no 16, canal a fazer no 26 e dente 38 ausente...'
                      : 'Conecte-se à internet para usar a IA...'
                  }
                  disabled={!isOnline || isSending}
                  className="flex-1 resize-none rounded-xl border border-[#D5E0DE] bg-[#F8FBFA] px-3.5 py-2 text-sm text-[#112A34] placeholder:text-[#6C7A78]/75 focus:border-[#259688] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#259688]/25 disabled:opacity-50"
                />
                <Button
                  type="submit"
                  size="md"
                  variant="primary"
                  disabled={!isOnline || isSending || input.trim().length === 0}
                  aria-label="Enviar mensagem"
                  className="h-10 w-10 shrink-0 px-0"
                >
                  {isOnline ? (
                    <Send className="h-4 w-4" />
                  ) : (
                    <WifiOff className="h-4 w-4" />
                  )}
                </Button>
              </div>
              <p className="mt-2 text-[11px] text-[#6C7A78]">
                A IA propõe as marcações e você confirma em 1 clique antes de gravar no prontuário.
              </p>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
