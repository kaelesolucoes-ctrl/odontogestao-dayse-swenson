-- ============================================================================
-- ODONTOGESTÃO v1.0 MVP — SCRIPT CONSOLIDADO PARA AMBIENTE DE PRODUÇÃO
--
-- Este arquivo reúne todas as tabelas, triggers, regras RLS, GRANTs e
-- bloqueios de segurança das Etapas 1 a 7, SEM dados fictícios de teste.
--
-- COMO USAR EM UM NOVO PROJETO SUPABASE DE PRODUÇÃO:
-- 1. Crie um novo projeto no Supabase e abra o SQL Editor -> New query.
-- 2. Cole este arquivo inteiro e clique em Run.
-- 3. Em Authentication -> Users -> Add user, crie o usuário real do
--    Administrador (marcando "Auto Confirm User").
-- 4. Rode um INSERT ligando sua clínica real e esse usuário em `clinics`
--    e `profiles` (veja o modelo comentado no final deste arquivo e em GUIA_PRODUCAO.md).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. FUNDAÇÃO: Perfis, Clínicas e Funções Auxiliares
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('admin', 'dentist', 'receptionist');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.clinics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  cnpj text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  clinic_id uuid NOT NULL REFERENCES public.clinics (id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL,
  role public.user_role NOT NULL DEFAULT 'receptionist',
  cro text,
  commission_rate numeric(5, 2) NOT NULL DEFAULT 0
    CHECK (commission_rate >= 0 AND commission_rate <= 100),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_clinic_role
  ON public.profiles (clinic_id, role);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clinics_updated_at ON public.clinics;
CREATE TRIGGER trg_clinics_updated_at
  BEFORE UPDATE ON public.clinics
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.get_my_clinic_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT clinic_id FROM public.profiles WHERE id = auth.uid() AND is_active = true LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS public.user_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = true LIMIT 1;
$$;

ALTER TABLE public.clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clinics_select_own ON public.clinics;
CREATE POLICY clinics_select_own ON public.clinics FOR SELECT TO authenticated
  USING (id = public.get_my_clinic_id());

DROP POLICY IF EXISTS clinics_update_admin ON public.clinics;
CREATE POLICY clinics_update_admin ON public.clinics FOR UPDATE TO authenticated
  USING (id = public.get_my_clinic_id() AND public.get_my_role() = 'admin')
  WITH CHECK (id = public.get_my_clinic_id() AND public.get_my_role() = 'admin');

DROP POLICY IF EXISTS profiles_select_same_clinic ON public.profiles;
CREATE POLICY profiles_select_same_clinic ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS profiles_insert_admin ON public.profiles;
CREATE POLICY profiles_insert_admin ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (clinic_id = public.get_my_clinic_id() AND public.get_my_role() = 'admin');

DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
CREATE POLICY profiles_update_admin ON public.profiles FOR UPDATE TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() = 'admin')
  WITH CHECK (clinic_id = public.get_my_clinic_id() AND public.get_my_role() = 'admin');

DROP POLICY IF EXISTS profiles_delete_admin ON public.profiles;
CREATE POLICY profiles_delete_admin ON public.profiles FOR DELETE TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() = 'admin' AND id <> auth.uid());

-- ----------------------------------------------------------------------------
-- 2. PACIENTES, ANAMNESE E EVOLUÇÃO CLÍNICA IMUTÁVEL
-- ----------------------------------------------------------------------------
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

CREATE INDEX IF NOT EXISTS idx_patients_clinic_name ON public.patients (clinic_id, full_name);
CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_clinic_cpf ON public.patients (clinic_id, cpf)
  WHERE cpf IS NOT NULL AND cpf <> '';

DROP TRIGGER IF EXISTS trg_patients_updated_at ON public.patients;
CREATE TRIGGER trg_patients_updated_at
  BEFORE UPDATE ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS patients_select_clinic ON public.patients;
CREATE POLICY patients_select_clinic ON public.patients FOR SELECT TO authenticated
  USING (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS patients_insert_clinic ON public.patients;
CREATE POLICY patients_insert_clinic ON public.patients FOR INSERT TO authenticated
  WITH CHECK (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS patients_update_clinic ON public.patients;
CREATE POLICY patients_update_clinic ON public.patients FOR UPDATE TO authenticated
  USING (clinic_id = public.get_my_clinic_id())
  WITH CHECK (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS patients_delete_admin ON public.patients;
CREATE POLICY patients_delete_admin ON public.patients FOR DELETE TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() = 'admin');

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

CREATE INDEX IF NOT EXISTS idx_anamneses_clinic_patient ON public.patient_anamneses (clinic_id, patient_id);

DROP TRIGGER IF EXISTS trg_patient_anamneses_updated_at ON public.patient_anamneses;
CREATE TRIGGER trg_patient_anamneses_updated_at
  BEFORE UPDATE ON public.patient_anamneses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.patient_anamneses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS anamneses_select_clinical ON public.patient_anamneses;
CREATE POLICY anamneses_select_clinical ON public.patient_anamneses FOR SELECT TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'dentist'));

DROP POLICY IF EXISTS anamneses_insert_clinical ON public.patient_anamneses;
CREATE POLICY anamneses_insert_clinical ON public.patient_anamneses FOR INSERT TO authenticated
  WITH CHECK (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'dentist'));

DROP POLICY IF EXISTS anamneses_update_clinical ON public.patient_anamneses;
CREATE POLICY anamneses_update_clinical ON public.patient_anamneses FOR UPDATE TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'dentist'))
  WITH CHECK (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'dentist'));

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

CREATE INDEX IF NOT EXISTS idx_clinical_notes_patient_date ON public.clinical_notes (patient_id, performed_at DESC);

ALTER TABLE public.clinical_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clinical_notes_select_clinical ON public.clinical_notes;
CREATE POLICY clinical_notes_select_clinical ON public.clinical_notes FOR SELECT TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'dentist'));

DROP POLICY IF EXISTS clinical_notes_insert_clinical ON public.clinical_notes;
CREATE POLICY clinical_notes_insert_clinical ON public.clinical_notes FOR INSERT TO authenticated
  WITH CHECK (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'dentist') AND created_by = auth.uid());

-- ----------------------------------------------------------------------------
-- 3. AGENDA DE CONSULTAS E TEMPO REAL
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'appointment_status') THEN
    CREATE TYPE public.appointment_status AS ENUM (
      'scheduled', 'confirmed', 'in_progress', 'completed', 'no_show', 'canceled'
    );
  END IF;
END
$$;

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

CREATE INDEX IF NOT EXISTS idx_appointments_clinic_starts ON public.appointments (clinic_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_appointments_dentist_range ON public.appointments (dentist_id, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON public.appointments (patient_id, starts_at DESC);

DROP TRIGGER IF EXISTS trg_appointments_updated_at ON public.appointments;
CREATE TRIGGER trg_appointments_updated_at
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.prevent_appointment_overlap()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('canceled', 'no_show') THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.appointments a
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
  FOR EACH ROW EXECUTE FUNCTION public.prevent_appointment_overlap();

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS appointments_select_clinic ON public.appointments;
CREATE POLICY appointments_select_clinic ON public.appointments FOR SELECT TO authenticated
  USING (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS appointments_insert_allowed ON public.appointments;
CREATE POLICY appointments_insert_allowed ON public.appointments FOR INSERT TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND (public.get_my_role() IN ('admin', 'receptionist') OR (public.get_my_role() = 'dentist' AND dentist_id = auth.uid()))
  );

DROP POLICY IF EXISTS appointments_update_allowed ON public.appointments;
CREATE POLICY appointments_update_allowed ON public.appointments FOR UPDATE TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND (public.get_my_role() IN ('admin', 'receptionist') OR (public.get_my_role() = 'dentist' AND dentist_id = auth.uid()))
  )
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND (public.get_my_role() IN ('admin', 'receptionist') OR (public.get_my_role() = 'dentist' AND dentist_id = auth.uid()))
  );

DROP POLICY IF EXISTS appointments_delete_admin ON public.appointments;
CREATE POLICY appointments_delete_admin ON public.appointments FOR DELETE TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() = 'admin');

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.appointments;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END
$$;

-- ----------------------------------------------------------------------------
-- 4. ESTOQUE COM LOTES, VALIDADE E MOVIMENTAÇÃO ATÔMICA
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'stock_movement_type') THEN
    CREATE TYPE public.stock_movement_type AS ENUM ('in', 'out');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics (id) ON DELETE CASCADE,
  name text NOT NULL,
  category text,
  unit text NOT NULL DEFAULT 'un',
  min_stock numeric(12, 2) NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_clinic_name ON public.products (clinic_id, name);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS products_select_clinic ON public.products;
CREATE POLICY products_select_clinic ON public.products FOR SELECT TO authenticated
  USING (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS products_insert_staff ON public.products;
CREATE POLICY products_insert_staff ON public.products FOR INSERT TO authenticated
  WITH CHECK (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'receptionist'));

DROP POLICY IF EXISTS products_update_staff ON public.products;
CREATE POLICY products_update_staff ON public.products FOR UPDATE TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'receptionist'))
  WITH CHECK (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'receptionist'));

DROP POLICY IF EXISTS products_delete_admin ON public.products;
CREATE POLICY products_delete_admin ON public.products FOR DELETE TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() = 'admin');

CREATE TABLE IF NOT EXISTS public.product_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE CASCADE,
  batch_number text NOT NULL,
  expiration_date date,
  quantity_current numeric(12, 2) NOT NULL DEFAULT 0 CHECK (quantity_current >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_product_batches_clinic_product_number UNIQUE (clinic_id, product_id, batch_number)
);

CREATE INDEX IF NOT EXISTS idx_product_batches_expiry ON public.product_batches (clinic_id, expiration_date);
CREATE INDEX IF NOT EXISTS idx_product_batches_product ON public.product_batches (product_id, expiration_date);

DROP TRIGGER IF EXISTS trg_product_batches_updated_at ON public.product_batches;
CREATE TRIGGER trg_product_batches_updated_at
  BEFORE UPDATE ON public.product_batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_batches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS product_batches_select_clinic ON public.product_batches;
CREATE POLICY product_batches_select_clinic ON public.product_batches FOR SELECT TO authenticated
  USING (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS product_batches_insert_staff ON public.product_batches;
CREATE POLICY product_batches_insert_staff ON public.product_batches FOR INSERT TO authenticated
  WITH CHECK (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'receptionist'));

DROP POLICY IF EXISTS product_batches_update_staff ON public.product_batches;
CREATE POLICY product_batches_update_staff ON public.product_batches FOR UPDATE TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'receptionist'))
  WITH CHECK (clinic_id = public.get_my_clinic_id() AND public.get_my_role() IN ('admin', 'receptionist'));

DROP POLICY IF EXISTS product_batches_delete_admin ON public.product_batches;
CREATE POLICY product_batches_delete_admin ON public.product_batches FOR DELETE TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() = 'admin');

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES public.product_batches (id) ON DELETE RESTRICT,
  movement_type public.stock_movement_type NOT NULL,
  quantity numeric(12, 2) NOT NULL CHECK (quantity > 0),
  reason text,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_clinic_date ON public.stock_movements (clinic_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.apply_stock_movement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_batch public.product_batches%ROWTYPE;
BEGIN
  SELECT * INTO v_batch FROM public.product_batches WHERE id = NEW.batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote não encontrado.' USING ERRCODE = 'P0001';
  END IF;
  IF v_batch.clinic_id <> NEW.clinic_id OR v_batch.product_id <> NEW.product_id THEN
    RAISE EXCEPTION 'Lote não pertence a este produto ou clínica.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.movement_type = 'in' THEN
    UPDATE public.product_batches SET quantity_current = quantity_current + NEW.quantity WHERE id = NEW.batch_id;
  ELSIF NEW.movement_type = 'out' THEN
    IF v_batch.quantity_current < NEW.quantity THEN
      RAISE EXCEPTION 'Saldo insuficiente neste lote (disponível: %).', v_batch.quantity_current USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.product_batches SET quantity_current = quantity_current - NEW.quantity WHERE id = NEW.batch_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stock_movements_apply ON public.stock_movements;
CREATE TRIGGER trg_stock_movements_apply
  BEFORE INSERT ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.apply_stock_movement();

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stock_movements_select_clinic ON public.stock_movements;
CREATE POLICY stock_movements_select_clinic ON public.stock_movements FOR SELECT TO authenticated
  USING (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS stock_movements_insert_allowed ON public.stock_movements;
CREATE POLICY stock_movements_insert_allowed ON public.stock_movements FOR INSERT TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND created_by = auth.uid()
    AND (public.get_my_role() IN ('admin', 'receptionist') OR (public.get_my_role() = 'dentist' AND movement_type = 'out'))
  );

-- ----------------------------------------------------------------------------
-- 5. FINANCEIRO (PAGAR/RECEBER + PARCELAMENTO) E COMISSÕES
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'financial_type') THEN
    CREATE TYPE public.financial_type AS ENUM ('income', 'expense');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'financial_status') THEN
    CREATE TYPE public.financial_status AS ENUM ('pending', 'paid', 'canceled');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_method') THEN
    CREATE TYPE public.payment_method AS ENUM (
      'pix', 'cash', 'credit_card', 'debit_card', 'boleto', 'transfer', 'other'
    );
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.financial_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics (id) ON DELETE CASCADE,
  type public.financial_type NOT NULL,
  description text NOT NULL,
  category text,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  due_date date NOT NULL,
  status public.financial_status NOT NULL DEFAULT 'pending',
  paid_at timestamptz,
  payment_method public.payment_method,
  installment_group_id uuid,
  installment_number int NOT NULL DEFAULT 1 CHECK (installment_number >= 1),
  installment_total int NOT NULL DEFAULT 1 CHECK (installment_total >= installment_number),
  patient_id uuid REFERENCES public.patients (id) ON DELETE SET NULL,
  dentist_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  commission_rate numeric(5, 2)
    CHECK (commission_rate IS NULL OR (commission_rate >= 0 AND commission_rate <= 100)),
  commission_paid_at timestamptz,
  notes text,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fin_tx_clinic_due ON public.financial_transactions (clinic_id, due_date);
CREATE INDEX IF NOT EXISTS idx_fin_tx_clinic_paid ON public.financial_transactions (clinic_id, paid_at);
CREATE INDEX IF NOT EXISTS idx_fin_tx_dentist_paid ON public.financial_transactions (dentist_id, paid_at);
CREATE INDEX IF NOT EXISTS idx_fin_tx_group ON public.financial_transactions (installment_group_id);

DROP TRIGGER IF EXISTS trg_financial_transactions_updated_at ON public.financial_transactions;
CREATE TRIGGER trg_financial_transactions_updated_at
  BEFORE UPDATE ON public.financial_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.sync_financial_transaction_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role public.user_role := public.get_my_role();
  v_dentist_rate numeric(5, 2);
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.type = 'expense' THEN
      NEW.commission_rate := 0;
      NEW.commission_paid_at := NULL;
      NEW.dentist_id := NULL;
      NEW.patient_id := NULL;
    ELSE
      IF NEW.dentist_id IS NOT NULL THEN
        IF NEW.commission_rate IS NULL OR v_role = 'receptionist' THEN
          SELECT COALESCE(p.commission_rate, 0) INTO v_dentist_rate
          FROM public.profiles p
          WHERE p.id = NEW.dentist_id AND p.clinic_id = NEW.clinic_id
          LIMIT 1;
          NEW.commission_rate := COALESCE(v_dentist_rate, 0);
        END IF;
      ELSE
        NEW.commission_rate := 0;
      END IF;
      IF v_role = 'receptionist' THEN
        NEW.commission_paid_at := NULL;
      END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF v_role = 'receptionist' THEN
      NEW.commission_rate := OLD.commission_rate;
      NEW.commission_paid_at := OLD.commission_paid_at;
      NEW.type := OLD.type;
    END IF;
  END IF;

  IF NEW.status = 'paid' THEN
    IF NEW.paid_at IS NULL THEN
      NEW.paid_at := now();
    END IF;
  ELSE
    NEW.paid_at := NULL;
    NEW.commission_paid_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_financial_transactions_sync ON public.financial_transactions;
CREATE TRIGGER trg_financial_transactions_sync
  BEFORE INSERT OR UPDATE ON public.financial_transactions
  FOR EACH ROW EXECUTE FUNCTION public.sync_financial_transaction_fields();

ALTER TABLE public.financial_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fin_select_policy ON public.financial_transactions;
CREATE POLICY fin_select_policy ON public.financial_transactions FOR SELECT TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND (
      public.get_my_role() = 'admin'
      OR (public.get_my_role() = 'receptionist' AND type = 'income')
      OR (public.get_my_role() = 'dentist' AND type = 'income' AND dentist_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS fin_insert_policy ON public.financial_transactions;
CREATE POLICY fin_insert_policy ON public.financial_transactions FOR INSERT TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND created_by = auth.uid()
    AND (public.get_my_role() = 'admin' OR (public.get_my_role() = 'receptionist' AND type = 'income'))
  );

DROP POLICY IF EXISTS fin_update_policy ON public.financial_transactions;
CREATE POLICY fin_update_policy ON public.financial_transactions FOR UPDATE TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND (public.get_my_role() = 'admin' OR (public.get_my_role() = 'receptionist' AND type = 'income'))
  )
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND (public.get_my_role() = 'admin' OR (public.get_my_role() = 'receptionist' AND type = 'income'))
  );

DROP POLICY IF EXISTS fin_delete_admin ON public.financial_transactions;
CREATE POLICY fin_delete_admin ON public.financial_transactions FOR DELETE TO authenticated
  USING (clinic_id = public.get_my_clinic_id() AND public.get_my_role() = 'admin');

-- ----------------------------------------------------------------------------
-- 6. PERMISSÕES EXPLÍCITAS (GRANTS + BLOQUEIO DE ANON)
-- ----------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_my_clinic_id() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_my_role() FROM anon, public;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_clinic_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

GRANT SELECT, UPDATE ON public.clinics TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.patients TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.patient_anamneses TO authenticated;
GRANT SELECT, INSERT ON public.clinical_notes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.appointments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_batches TO authenticated;
GRANT SELECT, INSERT ON public.stock_movements TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financial_transactions TO authenticated;

-- ----------------------------------------------------------------------------
-- MODELO PARA VINCULAR SUA CLÍNICA REAL APÓS CRIAR O PRIMEIRO USUÁRIO NO AUTH:
-- (Substitua os dados abaixo e rode em uma nova query no SQL Editor)
-- ----------------------------------------------------------------------------
/*
DO $$
DECLARE
  v_clinic_id uuid := gen_random_uuid();
  v_admin_id uuid;
BEGIN
  INSERT INTO public.clinics (id, name, phone)
  VALUES (v_clinic_id, 'Nome da Sua Clínica', '(11) 99999-9999');

  SELECT id INTO v_admin_id FROM auth.users WHERE email = 'seu-email-admin@clinica.com' LIMIT 1;

  INSERT INTO public.profiles (id, clinic_id, full_name, email, role, commission_rate, is_active)
  VALUES (v_admin_id, v_clinic_id, 'Seu Nome Completo', 'seu-email-admin@clinica.com', 'admin', 0, true);
END
$$;
*/
