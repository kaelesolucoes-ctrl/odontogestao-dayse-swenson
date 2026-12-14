-- ============================================================================
-- ETAPA 2: Pacientes, Anamnese e Evolução Clínica Imutável (LGPD + RLS)
-- Execute este arquivo no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- 1. Tabela de Pacientes
CREATE TABLE IF NOT EXISTS public.patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics (id) ON DELETE CASCADE,
  full_name text NOT NULL,
  cpf text,
  birth_date date,
  phone text NOT NULL,
  email text,
  address text,
  guardian_name text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_patients_clinic_name
  ON public.patients (clinic_id, full_name);

CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_clinic_cpf
  ON public.patients (clinic_id, cpf)
  WHERE cpf IS NOT NULL AND cpf <> '';

DROP TRIGGER IF EXISTS trg_patients_updated_at ON public.patients;
CREATE TRIGGER trg_patients_updated_at
  BEFORE UPDATE ON public.patients
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS patients_select_clinic ON public.patients;
CREATE POLICY patients_select_clinic
  ON public.patients
  FOR SELECT
  TO authenticated
  USING (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS patients_insert_clinic ON public.patients;
CREATE POLICY patients_insert_clinic
  ON public.patients
  FOR INSERT
  TO authenticated
  WITH CHECK (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS patients_update_clinic ON public.patients;
CREATE POLICY patients_update_clinic
  ON public.patients
  FOR UPDATE
  TO authenticated
  USING (clinic_id = public.get_my_clinic_id())
  WITH CHECK (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS patients_delete_admin ON public.patients;
CREATE POLICY patients_delete_admin
  ON public.patients
  FOR DELETE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
  );

-- 2. Tabela de Anamnese (1 ficha por paciente; acesso restrito a Admin e Dentista)
CREATE TABLE IF NOT EXISTS public.patient_anamneses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics (id) ON DELETE CASCADE,
  patient_id uuid NOT NULL UNIQUE REFERENCES public.patients (id) ON DELETE CASCADE,
  has_allergies boolean NOT NULL DEFAULT false,
  allergies_details text,
  uses_medications boolean NOT NULL DEFAULT false,
  medications_details text,
  has_chronic_disease boolean NOT NULL DEFAULT false,
  chronic_disease_details text,
  is_pregnant_or_lactating boolean NOT NULL DEFAULT false,
  has_bleeding_disorder boolean NOT NULL DEFAULT false,
  is_smoker boolean NOT NULL DEFAULT false,
  previous_dental_issues text,
  general_observations text,
  updated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_anamneses_clinic_patient
  ON public.patient_anamneses (clinic_id, patient_id);

DROP TRIGGER IF EXISTS trg_patient_anamneses_updated_at ON public.patient_anamneses;
CREATE TRIGGER trg_patient_anamneses_updated_at
  BEFORE UPDATE ON public.patient_anamneses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.patient_anamneses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS anamneses_select_clinical ON public.patient_anamneses;
CREATE POLICY anamneses_select_clinical
  ON public.patient_anamneses
  FOR SELECT
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'dentist')
  );

DROP POLICY IF EXISTS anamneses_insert_clinical ON public.patient_anamneses;
CREATE POLICY anamneses_insert_clinical
  ON public.patient_anamneses
  FOR INSERT
  TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'dentist')
  );

DROP POLICY IF EXISTS anamneses_update_clinical ON public.patient_anamneses;
CREATE POLICY anamneses_update_clinical
  ON public.patient_anamneses
  FOR UPDATE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'dentist')
  )
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'dentist')
  );

-- 3. Tabela de Evolução Clínica (somente inserção / imutável; acesso restrito a Admin e Dentista)
CREATE TABLE IF NOT EXISTS public.clinical_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics (id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients (id) ON DELETE CASCADE,
  dentist_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  procedure_title text NOT NULL,
  tooth_region text,
  description text NOT NULL,
  is_addendum boolean NOT NULL DEFAULT false,
  performed_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clinical_notes_patient_date
  ON public.clinical_notes (patient_id, performed_at DESC);

ALTER TABLE public.clinical_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clinical_notes_select_clinical ON public.clinical_notes;
CREATE POLICY clinical_notes_select_clinical
  ON public.clinical_notes
  FOR SELECT
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'dentist')
  );

-- Sem políticas de UPDATE nem DELETE para garantir imutabilidade do prontuário.
-- Correções devem ser lançadas como novos registros com is_addendum = true.
DROP POLICY IF EXISTS clinical_notes_insert_clinical ON public.clinical_notes;
CREATE POLICY clinical_notes_insert_clinical
  ON public.clinical_notes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'dentist')
    AND created_by = auth.uid()
  );
