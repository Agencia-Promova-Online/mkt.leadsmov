-- =============================================================================
-- Agendamento do pipeline de Leads Ads com pg_cron + pg_net
-- =============================================================================
-- Antes de rodar esta migration:
--   1. Publique as Edge Functions (`supabase functions deploy process-queue`,
--      `reconcile-leads`, `check-tokens`, ...).
--   2. Configure os segredos do cron no Vault:
--        select public.set_cron_config(
--          'https://shadobwgwflrhxvyialx.supabase.co',
--          'um-segredo-forte-qualquer'
--        );
--      (o mesmo valor deve ir em `supabase secrets set CRON_SECRET=...`).
-- =============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Guarda a URL do projeto e o segredo do cron no Vault (idempotente).
create or replace function public.set_cron_config(p_project_url text, p_cron_secret text)
returns void
language plpgsql
security definer
set search_path = vault, public
as $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'project_url';
  if v_id is null then
    perform vault.create_secret(p_project_url, 'project_url');
  else
    perform vault.update_secret(v_id, p_project_url);
  end if;

  select id into v_id from vault.secrets where name = 'cron_secret';
  if v_id is null then
    perform vault.create_secret(p_cron_secret, 'cron_secret');
  else
    perform vault.update_secret(v_id, p_cron_secret);
  end if;
end;
$$;

revoke all on function public.set_cron_config(text, text) from public, anon, authenticated;
grant execute on function public.set_cron_config(text, text) to service_role;

-- Chama uma Edge Function via pg_net, enviando o cabeçalho x-cron-secret.
create or replace function public.invoke_edge_function(p_name text, p_body jsonb default '{}'::jsonb)
returns bigint
language plpgsql
security definer
set search_path = public, vault, net
as $$
declare
  v_project_url text;
  v_secret text;
  v_request_id bigint;
begin
  select decrypted_secret into v_project_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';

  if v_project_url is null then
    raise exception 'Configure a URL do projeto com public.set_cron_config(...) antes de agendar.';
  end if;

  select net.http_post(
    url := rtrim(v_project_url, '/') || '/functions/v1/' || p_name,
    body := coalesce(p_body, '{}'::jsonb),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', coalesce(v_secret, '')
    )
  ) into v_request_id;

  return v_request_id;
end;
$$;

revoke all on function public.invoke_edge_function(text, jsonb) from public, anon, authenticated;
grant execute on function public.invoke_edge_function(text, jsonb) to service_role;

-- =============================================================================
-- Agendamentos (idempotentes: remove antes de recriar).
--   * process-queue   : a cada minuto (drena a fila).
--   * reconcile-leads : a cada 10 minutos (rede de segurança).
--   * check-tokens    : de hora em hora.
-- =============================================================================

do $$
begin
  if exists (select 1 from cron.job where jobname = 'meta-process-queue') then
    perform cron.unschedule('meta-process-queue');
  end if;
  if exists (select 1 from cron.job where jobname = 'meta-reconcile-leads') then
    perform cron.unschedule('meta-reconcile-leads');
  end if;
  if exists (select 1 from cron.job where jobname = 'meta-check-tokens') then
    perform cron.unschedule('meta-check-tokens');
  end if;

  perform cron.schedule('meta-process-queue', '* * * * *',
    $cron$ select public.invoke_edge_function('process-queue'); $cron$);
  perform cron.schedule('meta-reconcile-leads', '*/10 * * * *',
    $cron$ select public.invoke_edge_function('reconcile-leads'); $cron$);
  perform cron.schedule('meta-check-tokens', '0 * * * *',
    $cron$ select public.invoke_edge_function('check-tokens'); $cron$);
end $$;
