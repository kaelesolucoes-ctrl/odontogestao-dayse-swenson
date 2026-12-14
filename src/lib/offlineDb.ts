import Dexie, { type Table } from 'dexie'
import type {
  AppointmentStatus,
  AppointmentWithRelations,
  Patient,
  Profile,
} from '@/types/database'

export interface CachedAppointment extends AppointmentWithRelations {
  _pendingSync?: boolean
}

export type CachedDentist = Pick<Profile, 'id' | 'full_name' | 'cro' | 'role'>

export type OutboxActionType =
  | 'create_patient'
  | 'create_appointment'
  | 'update_appointment_status'

export interface OutboxItem {
  localId?: number
  clinicId: string
  type: OutboxActionType
  label: string
  payload: Record<string, unknown>
  status: 'pending' | 'failed'
  errorMessage?: string
  createdAt: string
}

class OdontoOfflineDatabase extends Dexie {
  cachedPatients!: Table<Patient, string>
  cachedAppointments!: Table<CachedAppointment, string>
  cachedDentists!: Table<CachedDentist & { clinic_id: string }, string>
  outbox!: Table<OutboxItem, number>

  constructor() {
    super('odontogestao_offline_v1')
    this.version(1).stores({
      cachedPatients: 'id, clinic_id, full_name',
      cachedAppointments: 'id, clinic_id, starts_at',
      cachedDentists: 'id, clinic_id',
      outbox: '++localId, clinicId, type, status, createdAt',
    })
  }
}

export const offlineDb = new OdontoOfflineDatabase()

export async function savePatientsCache(
  clinicId: string,
  patients: Patient[],
): Promise<void> {
  try {
    await offlineDb.transaction('rw', offlineDb.cachedPatients, async () => {
      // Preserva pacientes recém-criados offline que ainda não estão no servidor
      const serverIds = new Set(patients.map((p) => p.id))
      const pendingOutbox = await offlineDb.outbox
        .where('clinicId')
        .equals(clinicId)
        .filter((item) => item.type === 'create_patient')
        .toArray()
      const pendingPatientIds = new Set(
        pendingOutbox.map((item) => String(item.payload.id ?? '')),
      )

      const existing = await offlineDb.cachedPatients
        .where('clinic_id')
        .equals(clinicId)
        .toArray()

      const idsToDelete = existing
        .filter((p) => !serverIds.has(p.id) && !pendingPatientIds.has(p.id))
        .map((p) => p.id)

      if (idsToDelete.length > 0) {
        await offlineDb.cachedPatients.bulkDelete(idsToDelete)
      }
      if (patients.length > 0) {
        await offlineDb.cachedPatients.bulkPut(patients)
      }
    })
  } catch {
    // Falha silenciosa de cache não deve interromper uso online
  }
}

export async function getPatientsCache(clinicId: string): Promise<Patient[]> {
  try {
    const rows = await offlineDb.cachedPatients
      .where('clinic_id')
      .equals(clinicId)
      .toArray()
    return rows.sort((a, b) => a.full_name.localeCompare(b.full_name))
  } catch {
    return []
  }
}

export async function upsertCachedPatient(patient: Patient): Promise<void> {
  try {
    await offlineDb.cachedPatients.put(patient)
  } catch {
    // noop
  }
}

export async function saveAppointmentsCache(
  clinicId: string,
  rangeStartISO: string,
  rangeEndISO: string,
  appointments: AppointmentWithRelations[],
): Promise<void> {
  try {
    await offlineDb.transaction('rw', offlineDb.cachedAppointments, async () => {
      const existingInRange = await offlineDb.cachedAppointments
        .where('clinic_id')
        .equals(clinicId)
        .filter(
          (a) => a.starts_at >= rangeStartISO && a.starts_at < rangeEndISO,
        )
        .toArray()

      const serverIds = new Set(appointments.map((a) => a.id))
      const toDelete = existingInRange
        .filter((a) => !a._pendingSync && !serverIds.has(a.id))
        .map((a) => a.id)

      if (toDelete.length > 0) {
        await offlineDb.cachedAppointments.bulkDelete(toDelete)
      }

      // Não sobrescrever um agendamento com alteração de status pendente na fila
      const pendingStatusIds = new Set(
        existingInRange.filter((a) => a._pendingSync).map((a) => a.id),
      )

      const toPut = appointments
        .filter((a) => !pendingStatusIds.has(a.id))
        .map((a) => ({ ...a, _pendingSync: false }))

      if (toPut.length > 0) {
        await offlineDb.cachedAppointments.bulkPut(toPut)
      }
    })
  } catch {
    // noop
  }
}

export async function getAppointmentsCache(
  clinicId: string,
  rangeStartISO: string,
  rangeEndISO: string,
): Promise<CachedAppointment[]> {
  try {
    const rows = await offlineDb.cachedAppointments
      .where('clinic_id')
      .equals(clinicId)
      .filter((a) => a.starts_at >= rangeStartISO && a.starts_at < rangeEndISO)
      .toArray()
    return rows.sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  } catch {
    return []
  }
}

export async function upsertCachedAppointment(
  appt: CachedAppointment,
): Promise<void> {
  try {
    await offlineDb.cachedAppointments.put(appt)
  } catch {
    // noop
  }
}

export async function updateCachedAppointmentStatus(
  id: string,
  status: AppointmentStatus,
): Promise<void> {
  try {
    await offlineDb.cachedAppointments.update(id, {
      status,
      _pendingSync: true,
    })
  } catch {
    // noop
  }
}

export async function saveDentistsCache(
  clinicId: string,
  dentists: CachedDentist[],
): Promise<void> {
  try {
    await offlineDb.transaction('rw', offlineDb.cachedDentists, async () => {
      const existing = await offlineDb.cachedDentists
        .where('clinic_id')
        .equals(clinicId)
        .toArray()
      if (existing.length > 0) {
        await offlineDb.cachedDentists.bulkDelete(existing.map((d) => d.id))
      }
      if (dentists.length > 0) {
        await offlineDb.cachedDentists.bulkPut(
          dentists.map((d) => ({ ...d, clinic_id: clinicId })),
        )
      }
    })
  } catch {
    // noop
  }
}

export async function getDentistsCache(
  clinicId: string,
): Promise<CachedDentist[]> {
  try {
    const rows = await offlineDb.cachedDentists
      .where('clinic_id')
      .equals(clinicId)
      .toArray()
    return rows.sort((a, b) => a.full_name.localeCompare(b.full_name))
  } catch {
    return []
  }
}

export async function enqueueOfflineAction(
  item: Omit<OutboxItem, 'localId' | 'status' | 'createdAt'>,
): Promise<number> {
  return offlineDb.outbox.add({
    ...item,
    status: 'pending',
    createdAt: new Date().toISOString(),
  })
}

export async function clearReadCachesIfSafe(): Promise<void> {
  try {
    const outboxCount = await offlineDb.outbox.count()
    if (outboxCount > 0) return
    await offlineDb.transaction(
      'rw',
      offlineDb.cachedPatients,
      offlineDb.cachedAppointments,
      offlineDb.cachedDentists,
      async () => {
        await offlineDb.cachedPatients.clear()
        await offlineDb.cachedAppointments.clear()
        await offlineDb.cachedDentists.clear()
      },
    )
  } catch {
    // noop
  }
}
