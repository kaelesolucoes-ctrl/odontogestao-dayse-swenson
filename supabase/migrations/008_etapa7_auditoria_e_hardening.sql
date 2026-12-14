-- ============================================================================
-- ETAPA 7: Hardening (Bloqueio explícito de acesso anônimo) + Auditoria RLS
-- Execute este script no SQL Editor do Supabase para blindar o banco e
-- visualizar o relatório de segurança das 10 tabelas.
-- ============================================================================

-- 1. Revogar qualquer acesso do papel público/anônimo (`anon`)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;

REVOKE EXECUTE ON FUNCTION public.get_my_clinic_id() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_my_role() FROM anon, public;

GRANT EXECUTE ON FUNCTION public.get_my_clinic_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

-- Garantir que tabelas imutáveis nunca aceitem UPDATE ou DELETE de usuários logados
REVOKE UPDATE, DELETE ON public.clinical_notes FROM authenticated;
REVOKE UPDATE, DELETE ON public.stock_movements FROM authenticated;

-- 2. Consulta de auditoria: todas as 10 tabelas devem aparecer com status = 'OK'
WITH expected_tables(tabela) AS (
  VALUES
    ('clinics'),
    ('profiles'),
    ('patients'),
    ('patient_anamneses'),
    ('clinical_notes'),
    ('appointments'),
    ('products'),
    ('product_batches'),
    ('stock_movements'),
    ('financial_transactions')
)
SELECT
  e.tabela,
  COALESCE(t.rowsecurity, false) AS rls_ativo,
  (
    SELECT count(*)
    FROM pg_policies p
    WHERE p.schemaname = 'public'
      AND p.tablename = e.tabela
  ) AS total_politicas,
  EXISTS (
    SELECT 1
    FROM information_schema.role_table_grants g
    WHERE g.table_schema = 'public'
      AND g.table_name = e.tabela
      AND g.grantee = 'anon'
  ) AS anon_tem_acesso,
  EXISTS (
    SELECT 1
    FROM information_schema.role_table_grants g
    WHERE g.table_schema = 'public'
      AND g.table_name = e.tabela
      AND g.grantee = 'authenticated'
  ) AS authenticated_tem_acesso,
  CASE
    WHEN COALESCE(t.rowsecurity, false) = true
      AND (
        SELECT count(*)
        FROM pg_policies p
        WHERE p.schemaname = 'public'
          AND p.tablename = e.tabela
      ) > 0
      AND NOT EXISTS (
        SELECT 1
        FROM information_schema.role_table_grants g
        WHERE g.table_schema = 'public'
          AND g.table_name = e.tabela
          AND g.grantee = 'anon'
      )
      AND EXISTS (
        SELECT 1
        FROM information_schema.role_table_grants g
        WHERE g.table_schema = 'public'
          AND g.table_name = e.tabela
          AND g.grantee = 'authenticated'
      )
    THEN 'OK'
    ELSE 'ATENCAO'
  END AS status
FROM expected_tables e
LEFT JOIN pg_tables t
  ON t.schemaname = 'public'
 AND t.tablename = e.tabela
ORDER BY e.tabela;
