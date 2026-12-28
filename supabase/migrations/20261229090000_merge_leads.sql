-- -----------------------------------------------------------------------------
-- Fusão de oportunidades duplicadas
--
-- A captura de leads agrupa por e-mail (register_conversion). Formulários sem
-- e-mail acabam gerando um lead por conversão, além de leads que representam a
-- mesma pessoa por telefone. Esta função recebe os grupos já calculados (fora
-- do banco, onde vivem as regras de mapeamento) e, para cada grupo:
--   1. reaponta as conversões das duplicadas para o sobrevivente;
--   2. remove as duplicadas;
--   3. consolida contadores, primeira/última conversão e dados de identidade.
--
-- A ordem importa: as duplicadas saem antes de o sobrevivente assumir um e-mail
-- que ainda pertencia a elas, evitando colisão no índice único
-- leads_ws_email_unique (workspace_id, email).
-- -----------------------------------------------------------------------------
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

    select id into v_last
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
