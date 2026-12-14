-- ============================================================================
-- ETAPA 5: Financeiro (Contas a Pagar/Receber + Parcelamento) e Comissões
-- Execute este arquivo no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- 1. Tipos enumerados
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
      'pix',
      'cash',
      'credit_card',
      'debit_card',
      'boleto',
      'transfer',
      'other'
    );
  END IF;
END
$$;

-- 2. Tabela de Lançamentos Financeiros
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

CREATE INDEX IF NOT EXISTS idx_fin_tx_clinic_due
  ON public.financial_transactions (clinic_id, due_date);

CREATE INDEX IF NOT EXISTS idx_fin_tx_clinic_paid
  ON public.financial_transactions (clinic_id, paid_at);

CREATE INDEX IF NOT EXISTS idx_fin_tx_dentist_paid
  ON public.financial_transactions (dentist_id, paid_at);

CREATE INDEX IF NOT EXISTS idx_fin_tx_group
  ON public.financial_transactions (installment_group_id);

DROP TRIGGER IF EXISTS trg_financial_transactions_updated_at ON public.financial_transactions;
CREATE TRIGGER trg_financial_transactions_updated_at
  BEFORE UPDATE ON public.financial_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Trigger de integridade para comissões, datas de pagamento e proteção da Secretária
CREATE OR REPLACE FUNCTION public.sync_financial_transaction_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
          SELECT COALESCE(p.commission_rate, 0)
          INTO v_dentist_rate
          FROM public.profiles p
          WHERE p.id = NEW.dentist_id
            AND p.clinic_id = NEW.clinic_id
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
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_financial_transaction_fields();

-- 4. Row Level Security (RLS)
ALTER TABLE public.financial_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fin_select_policy ON public.financial_transactions;
CREATE POLICY fin_select_policy
  ON public.financial_transactions
  FOR SELECT
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND (
      public.get_my_role() = 'admin'
      OR (public.get_my_role() = 'receptionist' AND type = 'income')
      OR (public.get_my_role() = 'dentist' AND type = 'income' AND dentist_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS fin_insert_policy ON public.financial_transactions;
CREATE POLICY fin_insert_policy
  ON public.financial_transactions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND created_by = auth.uid()
    AND (
      public.get_my_role() = 'admin'
      OR (public.get_my_role() = 'receptionist' AND type = 'income')
    )
  );

DROP POLICY IF EXISTS fin_update_policy ON public.financial_transactions;
CREATE POLICY fin_update_policy
  ON public.financial_transactions
  FOR UPDATE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND (
      public.get_my_role() = 'admin'
      OR (public.get_my_role() = 'receptionist' AND type = 'income')
    )
  )
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND (
      public.get_my_role() = 'admin'
      OR (public.get_my_role() = 'receptionist' AND type = 'income')
    )
  );

DROP POLICY IF EXISTS fin_delete_admin ON public.financial_transactions;
CREATE POLICY fin_delete_admin
  ON public.financial_transactions
  FOR DELETE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
  );

-- 5. Permissões SQL explícitas para usuários autenticados
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financial_transactions TO authenticated;
