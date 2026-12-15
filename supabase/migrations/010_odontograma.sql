-- ============================================================================
-- Etapa 9 / Odontograma Anatômico Interativo (Raiz, Coroa e Vista Oclusal)
-- Acesso clínico restrito a Administrador e Dentista (RLS).
-- Execute este script no SQL Editor do Supabase.
-- ============================================================================

create table if not exists public.patient_odontogram_records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  tooth_number integer not null check (
    tooth_number in (
      11,12,13,14,15,16,17,18,
      21,22,23,24,25,26,27,28,
      31,32,33,34,35,36,37,38,
      41,42,43,44,45,46,47,48
    )
  ),
  region text not null check (
    region in ('root', 'crown', 'occlusal', 'mesial', 'distal', 'vestibular', 'lingual', 'whole')
  ),
  condition text not null check (
    condition in (
      'caries',
      'restoration',
      'endodontics',
      'fracture',
      'lesion',
      'extraction',
      'implant',
      'prosthesis',
      'absent',
      'observation'
    )
  ),
  status text not null default 'planned' check (status in ('planned', 'completed')),
  notes text,
  dentist_id uuid references public.profiles(id) on delete set null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_odontogram_clinic_patient
  on public.patient_odontogram_records (clinic_id, patient_id, tooth_number);

alter table public.patient_odontogram_records enable row level security;

grant select, insert, update, delete on public.patient_odontogram_records to authenticated;

drop trigger if exists set_odontogram_updated_at on public.patient_odontogram_records;
create trigger set_odontogram_updated_at
before update on public.patient_odontogram_records
for each row execute function public.set_updated_at();

-- Políticas RLS: somente Admin e Dentista da mesma clínica
drop policy if exists "odontogram_select_clinical" on public.patient_odontogram_records;
create policy "odontogram_select_clinical"
on public.patient_odontogram_records
for select to authenticated
using (
  clinic_id = public.get_my_clinic_id()
  and public.get_my_role() in ('admin', 'dentist')
);

drop policy if exists "odontogram_insert_clinical" on public.patient_odontogram_records;
create policy "odontogram_insert_clinical"
on public.patient_odontogram_records
for insert to authenticated
with check (
  clinic_id = public.get_my_clinic_id()
  and public.get_my_role() in ('admin', 'dentist')
);

drop policy if exists "odontogram_update_clinical" on public.patient_odontogram_records;
create policy "odontogram_update_clinical"
on public.patient_odontogram_records
for update to authenticated
using (
  clinic_id = public.get_my_clinic_id()
  and public.get_my_role() in ('admin', 'dentist')
)
with check (
  clinic_id = public.get_my_clinic_id()
  and public.get_my_role() in ('admin', 'dentist')
);

drop policy if exists "odontogram_delete_clinical" on public.patient_odontogram_records;
create policy "odontogram_delete_clinical"
on public.patient_odontogram_records
for delete to authenticated
using (
  clinic_id = public.get_my_clinic_id()
  and public.get_my_role() in ('admin', 'dentist')
);

-- Trava de escrita SaaS (bloqueio após Grace Period)
drop policy if exists "subscription_write_guard_odontogram_insert" on public.patient_odontogram_records;
create policy "subscription_write_guard_odontogram_insert"
on public.patient_odontogram_records as restrictive for insert to authenticated
with check (public.is_clinic_write_allowed(clinic_id));

drop policy if exists "subscription_write_guard_odontogram_update" on public.patient_odontogram_records;
create policy "subscription_write_guard_odontogram_update"
on public.patient_odontogram_records as restrictive for update to authenticated
using (public.is_clinic_write_allowed(clinic_id))
with check (public.is_clinic_write_allowed(clinic_id));

drop policy if exists "subscription_write_guard_odontogram_delete" on public.patient_odontogram_records;
create policy "subscription_write_guard_odontogram_delete"
on public.patient_odontogram_records as restrictive for delete to authenticated
using (public.is_clinic_write_allowed(clinic_id));
