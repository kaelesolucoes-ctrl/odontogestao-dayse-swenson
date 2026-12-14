-- ============================================================================
-- ETAPA 4: Estoque com Lotes, Validade, Movimentação Atômica e Alertas (RLS)
-- Execute este arquivo no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- 1. Tipo enumerado para movimentação de estoque
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'stock_movement_type') THEN
    CREATE TYPE public.stock_movement_type AS ENUM ('in', 'out');
  END IF;
END
$$;

-- 2. Tabela de Produtos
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

CREATE INDEX IF NOT EXISTS idx_products_clinic_name
  ON public.products (clinic_id, name);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS products_select_clinic ON public.products;
CREATE POLICY products_select_clinic
  ON public.products
  FOR SELECT
  TO authenticated
  USING (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS products_insert_staff ON public.products;
CREATE POLICY products_insert_staff
  ON public.products
  FOR INSERT
  TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'receptionist')
  );

DROP POLICY IF EXISTS products_update_staff ON public.products;
CREATE POLICY products_update_staff
  ON public.products
  FOR UPDATE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'receptionist')
  )
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'receptionist')
  );

DROP POLICY IF EXISTS products_delete_admin ON public.products;
CREATE POLICY products_delete_admin
  ON public.products
  FOR DELETE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
  );

-- 3. Tabela de Lotes e Validade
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

CREATE INDEX IF NOT EXISTS idx_product_batches_expiry
  ON public.product_batches (clinic_id, expiration_date);

CREATE INDEX IF NOT EXISTS idx_product_batches_product
  ON public.product_batches (product_id, expiration_date);

DROP TRIGGER IF EXISTS trg_product_batches_updated_at ON public.product_batches;
CREATE TRIGGER trg_product_batches_updated_at
  BEFORE UPDATE ON public.product_batches
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_batches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS product_batches_select_clinic ON public.product_batches;
CREATE POLICY product_batches_select_clinic
  ON public.product_batches
  FOR SELECT
  TO authenticated
  USING (clinic_id = public.get_my_clinic_id());

DROP POLICY IF EXISTS product_batches_insert_staff ON public.product_batches;
CREATE POLICY product_batches_insert_staff
  ON public.product_batches
  FOR INSERT
  TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'receptionist')
  );

DROP POLICY IF EXISTS product_batches_update_staff ON public.product_batches;
CREATE POLICY product_batches_update_staff
  ON public.product_batches
  FOR UPDATE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'receptionist')
  )
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() IN ('admin', 'receptionist')
  );

DROP POLICY IF EXISTS product_batches_delete_admin ON public.product_batches;
CREATE POLICY product_batches_delete_admin
  ON public.product_batches
  FOR DELETE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
  );

-- 4. Tabela de Movimentações de Estoque (somente inserção / trilha de auditoria)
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

CREATE INDEX IF NOT EXISTS idx_stock_movements_clinic_date
  ON public.stock_movements (clinic_id, created_at DESC);

-- Trigger atômica que atualiza o saldo do lote ao registrar entrada ou saída.
-- SECURITY DEFINER permite que dentistas registrem saídas mesmo sem permissão direta de UPDATE em product_batches.
CREATE OR REPLACE FUNCTION public.apply_stock_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch public.product_batches%ROWTYPE;
BEGIN
  SELECT *
  INTO v_batch
  FROM public.product_batches
  WHERE id = NEW.batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote não encontrado.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_batch.clinic_id <> NEW.clinic_id OR v_batch.product_id <> NEW.product_id THEN
    RAISE EXCEPTION 'Lote não pertence a este produto ou clínica.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.movement_type = 'in' THEN
    UPDATE public.product_batches
    SET quantity_current = quantity_current + NEW.quantity
    WHERE id = NEW.batch_id;
  ELSIF NEW.movement_type = 'out' THEN
    IF v_batch.quantity_current < NEW.quantity THEN
      RAISE EXCEPTION 'Saldo insuficiente neste lote (disponível: %).', v_batch.quantity_current
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.product_batches
    SET quantity_current = quantity_current - NEW.quantity
    WHERE id = NEW.batch_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stock_movements_apply ON public.stock_movements;
CREATE TRIGGER trg_stock_movements_apply
  BEFORE INSERT ON public.stock_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.apply_stock_movement();

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stock_movements_select_clinic ON public.stock_movements;
CREATE POLICY stock_movements_select_clinic
  ON public.stock_movements
  FOR SELECT
  TO authenticated
  USING (clinic_id = public.get_my_clinic_id());

-- Sem políticas de UPDATE/DELETE para preservar histórico de auditoria.
-- Dentistas podem registrar apenas saídas ('out'); Admin e Secretária registram entradas e saídas.
DROP POLICY IF EXISTS stock_movements_insert_allowed ON public.stock_movements;
CREATE POLICY stock_movements_insert_allowed
  ON public.stock_movements
  FOR INSERT
  TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND created_by = auth.uid()
    AND (
      public.get_my_role() IN ('admin', 'receptionist')
      OR (public.get_my_role() = 'dentist' AND movement_type = 'out')
    )
  );
