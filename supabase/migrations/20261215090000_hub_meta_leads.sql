-- =============================================================================
-- Hub Meta Lead Ads — schema base (workspaces + pipeline de leads)
-- =============================================================================
-- Cria as tabelas multi-tenant do pipeline de Leads Ads em Edge Functions,
-- o helper de RLS `is_member()`, os acessos ao Vault e a função transacional
-- `register_conversion()` usada pelo worker da fila.
--
-- Convenções (ver guia técnico):
--   * Upsert por (workspace_id, *_id). Nunca apagar: marcar discovery_status.
--   * Tokens (usuário, página, segredos) só no Vault; as tabelas guardam o id.
--   * Uma página pertence a um único workspace.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1) Workspaces e membros
-- -----------------------------------------------------------------------------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- Helper de RLS: o usuário autenticado é membro do workspace?
create or replace function public.is_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.workspace_members m
     where m.workspace_id = ws
       and m.user_id = auth.uid()
  );
$$;

revoke all on function public.is_member(uuid) from public;
grant execute on function public.is_member(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2) Conexão Meta (uma por workspace/portfólio conectado)
-- -----------------------------------------------------------------------------
create table if not exists public.meta_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_token_secret_id uuid,
  meta_user_id text,
  meta_user_name text,
  token_type text not null default 'user' check (token_type in ('user', 'system_user')),
  scopes text[] not null default '{}',
  granted_scopes text[] not null default '{}',
  granular_scopes jsonb not null default '[]',
  expires_at timestamptz,
  data_access_expires_at timestamptz,
  is_valid boolean not null default true,
  status text not null default 'active' check (status in ('active', 'reauth_required', 'revoked')),
  last_error text,
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists meta_connections_workspace_idx on public.meta_connections (workspace_id);

-- -----------------------------------------------------------------------------
-- 3) Business Managers (portfólios)
-- -----------------------------------------------------------------------------
create table if not exists public.business_managers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  connection_id uuid references public.meta_connections(id) on delete cascade,
  bm_id text not null,
  name text,
  verification_status text,
  source text,
  discovery_status text not null default 'present' check (discovery_status in ('present', 'absent')),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists business_managers_ws_bm_unique on public.business_managers (workspace_id, bm_id);

-- -----------------------------------------------------------------------------
-- 4) Contas de anúncio
-- -----------------------------------------------------------------------------
create table if not exists public.ad_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  connection_id uuid references public.meta_connections(id) on delete cascade,
  business_id text,
  ad_account_id text not null,
  name text,
  account_status int,
  currency text,
  source text,
  discovery_status text not null default 'present' check (discovery_status in ('present', 'absent')),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists ad_accounts_ws_account_unique on public.ad_accounts (workspace_id, ad_account_id);

-- -----------------------------------------------------------------------------
-- 5) Páginas
--    Uma página só pode estar ativa em um workspace -> índice único global.
-- -----------------------------------------------------------------------------
create table if not exists public.pages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  connection_id uuid references public.meta_connections(id) on delete cascade,
  business_id text,
  page_id text not null,
  name text,
  page_token_secret_id uuid,
  token_status text not null default 'missing' check (token_status in ('ok', 'missing', 'invalid')),
  token_error text,
  source text,
  tasks text[] not null default '{}',
  discovery_status text not null default 'present' check (discovery_status in ('present', 'absent')),
  subscribed boolean not null default false,
  subscribed_fields text[] not null default '{}',
  active boolean not null default false,
  last_error text,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists pages_page_unique on public.pages (page_id);

-- -----------------------------------------------------------------------------
-- 6) Formulários e mapeamento de campos
-- -----------------------------------------------------------------------------
create table if not exists public.forms (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  page_id text not null,
  form_id text not null,
  name text,
  status text,
  locale text,
  questions jsonb not null default '[]',
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists forms_ws_form_unique on public.forms (workspace_id, form_id);

create table if not exists public.field_mappings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id text not null,
  meta_field_key text not null,
  target_field text not null,
  orphaned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists field_mappings_ws_form_field_unique
  on public.field_mappings (workspace_id, form_id, meta_field_key);

-- -----------------------------------------------------------------------------
-- 7) Integrações de saída (destinos de entrega por workspace)
-- -----------------------------------------------------------------------------
create table if not exists public.integrations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  url text not null,
  secret_secret_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 8) Fila de leads (idempotente por leadgen_id)
-- -----------------------------------------------------------------------------
create table if not exists public.meta_lead_queue (
  id bigserial primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  leadgen_id text not null,
  page_id text not null,
  form_id text,
  ad_id text,
  adgroup_id text,
  created_time timestamptz,
  source text not null default 'webhook' check (source in ('webhook', 'polling', 'backfill')),
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'failed')),
  attempts int not null default 0,
  last_error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);
create unique index if not exists meta_lead_queue_leadgen_unique on public.meta_lead_queue (leadgen_id);
create index if not exists meta_lead_queue_status_idx on public.meta_lead_queue (status, received_at);

-- -----------------------------------------------------------------------------
-- 9) Leads e conversões
-- -----------------------------------------------------------------------------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text,
  phone text,
  name text,
  first_conversion_id uuid,
  last_conversion_id uuid,
  conversions_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists leads_ws_email_unique on public.leads (workspace_id, email) where email is not null;

create table if not exists public.conversions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  leadgen_id text not null,
  lead_id uuid references public.leads(id) on delete set null,
  page_id text,
  form_id text,
  ad_id text,
  ad_name text,
  adset_id text,
  adset_name text,
  campaign_id text,
  campaign_name text,
  is_organic boolean not null default false,
  is_test boolean not null default false,
  platform text,
  raw_payload jsonb not null default '{}',
  mapped_data jsonb not null default '{}',
  source text not null default 'webhook' check (source in ('webhook', 'polling', 'backfill')),
  converted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists conversions_leadgen_unique on public.conversions (leadgen_id);

-- -----------------------------------------------------------------------------
-- 10) Entregas de webhook (por conversão e integração de destino)
-- -----------------------------------------------------------------------------
create table if not exists public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversion_id uuid references public.conversions(id) on delete cascade,
  integration_id uuid references public.integrations(id) on delete set null,
  url text,
  status text not null default 'pending' check (status in ('pending', 'delivered', 'failed')),
  delivery_attempts int not null default 0,
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists webhook_deliveries_status_idx on public.webhook_deliveries (status, created_at);

-- -----------------------------------------------------------------------------
-- 11) Rodadas de sincronização
-- -----------------------------------------------------------------------------
create table if not exists public.meta_sync_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  connection_id uuid references public.meta_connections(id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  counts jsonb not null default '{}',
  warnings jsonb not null default '[]'
);

-- =============================================================================
-- RLS: leitura por membro; escrita restrita ao service_role (Edge Functions).
-- =============================================================================
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.meta_connections enable row level security;
alter table public.business_managers enable row level security;
alter table public.ad_accounts enable row level security;
alter table public.pages enable row level security;
alter table public.forms enable row level security;
alter table public.field_mappings enable row level security;
alter table public.integrations enable row level security;
alter table public.meta_lead_queue enable row level security;
alter table public.leads enable row level security;
alter table public.conversions enable row level security;
alter table public.webhook_deliveries enable row level security;
alter table public.meta_sync_runs enable row level security;

-- Leitura para membros do workspace.
create policy "member read" on public.workspaces for select using (public.is_member(id));
create policy "member read" on public.meta_connections for select using (public.is_member(workspace_id));
create policy "member read" on public.business_managers for select using (public.is_member(workspace_id));
create policy "member read" on public.ad_accounts for select using (public.is_member(workspace_id));
create policy "member read" on public.pages for select using (public.is_member(workspace_id));
create policy "member read" on public.forms for select using (public.is_member(workspace_id));
create policy "member read" on public.field_mappings for select using (public.is_member(workspace_id));
create policy "member read" on public.integrations for select using (public.is_member(workspace_id));
create policy "member read" on public.leads for select using (public.is_member(workspace_id));
create policy "member read" on public.conversions for select using (public.is_member(workspace_id));
create policy "member read" on public.webhook_deliveries for select using (public.is_member(workspace_id));
create policy "member read" on public.meta_sync_runs for select using (public.is_member(workspace_id));
create policy "member read" on public.meta_lead_queue for select using (public.is_member(workspace_id));

-- Membros gerenciam seus próprios vínculos de workspace.
create policy "member read" on public.workspace_members for select using (public.is_member(workspace_id));

-- =============================================================================
-- Acesso ao Vault (segredos nunca saem para o frontend).
--   - store_secret: grava/atualiza um segredo e devolve o id.
--   - read_secret : lê o valor descriptografado a partir do id.
-- Só o service_role executa (as Edge Functions usam a service role key).
-- =============================================================================
create or replace function public.store_secret(p_secret text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = vault, public
as $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then
    select vault.create_secret(p_secret, p_name) into v_id;
  else
    perform vault.update_secret(v_id, p_secret);
  end if;
  return v_id;
end;
$$;

create or replace function public.read_secret(p_id uuid)
returns text
language sql
stable
security definer
set search_path = vault, public
as $$
  select decrypted_secret from vault.decrypted_secrets where id = p_id;
$$;

revoke all on function public.store_secret(text, text) from public, anon, authenticated;
revoke all on function public.read_secret(uuid) from public, anon, authenticated;
grant execute on function public.store_secret(text, text) to service_role;
grant execute on function public.read_secret(uuid) to service_role;

-- =============================================================================
-- register_conversion: upsert do lead por e-mail, grava a conversão com o
-- raw_payload e cria as entregas — tudo numa transação (idempotente por
-- leadgen_id). Usada pelo process-queue e pelo reconcile-leads.
-- =============================================================================
create or replace function public.register_conversion(
  p_workspace_id uuid,
  p_leadgen_id text,
  p_conversion jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead_id uuid;
  v_conversion_id uuid;
  v_email text;
  v_phone text;
  v_name text;
  v_count int;
  v_first uuid;
  v_integration record;
begin
  -- Idempotência: se a conversão já existe, devolve o id existente.
  select id into v_conversion_id from public.conversions where leadgen_id = p_leadgen_id;
  if v_conversion_id is not null then
    return v_conversion_id;
  end if;

  v_email := nullif(lower(trim(coalesce(p_conversion->>'email', ''))), '');
  v_phone := nullif(regexp_replace(coalesce(p_conversion->>'phone', ''), '\D', '', 'g'), '');
  v_name  := nullif(trim(coalesce(p_conversion->>'name', '')), '');

  if v_email is not null then
    select id, conversions_count, first_conversion_id
      into v_lead_id, v_count, v_first
      from public.leads
     where workspace_id = p_workspace_id and email = v_email
     for update;
  end if;

  if v_lead_id is null then
    insert into public.leads (workspace_id, email, phone, name)
    values (p_workspace_id, v_email, v_phone, v_name)
    returning id, conversions_count, first_conversion_id into v_lead_id, v_count, v_first;
  end if;

  insert into public.conversions (
    workspace_id, leadgen_id, lead_id, page_id, form_id, ad_id, ad_name,
    adset_id, adset_name, campaign_id, campaign_name, is_organic, is_test,
    platform, raw_payload, mapped_data, source, converted_at
  ) values (
    p_workspace_id,
    p_leadgen_id,
    v_lead_id,
    p_conversion->>'page_id',
    p_conversion->>'form_id',
    p_conversion->>'ad_id',
    p_conversion->>'ad_name',
    p_conversion->>'adset_id',
    p_conversion->>'adset_name',
    p_conversion->>'campaign_id',
    p_conversion->>'campaign_name',
    coalesce((p_conversion->>'is_organic')::boolean, false),
    coalesce((p_conversion->>'is_test')::boolean, false),
    p_conversion->>'platform',
    coalesce(p_conversion->'raw_payload', '{}'::jsonb),
    coalesce(p_conversion->'mapped_data', '{}'::jsonb),
    coalesce(p_conversion->>'source', 'webhook'),
    coalesce((p_conversion->>'converted_at')::timestamptz, now())
  )
  returning id into v_conversion_id;

  update public.leads l
     set conversions_count = coalesce(v_count, 0) + 1,
         first_conversion_id = coalesce(v_first, v_conversion_id),
         last_conversion_id = v_conversion_id,
         phone = coalesce(l.phone, v_phone),
         name = coalesce(l.name, v_name),
         updated_at = now()
   where l.id = v_lead_id;

  -- Cria uma entrega pendente por integração ativa do workspace.
  for v_integration in
    select id, url
      from public.integrations
     where workspace_id = p_workspace_id and active
  loop
    insert into public.webhook_deliveries (workspace_id, conversion_id, integration_id, url)
    values (p_workspace_id, v_conversion_id, v_integration.id, v_integration.url);
  end loop;

  return v_conversion_id;
end;
$$;

revoke all on function public.register_conversion(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.register_conversion(uuid, text, jsonb) to service_role;
