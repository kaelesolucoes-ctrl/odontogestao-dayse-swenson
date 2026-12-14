-- ============================================================================
-- ETAPA 1 (SEED INICIAL): Criação da primeira clínica e vínculo dos 3 usuários
--
-- ANTES DE RODAR ESTE SCRIPT:
-- 1. No painel do Supabase, vá em: Authentication -> Users -> Add user -> Create new user
-- 2. Crie os 3 usuários abaixo marcando a opção "Auto Confirm User":
--      - admin@clinica.com
--      - dentista@clinica.com
--      - secretaria@clinica.com
-- 3. Depois de criar os 3 usuários, execute este script no SQL Editor.
-- ============================================================================

DO $$
DECLARE
  v_clinic_id uuid := '11111111-1111-4111-8111-111111111111';
  v_admin_id uuid;
  v_dentist_id uuid;
  v_receptionist_id uuid;
BEGIN
  -- Cria a primeira clínica (ou mantém se já existir)
  INSERT INTO public.clinics (id, name, phone)
  VALUES (v_clinic_id, 'Consultório Odontológico', '(11) 99999-0000')
  ON CONFLICT (id) DO NOTHING;

  -- Busca os IDs no auth.users pelos e-mails cadastrados
  SELECT id INTO v_admin_id FROM auth.users WHERE email = 'admin@clinica.com' LIMIT 1;
  SELECT id INTO v_dentist_id FROM auth.users WHERE email = 'dentista@clinica.com' LIMIT 1;
  SELECT id INTO v_receptionist_id FROM auth.users WHERE email = 'secretaria@clinica.com' LIMIT 1;

  IF v_admin_id IS NOT NULL THEN
    INSERT INTO public.profiles (id, clinic_id, full_name, email, role, commission_rate, is_active)
    VALUES (v_admin_id, v_clinic_id, 'Administrador do Consultório', 'admin@clinica.com', 'admin', 0, true)
    ON CONFLICT (id) DO UPDATE SET
      clinic_id = EXCLUDED.clinic_id,
      full_name = EXCLUDED.full_name,
      email = EXCLUDED.email,
      role = EXCLUDED.role,
      is_active = true;
  ELSE
    RAISE NOTICE 'Usuário admin@clinica.com não encontrado em auth.users. Crie-o primeiro em Authentication -> Users.';
  END IF;

  IF v_dentist_id IS NOT NULL THEN
    INSERT INTO public.profiles (id, clinic_id, full_name, email, role, cro, commission_rate, is_active)
    VALUES (v_dentist_id, v_clinic_id, 'Dr(a). Dentista Teste', 'dentista@clinica.com', 'dentist', 'CRO-SP 00000', 40.00, true)
    ON CONFLICT (id) DO UPDATE SET
      clinic_id = EXCLUDED.clinic_id,
      full_name = EXCLUDED.full_name,
      email = EXCLUDED.email,
      role = EXCLUDED.role,
      cro = EXCLUDED.cro,
      commission_rate = EXCLUDED.commission_rate,
      is_active = true;
  ELSE
    RAISE NOTICE 'Usuário dentista@clinica.com não encontrado em auth.users. Crie-o primeiro em Authentication -> Users.';
  END IF;

  IF v_receptionist_id IS NOT NULL THEN
    INSERT INTO public.profiles (id, clinic_id, full_name, email, role, commission_rate, is_active)
    VALUES (v_receptionist_id, v_clinic_id, 'Secretária Teste', 'secretaria@clinica.com', 'receptionist', 0, true)
    ON CONFLICT (id) DO UPDATE SET
      clinic_id = EXCLUDED.clinic_id,
      full_name = EXCLUDED.full_name,
      email = EXCLUDED.email,
      role = EXCLUDED.role,
      is_active = true;
  ELSE
    RAISE NOTICE 'Usuário secretaria@clinica.com não encontrado em auth.users. Crie-o primeiro em Authentication -> Users.';
  END IF;
END
$$;
