-- =============================================================================
-- Campos personalizados do workspace (Meta Leads Ads)
-- =============================================================================
-- Requisito: "Permitir criar campos personalizados e mapear as perguntas dos
-- formulários Meta para esses campos."
--
-- O painel cadastra os campos aqui e o mapeamento por formulário continua em
-- `field_mappings.target_field`, agora escolhido a partir de `field_key`.
-- =============================================================================

create table if not exists public.custom_fields (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  label text not null,
  field_key text not null,
  field_type text not null default 'text'
    check (field_type in ('text', 'email', 'phone', 'date', 'number')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists custom_fields_ws_key_unique
  on public.custom_fields (workspace_id, field_key);

alter table public.custom_fields enable row level security;

-- Leitura e escrita liberadas apenas a membros do workspace (mesmo padrão de
-- `field_mappings` na migration base).
drop policy if exists "member read" on public.custom_fields;
drop policy if exists "member insert" on public.custom_fields;
drop policy if exists "member update" on public.custom_fields;
drop policy if exists "member delete" on public.custom_fields;

create policy "member read" on public.custom_fields
  for select using (public.is_member(workspace_id));

create policy "member insert" on public.custom_fields
  for insert with check (public.is_member(workspace_id));

create policy "member update" on public.custom_fields
  for update using (public.is_member(workspace_id)) with check (public.is_member(workspace_id));

create policy "member delete" on public.custom_fields
  for delete using (public.is_member(workspace_id));
