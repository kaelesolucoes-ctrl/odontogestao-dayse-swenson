import { onlyDigits } from '@/lib/format'

export function normalizeBrazilianPhone(phone: string): string | null {
  const digits = onlyDigits(phone)
  if (digits.length < 10) return null
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`
  }
  return digits
}

export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const normalized = normalizeBrazilianPhone(phone)
  if (!normalized) return null
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`
}

export interface WhatsAppTemplate {
  id: string
  label: string
  buildMessage: (patientName: string, clinicName: string) => string
}

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName
}

export const WHATSAPP_PATIENT_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: 'greeting',
    label: 'Saudação inicial',
    buildMessage: (patientName, clinicName) =>
      `Olá, ${firstName(patientName)}! Tudo bem? Aqui é da equipe ${clinicName}. Como podemos ajudar hoje?`,
  },
  {
    id: 'return',
    label: 'Lembrete de retorno',
    buildMessage: (patientName, clinicName) =>
      `Olá, ${firstName(patientName)}! Tudo bem? Passando para lembrar do seu retorno preventivo aqui na ${clinicName}. Gostaria de verificar os melhores horários?`,
  },
  {
    id: 'postOp',
    label: 'Acompanhamento pós-atendimento',
    buildMessage: (patientName, clinicName) =>
      `Olá, ${firstName(patientName)}! Aqui é da ${clinicName}. Gostaríamos de saber como você está se sentindo após o último atendimento.`,
  },
]

export function buildAppointmentConfirmationMessage(params: {
  patientName: string
  clinicName: string
  dentistName: string
  startsAt: string
}): string {
  const date = new Date(params.startsAt)
  const dateStr = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  }).format(date)
  const weekdayStr = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
  }).format(date)
  const timeStr = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)

  return `Olá, ${firstName(params.patientName)}! Tudo bem? Passando para confirmar sua consulta na *${params.clinicName}* (${params.dentistName}) no dia *${dateStr}* (${weekdayStr}) às *${timeStr}*. Podemos confirmar sua presença?`
}

export function buildPaymentReminderMessage(params: {
  patientName: string
  clinicName: string
  description: string
  amountFormatted: string
  dueDateBR: string
  installmentLabel?: string
  isOverdue: boolean
}): string {
  const parcela = params.installmentLabel ? ` (${params.installmentLabel})` : ''
  if (params.isOverdue) {
    return `Olá, ${firstName(params.patientName)}! Tudo bem? Aqui é da *${params.clinicName}*. Identificamos que a parcela de *${params.description}*${parcela}, no valor de *${params.amountFormatted}* com vencimento em *${params.dueDateBR}*, segue em aberto. Podemos ajudar com a chave Pix ou outra forma de pagamento?`
  }

  return `Olá, ${firstName(params.patientName)}! Aqui é da *${params.clinicName}*. Passando para lembrar do vencimento em *${params.dueDateBR}* referente a *${params.description}*${parcela}, no valor de *${params.amountFormatted}*. Qualquer dúvida, estamos à disposição!`
}

export function buildBirthdayGreetingMessage(
  patientName: string,
  clinicName: string,
): string {
  return `Olá, ${firstName(patientName)}! Toda a equipe da *${clinicName}* deseja um feliz aniversário, com muita saúde, alegrias e sorrisos!`
}
