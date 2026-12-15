export type UserRole = 'admin' | 'dentist' | 'receptionist'

export interface Clinic {
  id: string
  name: string
  phone: string | null
  cnpj: string | null
  created_at: string
  updated_at: string
}

export interface Profile {
  id: string
  clinic_id: string
  full_name: string
  email: string
  role: UserRole
  cro: string | null
  commission_rate: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Patient {
  id: string
  clinic_id: string
  full_name: string
  cpf: string | null
  birth_date: string | null
  phone: string
  email: string | null
  address: string | null
  guardian_name: string | null
  notes: string | null
  is_active: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface PatientAnamnesis {
  id: string
  clinic_id: string
  patient_id: string
  has_allergies: boolean
  allergies_details: string | null
  uses_medications: boolean
  medications_details: string | null
  has_chronic_disease: boolean
  chronic_disease_details: string | null
  is_pregnant_or_lactating: boolean
  has_bleeding_disorder: boolean
  is_smoker: boolean
  previous_dental_issues: string | null
  general_observations: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

export interface ClinicalNote {
  id: string
  clinic_id: string
  patient_id: string
  dentist_id: string
  procedure_title: string
  tooth_region: string | null
  description: string
  is_addendum: boolean
  performed_at: string
  created_by: string
  created_at: string
}

export interface ClinicalNoteWithDentist extends ClinicalNote {
  dentist: Pick<Profile, 'id' | 'full_name' | 'cro'> | null
}

export type AppointmentStatus =
  | 'scheduled'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'no_show'
  | 'canceled'

export interface Appointment {
  id: string
  clinic_id: string
  patient_id: string
  dentist_id: string
  starts_at: string
  ends_at: string
  status: AppointmentStatus
  procedure_type: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface AppointmentWithRelations extends Appointment {
  patient: Pick<Patient, 'id' | 'full_name' | 'phone'> | null
  dentist: Pick<Profile, 'id' | 'full_name' | 'cro'> | null
}

export type StockMovementType = 'in' | 'out'

export interface Product {
  id: string
  clinic_id: string
  name: string
  category: string | null
  unit: string
  min_stock: number
  notes: string | null
  is_active: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface ProductBatch {
  id: string
  clinic_id: string
  product_id: string
  batch_number: string
  expiration_date: string | null
  quantity_current: number
  created_at: string
  updated_at: string
}

export interface ProductWithBatches extends Product {
  batches: ProductBatch[]
}

export interface StockMovement {
  id: string
  clinic_id: string
  product_id: string
  batch_id: string
  movement_type: StockMovementType
  quantity: number
  reason: string | null
  created_by: string
  created_at: string
}

export interface StockMovementWithRelations extends StockMovement {
  product: Pick<Product, 'id' | 'name' | 'unit'> | null
  batch: Pick<ProductBatch, 'id' | 'batch_number' | 'expiration_date'> | null
  author: Pick<Profile, 'id' | 'full_name'> | null
}

export type FinancialType = 'income' | 'expense'

export type FinancialStatus = 'pending' | 'paid' | 'canceled'

export type PaymentMethod =
  | 'pix'
  | 'cash'
  | 'credit_card'
  | 'debit_card'
  | 'boleto'
  | 'transfer'
  | 'other'

export interface FinancialTransaction {
  id: string
  clinic_id: string
  type: FinancialType
  description: string
  category: string | null
  amount: number
  due_date: string
  status: FinancialStatus
  paid_at: string | null
  payment_method: PaymentMethod | null
  installment_group_id: string | null
  installment_number: number
  installment_total: number
  patient_id: string | null
  dentist_id: string | null
  commission_rate: number | null
  commission_paid_at: string | null
  notes: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface FinancialTransactionWithRelations
  extends FinancialTransaction {
  patient: Pick<Patient, 'id' | 'full_name' | 'phone'> | null
  dentist: Pick<
    Profile,
    'id' | 'full_name' | 'cro' | 'commission_rate'
  > | null
}

export type SubscriptionPlanCode = 'starter' | 'pro' | 'enterprise'

export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'suspended'
  | 'canceled'

export interface ClinicSubscription {
  id: string
  clinic_id: string
  plan_code: SubscriptionPlanCode
  plan_name: string
  status: SubscriptionStatus
  license_key: string
  max_active_users: number
  grace_days: number
  current_period_end: string
  renewal_url: string | null
  notes: string | null
  last_verified_at: string
  created_at: string
  updated_at: string
}

export type OdontogramRegion =
  | 'root'
  | 'crown'
  | 'occlusal'
  | 'mesial'
  | 'distal'
  | 'vestibular'
  | 'lingual'
  | 'whole'

export type OdontogramCondition =
  | 'caries'
  | 'restoration'
  | 'endodontics'
  | 'fracture'
  | 'lesion'
  | 'extraction'
  | 'implant'
  | 'prosthesis'
  | 'absent'
  | 'observation'

export type OdontogramStatus = 'planned' | 'completed'

export interface OdontogramRecord {
  id: string
  clinic_id: string
  patient_id: string
  tooth_number: number
  region: OdontogramRegion
  condition: OdontogramCondition
  status: OdontogramStatus
  notes: string | null
  dentist_id: string | null
  created_by: string
  created_at: string
  updated_at: string
}
