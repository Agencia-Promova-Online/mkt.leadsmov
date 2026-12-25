-- =============================================================================
-- Integração com o Supabase Auth + endurecimento de segurança (RLS)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Mantém `public.users` sincronizada com `auth.users`.
--    - Se já existir um usuário legado com o mesmo e-mail, apenas vincula o
--      `authUserId` (preserva dados antigos chaveados por `openId`).
--    - Caso contrário, cria a linha com `openId = auth.users.id`.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is not null then
    update public.users
       set "authUserId" = new.id,
           "lastSignedIn" = now(),
           "updatedAt" = now()
     where email = new.email
       and "authUserId" is null;

    if found then
      return new;
    end if;
  end if;

  insert into public.users (
    "openId",
    "authUserId",
    email,
    name,
    "loginMethod",
    role,
    "lastSignedIn"
  )
  values (
    new.id::text,
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    coalesce(new.raw_app_meta_data->>'provider', 'email'),
    'user',
    now()
  )
  on conflict ("openId") do update
    set "authUserId" = excluded."authUserId",
        email = coalesce(excluded.email, public.users.email),
        name = coalesce(excluded.name, public.users.name),
        "lastSignedIn" = now(),
        "updatedAt" = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert or update on auth.users
  for each row execute function public.handle_new_auth_user();

-- -----------------------------------------------------------------------------
-- 2) Habilita RLS em todas as tabelas do app.
--    O acesso do navegador acontece somente via tRPC (servidor), que usa a
--    conexão `postgres` e ignora RLS. Sem políticas, os papéis `anon` e
--    `authenticated` do PostgREST ficam bloqueados (nega tudo por padrão).
-- -----------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.meta_api_settings enable row level security;
alter table public.share_links enable row level security;
alter table public.meta_lead_oauth_states enable row level security;
alter table public.meta_lead_accounts enable row level security;
alter table public.meta_lead_pages enable row level security;
alter table public.meta_lead_forms enable row level security;
alter table public.meta_leads enable row level security;
alter table public.meta_lead_events enable row level security;
alter table public.meta_lead_custom_fields enable row level security;
alter table public.meta_lead_field_mappings enable row level security;
alter table public.meta_lead_settings enable row level security;
