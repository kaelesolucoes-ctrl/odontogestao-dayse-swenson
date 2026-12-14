import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useOfflineSync } from '@/contexts/OfflineSyncContext'
import {
  evaluateSubscriptionAccess,
  loadLicenseSnapshot,
  saveLicenseSnapshot,
  type LicenseAccessState,
} from '@/lib/licensing'
import { supabase } from '@/lib/supabase'
import type { ClinicSubscription } from '@/types/database'

interface SubscriptionContextValue {
  subscription: ClinicSubscription | null
  accessState: LicenseAccessState
  isWriteLocked: boolean
  daysRemainingInPeriod: number
  graceDaysRemaining: number
  reason: string | null
  activeUsersCount: number
  maxActiveUsers: number
  canAddActiveUser: boolean
  migrationPending: boolean
  isChecking: boolean
  lastVerifiedAt: string | null
  refreshSubscription: () => Promise<void>
  redeemLicenseKey: (key: string) => Promise<{ error: string | null }>
}

const SubscriptionContext = createContext<SubscriptionContextValue | undefined>(
  undefined,
)

const REVERIFY_INTERVAL_MS = 15 * 60 * 1000

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { clinic, profile } = useAuth()
  const { isOnline } = useOfflineSync()

  const [subscription, setSubscription] = useState<ClinicSubscription | null>(
    null,
  )
  const [activeUsersCount, setActiveUsersCount] = useState(1)
  const [lastVerifiedAt, setLastVerifiedAt] = useState<string | null>(null)
  const [migrationPending, setMigrationPending] = useState(false)
  const [isChecking, setIsChecking] = useState(false)

  const refreshSubscription = useCallback(async () => {
    if (!clinic?.id || !profile) {
      setSubscription(null)
      return
    }

    const cached = loadLicenseSnapshot(clinic.id)
    if (cached && !subscription) {
      setSubscription(cached.subscription)
      setLastVerifiedAt(cached.savedAt)
    }

    if (!supabase || !isOnline) {
      return
    }

    setIsChecking(true)
    try {
      const [{ data: subData, error: subErr }, { count: usersCount }] =
        await Promise.all([
          supabase
            .from('clinic_subscriptions')
            .select('*')
            .eq('clinic_id', clinic.id)
            .maybeSingle<ClinicSubscription>(),
          supabase
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .eq('clinic_id', clinic.id)
            .eq('is_active', true),
        ])

      if (typeof usersCount === 'number') {
        setActiveUsersCount(usersCount)
      }

      if (subErr) {
        if (subErr.code === '42P01' || subErr.code === 'PGRST205') {
          setMigrationPending(true)
        }
        return
      }

      setMigrationPending(false)
      if (subData) {
        setSubscription(subData)
        const verifiedNow = new Date().toISOString()
        setLastVerifiedAt(verifiedNow)
        saveLicenseSnapshot(subData)
      }
    } finally {
      setIsChecking(false)
    }
  }, [clinic?.id, isOnline, profile, subscription])

  useEffect(() => {
    if (!clinic?.id || !profile) {
      setSubscription(null)
      setLastVerifiedAt(null)
      setMigrationPending(false)
      return
    }

    void refreshSubscription()
    const timer = window.setInterval(() => {
      void refreshSubscription()
    }, REVERIFY_INTERVAL_MS)

    return () => window.clearInterval(timer)
  }, [clinic?.id, profile, isOnline, refreshSubscription])

  const redeemLicenseKey = useCallback(
    async (key: string): Promise<{ error: string | null }> => {
      if (!supabase) {
        return { error: 'Supabase não configurado neste ambiente.' }
      }
      if (!isOnline) {
        return { error: 'Conecte-se à internet para validar a chave de licença.' }
      }

      const clean = key.trim().toUpperCase()
      if (!clean) {
        return { error: 'Informe a chave de licença.' }
      }

      const { data, error } = await supabase.rpc('redeem_license_key', {
        p_key: clean,
      })

      if (error) {
        return { error: error.message }
      }

      if (data) {
        const updated = data as ClinicSubscription
        setSubscription(updated)
        setLastVerifiedAt(new Date().toISOString())
        saveLicenseSnapshot(updated)
      }

      await refreshSubscription()
      return { error: null }
    },
    [isOnline, refreshSubscription],
  )

  const evaluation = useMemo(
    () =>
      evaluateSubscriptionAccess(subscription, {
        isOnline,
        lastVerifiedAt,
      }),
    [subscription, isOnline, lastVerifiedAt],
  )

  const maxActiveUsers = subscription?.max_active_users ?? 5
  const canAddActiveUser = activeUsersCount < maxActiveUsers

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      subscription,
      accessState: evaluation.accessState,
      isWriteLocked: evaluation.isWriteLocked,
      daysRemainingInPeriod: evaluation.daysRemainingInPeriod,
      graceDaysRemaining: evaluation.graceDaysRemaining,
      reason: evaluation.reason,
      activeUsersCount,
      maxActiveUsers,
      canAddActiveUser,
      migrationPending,
      isChecking,
      lastVerifiedAt,
      refreshSubscription,
      redeemLicenseKey,
    }),
    [
      subscription,
      evaluation,
      activeUsersCount,
      maxActiveUsers,
      canAddActiveUser,
      migrationPending,
      isChecking,
      lastVerifiedAt,
      refreshSubscription,
      redeemLicenseKey,
    ],
  )

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
    </SubscriptionContext.Provider>
  )
}

export function useSubscription(): SubscriptionContextValue {
  const ctx = useContext(SubscriptionContext)
  if (!ctx) {
    throw new Error(
      'useSubscription deve ser usado dentro de SubscriptionProvider.',
    )
  }
  return ctx
}
