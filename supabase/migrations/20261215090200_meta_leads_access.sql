-- =============================================================================
-- Acesso do painel ao schema do Hub Meta Lead Ads
-- =============================================================================
-- Complementa a migration base com o que o frontend precisa e que as Edge
-- Functions assumem existir:
--   1. `ensure_workspace()`: garante que o usuário autenticado tenha um
--      workspace e um vínculo (as funções exigem `workspace_members`).
--   2. Políticas de escrita para `field_mappings`, permitidas apenas a membros
--      do workspace (a leitura já é liberada na migration base).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Workspace pessoal sob demanda.
--    Chamado pelo painel via supabase.rpc('ensure_workspace'). Devolve o id do
--    workspace do usuário, criando um novo (com vínculo de owner) se não houver.
-- -----------------------------------------------------------------------------
create or replace function public.ensure_workspace(p_name text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_workspace_id uuid;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Usuário não autenticado.';
  end if;

  select m.workspace_id
    into v_workspace_id
    from public.workspace_members m
   where m.user_id = v_uid
   order by m.created_at asc
   limit 1;

  if v_workspace_id is not null then
    return v_workspace_id;
  end if;

  v_name := nullif(trim(coalesce(p_name, '')), '');
  if v_name is null then
    v_name := coalesce(
      (select u.email from auth.users u where u.id = v_uid),
      'Workspace ' || v_uid::text
    );
  end if;

  insert into public.workspaces (name) values (v_name) returning id into v_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace_id, v_uid, 'owner');

  return v_workspace_id;
end;
$$;

revoke all on function public.ensure_workspace(text) from public, anon;
grant execute on function public.ensure_workspace(text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2) Escrita do mapeamento de campos pelo painel.
--    Membro lê (policy da migration base) e também insere/atualiza/remove os
--    mapeamentos do próprio workspace.
-- -----------------------------------------------------------------------------
drop policy if exists "member insert" on public.field_mappings;
drop policy if exists "member update" on public.field_mappings;
drop policy if exists "member delete" on public.field_mappings;

create policy "member insert" on public.field_mappings
  for insert with check (public.is_member(workspace_id));

create policy "member update" on public.field_mappings
  for update using (public.is_member(workspace_id)) with check (public.is_member(workspace_id));

create policy "member delete" on public.field_mappings
  for delete using (public.is_member(workspace_id));
