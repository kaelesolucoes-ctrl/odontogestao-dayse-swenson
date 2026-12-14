import type { ClinicSubscription, SubscriptionStatus } from '@/types/database'

export type LicenseAccessState = 'active' | 'grace_period' | 'blocked'

export interface LicenseEvaluation {
  accessState: LicenseAccessState
  isWriteLocked: boolean
  daysRemainingInPeriod: number
  graceDaysRemaining: number
  reason: string | null
}

export const SUBSCRIPTION_STATUS_META: Record<
  SubscriptionStatus,
  { label: string; badgeVariant: 'teal' | 'amber' | 'rose' | 'slate' }
> = {
  trialing: { label: 'Período de Teste', badgeVariant: 'teal' },
  active: { label: 'Assinatura Ativa', badgeVariant: 'teal' },
  past_due: { label: 'Pagamento Pendente', badgeVariant: 'amber' },
  suspended: { label: 'Suspensa', badgeVariant: 'rose' },
  canceled: { label: 'Cancelada', badgeVariant: 'rose' },
}

const MS_PER_DAY = 1000 * 60 * 60 * 24

function snapshotStorageKey(clinicId: string): string {
  return `odontogestao_license_snapshot_${clinicId}`
}

export interface StoredLicenseSnapshot {
  subscription: ClinicSubscription
  savedAt: string
}

export function saveLicenseSnapshot(subscription: ClinicSubscription): void {
  try {
    const payload: StoredLicenseSnapshot = {
      subscription,
      savedAt: new Date().toISOString(),
    }
    localStorage.setItem(
      snapshotStorageKey(subscription.clinic_id),
      JSON.stringify(payload),
    )
  } catch {
    // Ignora falha de quota em modo privado
  }
}

export function loadLicenseSnapshot(
  clinicId: string,
): StoredLicenseSnapshot | null {
  try {
    const raw = localStorage.getItem(snapshotStorageKey(clinicId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredLicenseSnapshot
    if (!parsed?.subscription?.clinic_id || !parsed.savedAt) return null
    return parsed
  } catch {
    return null
  }
}

export function evaluateSubscriptionAccess(
  subscription: ClinicSubscription | null,
  options: {
    isOnline: boolean
    lastVerifiedAt?: string | null
    now?: Date
  },
): LicenseEvaluation {
  if (!subscription) {
    return {
      accessState: 'active',
      isWriteLocked: false,
      daysRemainingInPeriod: 30,
      graceDaysRemaining: 5,
      reason: null,
    }
  }

  const now = options.now ?? new Date()
  const nowMs = now.getTime()
  const periodEndMs = new Date(subscription.current_period_end).getTime()
  const graceDays = Math.max(0, Number(subscription.grace_days ?? 5))
  const graceEndMs = periodEndMs + graceDays * MS_PER_DAY

  const daysRemainingInPeriod = Math.ceil((periodEndMs - nowMs) / MS_PER_DAY)
  const graceDaysRemaining = Math.max(
    0,
    Math.ceil((graceEndMs - nowMs) / MS_PER_DAY),
  )

  if (
    subscription.status === 'suspended' ||
    subscription.status === 'canceled'
  ) {
    return {
      accessState: 'blocked',
      isWriteLocked: true,
      daysRemainingInPeriod: Math.min(0, daysRemainingInPeriod),
      graceDaysRemaining: 0,
      reason:
        subscription.status === 'canceled'
          ? 'Assinatura cancelada. Renove para liberar novos atendimentos e lançamentos.'
          : 'Assinatura suspensa por inadimplência após o prazo de tolerância.',
    }
  }

  // Se estiver offline há mais tempo do que o período de tolerância, bloqueia escrita até validar online
  if (!options.isOnline && options.lastVerifiedAt) {
    const lastVerifiedMs = new Date(options.lastVerifiedAt).getTime()
    const offlineDays = (nowMs - lastVerifiedMs) / MS_PER_DAY
    if (offlineDays > graceDays) {
      return {
        accessState: 'blocked',
        isWriteLocked: true,
        daysRemainingInPeriod,
        graceDaysRemaining: 0,
        reason: `Sem validação online há mais de ${graceDays} dias. Conecte-se à internet para validar a licença.`,
      }
    }
  }

  if (nowMs > graceEndMs) {
    return {
      accessState: 'blocked',
      isWriteLocked: true,
      daysRemainingInPeriod,
      graceDaysRemaining: 0,
      reason:
        'Mensalidade vencida além do prazo de tolerância. Novos lançamentos foram bloqueados.',
    }
  }

  if (subscription.status === 'past_due' || nowMs > periodEndMs) {
    return {
      accessState: 'grace_period',
      isWriteLocked: false,
      daysRemainingInPeriod: Math.min(0, daysRemainingInPeriod),
      graceDaysRemaining,
      reason:
        graceDaysRemaining > 0
          ? `Assinatura em período de tolerância (${graceDaysRemaining} dia(s) restante(s)). Regularize para evitar bloqueio.`
          : 'Último dia do período de tolerância. Regularize hoje para manter a criação de registros.',
    }
  }

  return {
    accessState: 'active',
    isWriteLocked: false,
    daysRemainingInPeriod: Math.max(0, daysRemainingInPeriod),
    graceDaysRemaining,
    reason: null,
  }
}
