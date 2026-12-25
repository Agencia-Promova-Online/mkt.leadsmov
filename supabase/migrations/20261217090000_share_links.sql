-- =============================================================================
-- share_links — links públicos de visualização somente leitura (client access).
-- Portada do schema drizzle (shareLinks). `accountIds` e `settings` guardam JSON
-- serializado em texto, igual ao backend Node. `createdByOpenId` recebe o id do
-- usuário autenticado no Supabase Auth (auth.uid()).
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'share_link_period') then
    create type public.share_link_period as enum ('last_7d', 'last_30d', 'last_90d', 'this_month', 'custom');
  end if;
end $$;

create table if not exists public.share_links (
  id serial primary key,
  token varchar(96) not null unique,
  name varchar(160) not null,
  "accountIds" text not null,
  period public.share_link_period not null default 'last_30d',
  "customSince" varchar(10),
  "customUntil" varchar(10),
  settings text not null,
  "createdByOpenId" varchar(64) not null,
  "expiresAt" timestamptz,
  "revokedAt" timestamptz,
  "createdAt" timestamptz not null default now(),
  "lastViewedAt" timestamptz
);

create index if not exists share_links_created_by_idx on public.share_links ("createdByOpenId", "createdAt" desc);
create index if not exists share_links_token_idx on public.share_links (token);

-- RLS ligado e SEM políticas: anon/authenticated ficam bloqueados por padrão.
-- O service_role (Edge Functions) ignora RLS.
alter table public.share_links enable row level security;
