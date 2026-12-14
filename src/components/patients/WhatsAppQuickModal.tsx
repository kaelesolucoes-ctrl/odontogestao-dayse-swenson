import { useEffect, useState } from 'react'
import { AlertCircle, ExternalLink, MessageCircle, X } from 'lucide-react'
import { formatPhone } from '@/lib/format'
import { buildWhatsAppUrl, WHATSAPP_PATIENT_TEMPLATES } from '@/lib/whatsapp'
import { Button } from '@/components/ui/Button'
import { Label } from '@/components/ui/Label'
import { Textarea } from '@/components/ui/Textarea'

interface WhatsAppQuickModalProps {
  isOpen: boolean
  onClose: () => void
  patientName: string
  patientPhone: string
  clinicName: string
}

export function WhatsAppQuickModal({
  isOpen,
  onClose,
  patientName,
  patientPhone,
  clinicName,
}: WhatsAppQuickModalProps) {
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    WHATSAPP_PATIENT_TEMPLATES[0].id,
  )
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!isOpen) return
    const first = WHATSAPP_PATIENT_TEMPLATES[0]
    setSelectedTemplateId(first.id)
    setMessage(first.buildMessage(patientName, clinicName))
  }, [isOpen, patientName, clinicName])

  if (!isOpen) return null

  const handleSelectTemplate = (templateId: string) => {
    const found = WHATSAPP_PATIENT_TEMPLATES.find((t) => t.id === templateId)
    if (!found) return
    setSelectedTemplateId(found.id)
    setMessage(found.buildMessage(patientName, clinicName))
  }

  const waUrl = buildWhatsAppUrl(patientPhone, message)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="whatsapp-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-[24px] border border-sand-soft bg-ivory-surface p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-mist text-sage-700">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="whatsapp-modal-title"
                className="text-base font-semibold text-ink"
              >
                Enviar WhatsApp para {patientName}
              </h2>
              <p className="text-xs text-ink-muted">
                Telefone: {formatPhone(patientPhone)} • Abre direto no WhatsApp sem custo
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="rounded-full p-1.5 text-ink-muted hover:bg-ivory hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <Label>Modelo de mensagem</Label>
          <div className="flex flex-wrap gap-2">
            {WHATSAPP_PATIENT_TEMPLATES.map((template) => {
              const active = selectedTemplateId === template.id
              return (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => handleSelectTemplate(template.id)}
                  className={
                    active
                      ? 'rounded-full border border-sage-600 bg-sage-600 px-3.5 py-1.5 text-xs font-medium text-white cursor-pointer'
                      : 'rounded-full border border-sand bg-ivory-surface px-3.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-ivory cursor-pointer'
                  }
                >
                  {template.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="wa-message">
            Mensagem (pode editar antes de enviar)
          </Label>
          <Textarea
            id="wa-message"
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>

        {!waUrl && (
          <div className="flex items-start gap-2 rounded-2xl border border-[#F2D9AE] bg-[#FFF6E6] p-3 text-xs text-[#875914]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#A67432]" />
            <span>
              Telefone inválido para abrir no WhatsApp. Edite o cadastro do paciente informando DDD + número (ex.: 11999998888).
            </span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          {waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-sage-600 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-sage-700"
            >
              <ExternalLink className="h-4 w-4" />
              Abrir no WhatsApp
            </a>
          ) : (
            <Button disabled>Abrir no WhatsApp</Button>
          )}
        </div>
      </div>
    </div>
  )
}
