-- ============================================================================
-- ETAPA 3: Agenda de Consultas, Prevenção de Conflitos e Tempo Real (RLS)
-- Execute este arquivo no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- 1. Tipo enumerado para status do agendamento
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'appointment_status') THEN
    CREATE TYPE public.appointment_status AS ENUM (
      'scheduled',
      'confirmed',
      'in_progress',
      'completed',
      'no_show',
      'canceled'
    );
  END IF;
END
$$;

-- 2. Tabela de Agendamentos
CREATE TABLE IF NOT EXISTS public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics (id) ON DELETE CASCADE,
  patient_id uuid NOT NULL REFERENCES public.patients (id) ON DELETE RESTRICT,
  dentist_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status public.appointment_status NOT NULL DEFAULT 'scheduled',
  procedure_type text,
  notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_appointments_valid_range CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_appointments_clinic_starts
  ON public.appointments (clinic_id, starts_at);

CREATE INDEX IF NOT EXISTS idx_appointments_dentist_range
  ON public.appointments (dentist_id, starts_at, ends_at);

CREATE INDEX IF NOT EXISTS idx_appointments_patient
  ON public.appointments (patient_id, starts_at DESC);

DROP TRIGGER IF EXISTS trg_appointments_updated_at ON public.appointments;
CREATE TRIGGER trg_appointments_updated_at
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Trigger para impedir choque de horário no mesmo dentista
CREATE OR REPLACE FUNCTION public.prevent_appointment_overlap()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IN ('canceled', 'no_show') THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.appointments a
    WHERE a.clinic_id = NEW.clinic_id
      AND a.dentist_id = NEW.dentist_id
      AND a.id <> NEW.id
      AND a.status NOT IN ('canceled', 'no_show')
      AND a.starts_at < NEW.ends_at
      AND a.ends_at > NEW.starts_at
  ) THEN
    RAISE EXCEPTION 'Conflito de horário: este dentista já possui um atendimento neste intervalo.'
      USING ERRCODE = '23P01';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_appointments_no_overlap ON public.appointments;
CREATE TRIGGER trg_appointments_no_overlap
  BEFORE INSERT OR UPDATE ON public.appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_appointment_overlap();

-- 4. Row Level Security (RLS)
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS appointments_select_clinic ON public.appointments;
CREATE POLICY appointments_select_clinic
  ON public.appointments
  FOR SELECT
  TO authenticated
  USING (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS appointments_insert_allowed ON public.appointments;
CREATE POLICY appointments_insert_allowed
  ON public.appointments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND (
      public.get_my_role() IN ('admin', 'receptionist')
      OR (public.get_my_role() = 'dentist' AND dentist_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS appointments_update_allowed ON public.appointments;
CREATE POLICY appointments_update_allowed
  ON public.appointments
  FOR UPDATE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND (
      public.get_my_role() IN ('admin', 'receptionist')
      OR (public.get_my_role() = 'dentist' AND dentist_id = auth.uid())
    )
  )
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND (
      public.get_my_role() IN ('admin', 'receptionist')
      OR (public.get_my_role() = 'dentist' AND dentist_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS appointments_delete_admin ON public.appointments;
CREATE POLICY appointments_delete_admin
  ON public.appointments
  FOR DELETE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
  );

-- 5. Habilitar Realtime na tabela de agendamentos (PC e celular sincronizam na hora)
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.appointments;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END
$$;
