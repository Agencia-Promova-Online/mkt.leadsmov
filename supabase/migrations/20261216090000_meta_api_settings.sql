-- =============================================================================
-- meta_api_settings — token Meta global usado pelo dashboard (Home).
-- Portada do schema drizzle (metaApiSettings). Guarda apenas o token CIFRADO
-- (AES-256-GCM, chave derivada de JWT_SECRET, partes em base64url). Nunca é
-- exposta ao frontend: só o service_role (Edge Functions) e o backend leem.
-- =============================================================================

create table if not exists public.meta_api_settings (
  id integer primary key,
  "encryptedAccessToken" text,
  "appId" varchar(64),
  "encryptedAppSecret" text,
  "tokenLast4" varchar(8),
  "updatedByOpenId" varchar(64),
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

-- RLS ligado e SEM políticas: anon/authenticated ficam bloqueados por padrão.
-- O service_role (Edge Functions) e a conexão direta ignoram RLS.
alter table public.meta_api_settings enable row level security;
