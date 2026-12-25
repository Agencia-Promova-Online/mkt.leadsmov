-- =============================================================================
-- Webhooks de saída — URL de entrega + páginas que disparam
-- =============================================================================
-- A tabela `integrations` (migration base) guarda o destino de entrega. Aqui ela
-- ganha a seleção de páginas que dispara o webhook e o painel passa a poder
-- gerenciá-la. `register_conversion()` é reescrita para só criar a entrega das
-- integrações cuja seleção inclui a página da conversão (lista vazia = todas).
--
-- O worker de entrega é a Edge Function `dispatch-webhooks`, agendada no fim
-- deste arquivo (a cada minuto, como o process-queue).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Seleção de páginas por integração.
--    Lista vazia significa "todas as páginas do workspace".
-- -----------------------------------------------------------------------------
alter table public.integrations
  add column if not exists page_ids text[] not null default '{}';

-- -----------------------------------------------------------------------------
-- 2) Escrita pelo painel: membros gerenciam as integrações do próprio workspace.
--    (A leitura já é liberada na migration base.)
-- -----------------------------------------------------------------------------
drop policy if exists "member insert" on public.integrations;
drop policy if exists "member update" on public.integrations;
drop policy if exists "member delete" on public.integrations;

create policy "member insert" on public.integrations
  for insert with check (public.is_member(workspace_id));

create policy "member update" on public.integrations
  for update using (public.is_member(workspace_id)) with check (public.is_member(workspace_id));

create policy "member delete" on public.integrations
  for delete using (public.is_member(workspace_id));

-- -----------------------------------------------------------------------------
-- 3) register_conversion: cria a entrega pendente apenas das integrações ativas
--    cuja seleção de páginas inclui a página desta conversão.
-- -----------------------------------------------------------------------------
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

  -- Cria uma entrega pendente por integração ativa cuja seleção de páginas
  -- inclui a página desta conversão (lista vazia = todas as páginas).
  for v_integration in
    select id, url
      from public.integrations
     where workspace_id = p_workspace_id
       and active
       and (
         coalesce(array_length(page_ids, 1), 0) = 0
         or (p_conversion->>'page_id') = any(page_ids)
       )
  loop
    insert into public.webhook_deliveries (workspace_id, conversion_id, integration_id, url)
    values (p_workspace_id, v_conversion_id, v_integration.id, v_integration.url);
  end loop;

  return v_conversion_id;
end;
$$;

revoke all on function public.register_conversion(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.register_conversion(uuid, text, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- 4) Agendamento do worker de entrega (a cada minuto, como o process-queue).
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from cron.job where jobname = 'meta-dispatch-webhooks') then
    perform cron.unschedule('meta-dispatch-webhooks');
  end if;

  perform cron.schedule('meta-dispatch-webhooks', '* * * * *',
    $cron$ select public.invoke_edge_function('dispatch-webhooks'); $cron$);
end $$;
