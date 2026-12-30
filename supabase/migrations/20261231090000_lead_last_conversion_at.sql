-- -----------------------------------------------------------------------------
-- Data da última conversão do lead
--
-- A Base de leads ordena por recência, mas `leads.created_at` é o momento em que
-- o lead entrou no sistema — na importação de leads antigos, praticamente o
-- mesmo instante para todo o lote — e `updated_at` só marca quando o sistema
-- processou algo. Nenhum dos dois reflete a data real da conversão
-- (`conversions.converted_at`, a `created_time` da Meta).
--
-- Esta migration cria `leads.last_conversion_at`, preenche a base existente e
-- passa a mantê-la em `register_conversion` (a cada conversão nova) e em
-- `apply_lead_merges` (ao consolidar duplicadas).
-- -----------------------------------------------------------------------------

alter table public.leads
  add column if not exists last_conversion_at timestamptz;

create index if not exists leads_ws_last_conversion_idx
  on public.leads (workspace_id, last_conversion_at desc nulls last);

-- Preenche os leads que já existem com a conversão mais recente de cada um.
update public.leads l
   set last_conversion_at = agg.last_at
  from (
    select lead_id, max(coalesce(converted_at, created_at)) as last_at
      from public.conversions
     where lead_id is not null
     group by lead_id
  ) agg
 where agg.lead_id = l.id
   and l.last_conversion_at is distinct from agg.last_at;

-- =============================================================================
-- register_conversion: mesma lógica de antes, agora gravando a data real da
-- conversão em leads.last_conversion_at.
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
  v_converted_at timestamptz;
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
  v_converted_at := coalesce((p_conversion->>'converted_at')::timestamptz, now());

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
    v_converted_at
  )
  returning id into v_conversion_id;

  update public.leads l
     set conversions_count = coalesce(v_count, 0) + 1,
         first_conversion_id = coalesce(v_first, v_conversion_id),
         last_conversion_id = v_conversion_id,
         -- GREATEST ignora NULL: o primeiro registro assume a data da conversão.
         last_conversion_at = greatest(l.last_conversion_at, v_converted_at),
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

-- =============================================================================
-- apply_lead_merges: consolida também a última conversão do sobrevivente, já
-- que as conversões das duplicadas passam a pertencer a ele.
-- =============================================================================
create or replace function public.apply_lead_merges(
  p_workspace_id uuid,
  p_groups jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group jsonb;
  v_survivor uuid;
  v_duplicates uuid[];
  v_name text;
  v_email text;
  v_phone text;
  v_first uuid;
  v_last uuid;
  v_last_at timestamptz;
  v_count int;
  v_groups int := 0;
  v_removed int := 0;
begin
  for v_group in select value from jsonb_array_elements(coalesce(p_groups, '[]'::jsonb))
  loop
    v_survivor := nullif(v_group->>'survivor', '')::uuid;
    select coalesce(array_agg(item::uuid), '{}'::uuid[])
      into v_duplicates
      from jsonb_array_elements_text(coalesce(v_group->'duplicates', '[]'::jsonb)) as item;

    if v_survivor is null or array_length(v_duplicates, 1) is null then
      continue;
    end if;

    v_name := nullif(v_group->>'name', '');
    v_email := nullif(v_group->>'email', '');
    v_phone := nullif(v_group->>'phone', '');

    -- 1) As conversões das duplicadas passam a pertencer ao sobrevivente.
    update public.conversions
       set lead_id = v_survivor
     where workspace_id = p_workspace_id
       and lead_id = any(v_duplicates);

    -- 2) Remove as duplicadas (a FK é `on delete set null`; já reapontamos acima).
    delete from public.leads
     where workspace_id = p_workspace_id
       and id = any(v_duplicates);
    v_removed := v_removed + array_length(v_duplicates, 1);

    -- 3) Consolida o sobrevivente com o conjunto final de conversões.
    select count(*) into v_count
      from public.conversions
     where lead_id = v_survivor;

    select id into v_first
      from public.conversions
     where lead_id = v_survivor
     order by coalesce(converted_at, created_at) asc, id asc
     limit 1;

    select id, coalesce(converted_at, created_at) into v_last, v_last_at
      from public.conversions
     where lead_id = v_survivor
     order by coalesce(converted_at, created_at) desc, id desc
     limit 1;

    update public.leads
       set name = coalesce(v_name, name),
           email = coalesce(v_email, email),
           phone = coalesce(v_phone, phone),
           conversions_count = v_count,
           first_conversion_id = v_first,
           last_conversion_id = v_last,
           last_conversion_at = v_last_at,
           updated_at = now()
     where workspace_id = p_workspace_id
       and id = v_survivor;

    v_groups := v_groups + 1;
  end loop;

  return jsonb_build_object('groups', v_groups, 'leads_removed', v_removed);
end;
$$;

revoke all on function public.apply_lead_merges(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_lead_merges(uuid, jsonb) to service_role;
