-- ============================================================================
-- ETAPA 1: Fundação, Clínicas, Perfis e Segurança (RLS)
-- Execute este arquivo no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- 1. Tipo enumerado para os 3 perfis de acesso do consultório
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('admin', 'dentist', 'receptionist');
  END IF;
END
$$;

-- 2. Tabela de Clínicas (base para futura expansão multi-clínica)
CREATE TABLE IF NOT EXISTS public.clinics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  cnpj text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Tabela de Perfis dos Usuários (vinculada ao auth.users do Supabase)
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

-- 4. Trigger automático para atualizar a coluna updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clinics_updated_at ON public.clinics;
CREATE TRIGGER trg_clinics_updated_at
  BEFORE UPDATE ON public.clinics
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Funções auxiliares SECURITY DEFINER para políticas RLS
-- Evitam recursão infinita ao consultar public.profiles dentro de políticas da própria tabela.
-- Também garantem que apenas usuários ativos (is_active = true) acessem dados da clínica.
CREATE OR REPLACE FUNCTION public.get_my_clinic_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT clinic_id
  FROM public.profiles
  WHERE id = auth.uid()
    AND is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid()
    AND is_active = true
  LIMIT 1;
$$;

-- 6. Ativar Row Level Security (RLS) em todas as tabelas
ALTER TABLE public.clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- 7. Políticas RLS para public.clinics
DROP POLICY IF EXISTS clinics_select_own ON public.clinics;
CREATE POLICY clinics_select_own
  ON public.clinics
  FOR SELECT
  TO authenticated
  USING (id = public.get_my_clinic_id());

DROP POLICY IF EXISTS clinics_update_admin ON public.clinics;
CREATE POLICY clinics_update_admin
  ON public.clinics
  FOR UPDATE
  TO authenticated
  USING (
    id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
  )
  WITH CHECK (
    id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
  );

-- 8. Políticas RLS para public.profiles
-- Usuário sempre pode ler o próprio perfil (inclusive para detectar se foi desativado)
-- e usuários ativos podem listar colegas da mesma clínica.
DROP POLICY IF EXISTS profiles_select_same_clinic ON public.profiles;
CREATE POLICY profiles_select_same_clinic
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR clinic_id = public.get_my_clinic_id()
  );

-- Apenas o administrador pode inserir, editar ou remover perfis (evita auto-promoção de cargo/comissão).
DROP POLICY IF EXISTS profiles_insert_admin ON public.profiles;
CREATE POLICY profiles_insert_admin
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
  );

DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
CREATE POLICY profiles_update_admin
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
  )
  WITH CHECK (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
  );

DROP POLICY IF EXISTS profiles_delete_admin ON public.profiles;
CREATE POLICY profiles_delete_admin
  ON public.profiles
  FOR DELETE
  TO authenticated
  USING (
    clinic_id = public.get_my_clinic_id()
    AND public.get_my_role() = 'admin'
    AND id <> auth.uid()
  );
