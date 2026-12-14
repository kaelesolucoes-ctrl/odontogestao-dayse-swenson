import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/contexts/AuthContext'
import {
  enqueueOfflineAction,
  offlineDb,
  type OutboxActionType,
  type OutboxItem,
} from '@/lib/offlineDb'
import { supabase } from '@/lib/supabase'

interface OfflineSyncContextValue {
  isOnline: boolean
  outboxItems: OutboxItem[]
  pendingCount: number
  failedCount: number
  isSyncing: boolean
  lastSyncAt: string | null
  enqueueAction: (params: {
    type: OutboxActionType
    label: string
    payload: Record<string, unknown>
  }) => Promise<void>
  syncNow: () => Promise<void>
  retryItem: (localId: number) => Promise<void>
  discardItem: (item: OutboxItem) => Promise<void>
  refreshOutbox: () => Promise<void>
}

const OfflineSyncContext = createContext<OfflineSyncContextValue | undefined>(
  undefined,
)

export function OfflineSyncProvider({ children }: { children: ReactNode }) {
  const { clinic, profile } = useAuth()
  const queryClient = useQueryClient()

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )
  const [outboxItems, setOutboxItems] = useState<OutboxItem[]>([])
  const [isSyncing, setIsSyncing] = useState(false)
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null)
  const syncLockRef = useRef(false)

  const refreshOutbox = useCallback(async () => {
    if (!clinic?.id) {
      setOutboxItems([])
      return
    }
    const items = await offlineDb.outbox
      .where('clinicId')
      .equals(clinic.id)
      .sortBy('createdAt')
    setOutboxItems(items)
  }, [clinic?.id])

  useEffect(() => {
    void refreshOutbox()
  }, [refreshOutbox])

  const syncNow = useCallback(async () => {
    if (
      !supabase ||
      !clinic?.id ||
      !profile?.id ||
      !navigator.onLine ||
      syncLockRef.current
    ) {
      return
    }

    const pendingItems = await offlineDb.outbox
      .where('clinicId')
      .equals(clinic.id)
      .filter((item) => item.status === 'pending')
      .sortBy('createdAt')

    if (pendingItems.length === 0) return

    syncLockRef.current = true
    setIsSyncing(true)
    let syncedAny = false

    try {
      for (const item of pendingItems) {
        if (!navigator.onLine) break

        let errorCode: string | undefined
        let errorMessage: string | undefined

        if (item.type === 'create_patient') {
          const { error } = await supabase
            .from('patients')
            .insert(item.payload)
          if (error && error.code !== '23505') {
            errorCode = error.code
            errorMessage = error.message
          }
        } else if (item.type === 'create_appointment') {
          const { error } = await supabase
            .from('appointments')
            .insert(item.payload)
          if (error && error.code !== '23505') {
            errorCode = error.code
            errorMessage =
              error.code === '23P01' ||
              error.message.toLowerCase().includes('conflito de horário')
                ? 'Conflito de horário: este dentista já possui consulta nesse horário.'
                : error.message
          }
        } else if (item.type === 'update_appointment_status') {
          const id = String(item.payload.id ?? '')
          const status = item.payload.status
          const { error } = await supabase
            .from('appointments')
            .update({ status })
            .eq('id', id)
          if (error) {
            errorCode = error.code
            errorMessage =
              error.code === '23P01' ||
              error.message.toLowerCase().includes('conflito de horário')
                ? 'Conflito de horário ao reativar consulta.'
                : error.message
          }
        }

        if (errorMessage) {
          if (item.localId !== undefined) {
            await offlineDb.outbox.update(item.localId, {
              status: 'failed',
              errorMessage: errorCode ? `${errorMessage}` : errorMessage,
            })
          }
        } else {
          syncedAny = true
          if (item.localId !== undefined) {
            await offlineDb.outbox.delete(item.localId)
          }
          if (
            (item.type === 'create_appointment' ||
              item.type === 'update_appointment_status') &&
            typeof item.payload.id === 'string'
          ) {
            await offlineDb.cachedAppointments.update(item.payload.id, {
              _pendingSync: false,
            })
          }
        }
      }

      if (syncedAny) {
        setLastSyncAt(new Date().toISOString())
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['patients'] }),
          queryClient.invalidateQueries({ queryKey: ['agenda-patients'] }),
          queryClient.invalidateQueries({ queryKey: ['appointments'] }),
          queryClient.invalidateQueries({
            queryKey: ['dashboard-appointments'],
          }),
        ])
      }
    } finally {
      syncLockRef.current = false
      setIsSyncing(false)
      await refreshOutbox()
    }
  }, [clinic?.id, profile?.id, queryClient, refreshOutbox])

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      void syncNow()
    }
    const handleOffline = () => {
      setIsOnline(false)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [syncNow])

  useEffect(() => {
    if (isOnline && clinic?.id && profile?.id) {
      void syncNow()
    }
  }, [isOnline, clinic?.id, profile?.id, syncNow])

  const enqueueAction = useCallback(
    async (params: {
      type: OutboxActionType
      label: string
      payload: Record<string, unknown>
    }) => {
      if (!clinic?.id) return
      await enqueueOfflineAction({
        clinicId: clinic.id,
        type: params.type,
        label: params.label,
        payload: params.payload,
      })
      await refreshOutbox()
    },
    [clinic?.id, refreshOutbox],
  )

  const retryItem = useCallback(
    async (localId: number) => {
      await offlineDb.outbox.update(localId, {
        status: 'pending',
        errorMessage: undefined,
      })
      await refreshOutbox()
      await syncNow()
    },
    [refreshOutbox, syncNow],
  )

  const discardItem = useCallback(
    async (item: OutboxItem) => {
      if (item.localId !== undefined) {
        await offlineDb.outbox.delete(item.localId)
      }
      if (
        item.type === 'create_appointment' &&
        typeof item.payload.id === 'string'
      ) {
        await offlineDb.cachedAppointments.delete(item.payload.id)
      } else if (
        item.type === 'create_patient' &&
        typeof item.payload.id === 'string'
      ) {
        await offlineDb.cachedPatients.delete(item.payload.id)
      }
      await refreshOutbox()
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['patients'] }),
        queryClient.invalidateQueries({ queryKey: ['appointments'] }),
      ])
    },
    [queryClient, refreshOutbox],
  )

  const pendingCount = outboxItems.filter((i) => i.status === 'pending').length
  const failedCount = outboxItems.filter((i) => i.status === 'failed').length

  return (
    <OfflineSyncContext.Provider
      value={{
        isOnline,
        outboxItems,
        pendingCount,
        failedCount,
        isSyncing,
        lastSyncAt,
        enqueueAction,
        syncNow,
        retryItem,
        discardItem,
        refreshOutbox,
      }}
    >
      {children}
    </OfflineSyncContext.Provider>
  )
}

export function useOfflineSync(): OfflineSyncContextValue {
  const ctx = useContext(OfflineSyncContext)
  if (!ctx) {
    throw new Error(
      'useOfflineSync deve ser usado dentro de OfflineSyncProvider',
    )
  }
  return ctx
}
