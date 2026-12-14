-- ============================================================================
-- Etapa 8 / Licenciamento SaaS (Por Clínica + Limite de Usuários + Grace Period)
-- Execute este script no SQL Editor do Supabase.
-- ============================================================================

create table if not exists public.clinic_subscriptions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null unique references public.clinics(id) on delete cascade,
  plan_code text not null default 'pro' check (plan_code in ('starter', 'pro', 'enterprise')),
  plan_name text not null default 'Plano Profissional',
  status text not null default 'trialing' check (status in ('trialing', 'active', 'past_due', 'suspended', 'canceled')),
  license_key text not null unique default ('ODG-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4))),
  max_active_users integer not null default 5 check (max_active_users >= 1),
  grace_days integer not null default 5 check (grace_days between 0 and 30),
  current_period_end timestamptz not null default (now() + interval '30 days'),
  renewal_url text,
  notes text,
  last_verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.license_activation_keys (
  id uuid primary key default gen_random_uuid(),
  key_code text not null unique,
  plan_code text not null default 'pro' check (plan_code in ('starter', 'pro', 'enterprise')),
  plan_name text not null default 'Plano Profissional',
  max_active_users integer not null default 5 check (max_active_users >= 1),
  duration_days integer not null default 30 check (duration_days >= 1),
  redeemed_by_clinic_id uuid references public.clinics(id) on delete set null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.clinic_subscriptions enable row level security;
alter table public.license_activation_keys enable row level security;

-- Permissões de tabela (somente leitura da própria assinatura para autenticados;
-- chaves de ativação só são manipuladas via RPC SECURITY DEFINER ou service_role)
grant select on public.clinic_subscriptions to authenticated;

drop policy if exists "clinic_subscriptions_select_own_clinic" on public.clinic_subscriptions;
create policy "clinic_subscriptions_select_own_clinic"
on public.clinic_subscriptions
for select
to authenticated
using (
  clinic_id = public.get_my_clinic_id()
);

-- Atualiza updated_at automaticamente
drop trigger if exists set_clinic_subscriptions_updated_at on public.clinic_subscriptions;
create trigger set_clinic_subscriptions_updated_at
before update on public.clinic_subscriptions
for each row execute function public.set_updated_at();

-- Cria assinatura inicial de 30 dias automaticamente para novas clínicas
create or replace function public.create_default_clinic_subscription()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.clinic_subscriptions (
    clinic_id,
    plan_code,
    plan_name,
    status,
    max_active_users,
    grace_days,
    current_period_end
  )
  values (
    new.id,
    'pro',
    'Plano Profissional',
    'trialing',
    5,
    5,
    now() + interval '30 days'
  )
  on conflict (clinic_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_clinic_created_create_subscription on public.clinics;
create trigger on_clinic_created_create_subscription
after insert on public.clinics
for each row execute function public.create_default_clinic_subscription();

-- Backfill para clínicas já existentes no banco
insert into public.clinic_subscriptions (
  clinic_id,
  plan_code,
  plan_name,
  status,
  max_active_users,
  grace_days,
  current_period_end
)
select
  c.id,
  'pro',
  'Plano Profissional',
  'active',
  5,
  5,
  now() + interval '30 days'
from public.clinics c
where not exists (
  select 1 from public.clinic_subscriptions s where s.clinic_id = c.id
);

-- ============================================================================
-- Funções de validação de escrita (bloqueio após Grace Period) e limite de usuários
-- ============================================================================

create or replace function public.is_clinic_write_allowed(p_clinic_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select
        s.status in ('trialing', 'active', 'past_due')
        and now() <= (s.current_period_end + make_interval(days => s.grace_days))
      from public.clinic_subscriptions s
      where s.clinic_id = p_clinic_id
    ),
    true
  );
$$;

grant execute on function public.is_clinic_write_allowed(uuid) to authenticated;

-- Impede ativar mais usuários do que o limite do plano da clínica
create or replace function public.enforce_clinic_user_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_users integer;
  v_active_count integer;
begin
  if new.is_active is distinct from true then
    return new;
  end if;

  -- Se for UPDATE e o usuário já estava ativo, permite editar outros campos
  if tg_op = 'UPDATE' and old.is_active = true then
    return new;
  end if;

  select s.max_active_users
    into v_max_users
  from public.clinic_subscriptions s
  where s.clinic_id = new.clinic_id;

  if v_max_users is null then
    return new;
  end if;

  select count(*)
    into v_active_count
  from public.profiles p
  where p.clinic_id = new.clinic_id
    and p.is_active = true
    and p.id <> new.id;

  if v_active_count >= v_max_users then
    raise exception 'Limite de % usuário(s) ativo(s) atingido para o plano atual da clínica.', v_max_users;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_profiles_user_limit on public.profiles;
create trigger enforce_profiles_user_limit
before insert or update on public.profiles
for each row execute function public.enforce_clinic_user_limit();

-- ============================================================================
-- Políticas RESTRICTIVE: bloqueiam criação/edição após vencimento do Grace Period,
-- mantendo SELECT liberado para consulta básica em modo somente-leitura.
-- ============================================================================

-- Pacientes
drop policy if exists "subscription_write_guard_patients_insert" on public.patients;
create policy "subscription_write_guard_patients_insert"
on public.patients as restrictive for insert to authenticated
with check (public.is_clinic_write_allowed(clinic_id));

drop policy if exists "subscription_write_guard_patients_update" on public.patients;
create policy "subscription_write_guard_patients_update"
on public.patients as restrictive for update to authenticated
using (public.is_clinic_write_allowed(clinic_id))
with check (public.is_clinic_write_allowed(clinic_id));

-- Agenda
drop policy if exists "subscription_write_guard_appointments_insert" on public.appointments;
create policy "subscription_write_guard_appointments_insert"
on public.appointments as restrictive for insert to authenticated
with check (public.is_clinic_write_allowed(clinic_id));

drop policy if exists "subscription_write_guard_appointments_update" on public.appointments;
create policy "subscription_write_guard_appointments_update"
on public.appointments as restrictive for update to authenticated
using (public.is_clinic_write_allowed(clinic_id))
with check (public.is_clinic_write_allowed(clinic_id));

-- Evolução Clínica
drop policy if exists "subscription_write_guard_clinical_notes_insert" on public.clinical_notes;
create policy "subscription_write_guard_clinical_notes_insert"
on public.clinical_notes as restrictive for insert to authenticated
with check (public.is_clinic_write_allowed(clinic_id));

-- Movimentações de Estoque
drop policy if exists "subscription_write_guard_stock_movements_insert" on public.stock_movements;
create policy "subscription_write_guard_stock_movements_insert"
on public.stock_movements as restrictive for insert to authenticated
with check (public.is_clinic_write_allowed(clinic_id));

-- Lançamentos Financeiros
drop policy if exists "subscription_write_guard_finance_insert" on public.financial_transactions;
create policy "subscription_write_guard_finance_insert"
on public.financial_transactions as restrictive for insert to authenticated
with check (public.is_clinic_write_allowed(clinic_id));

drop policy if exists "subscription_write_guard_finance_update" on public.financial_transactions;
create policy "subscription_write_guard_finance_update"
on public.financial_transactions as restrictive for update to authenticated
using (public.is_clinic_write_allowed(clinic_id))
with check (public.is_clinic_write_allowed(clinic_id));

-- ============================================================================
-- RPC: Resgatar/Ativar chave de licença pela tela de Assinatura (apenas Admin)
-- ============================================================================

create or replace function public.redeem_license_key(p_key text)
returns public.clinic_subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clinic_id uuid;
  v_role text;
  v_clean_key text;
  v_key_row public.license_activation_keys%rowtype;
  v_sub_row public.clinic_subscriptions%rowtype;
  v_base_date timestamptz;
begin
  v_clinic_id := public.get_my_clinic_id();
  if v_clinic_id is null then
    raise exception 'Usuário não vinculado a nenhuma clínica.';
  end if;

  v_role := public.get_my_role();

  if v_role <> 'admin' then
    raise exception 'Apenas o Administrador da clínica pode ativar chaves de licença.';
  end if;

  v_clean_key := upper(trim(coalesce(p_key, '')));
  if v_clean_key = '' then
    raise exception 'Informe uma chave de licença válida.';
  end if;

  select *
    into v_key_row
  from public.license_activation_keys
  where upper(key_code) = v_clean_key
  for update;

  if not found then
    raise exception 'Chave de licença não encontrada. Verifique os caracteres e tente novamente.';
  end if;

  if v_key_row.redeemed_at is not null then
    raise exception 'Esta chave de licença já foi utilizada.';
  end if;

  select *
    into v_sub_row
  from public.clinic_subscriptions
  where clinic_id = v_clinic_id
  for update;

  v_base_date := greatest(coalesce(v_sub_row.current_period_end, now()), now());

  update public.clinic_subscriptions
  set
    plan_code = v_key_row.plan_code,
    plan_name = v_key_row.plan_name,
    max_active_users = v_key_row.max_active_users,
    status = 'active',
    license_key = v_key_row.key_code,
    current_period_end = v_base_date + make_interval(days => v_key_row.duration_days),
    last_verified_at = now()
  where clinic_id = v_clinic_id
  returning * into v_sub_row;

  update public.license_activation_keys
  set
    redeemed_by_clinic_id = v_clinic_id,
    redeemed_at = now()
  where id = v_key_row.id;

  return v_sub_row;
end;
$$;

grant execute on function public.redeem_license_key(text) to authenticated;
