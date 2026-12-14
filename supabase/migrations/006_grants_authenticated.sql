-- ============================================================================
-- CORREÇÃO DE PERMISSÕES (GRANTS) PARA USUÁRIOS AUTENTICADOS
-- Em projetos recentes do Supabase, tabelas criadas via SQL Editor precisam
-- de GRANT explícito para o papel `authenticated` (mantendo `anon` bloqueado).
-- As políticas RLS continuam controlando o que cada perfil pode ver/alterar.
-- ============================================================================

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
