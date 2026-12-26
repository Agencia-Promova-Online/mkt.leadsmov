-- -----------------------------------------------------------------------------
-- Remoção de páginas conectadas
-- -----------------------------------------------------------------------------
-- Permite ao usuário "remover" uma Página do sistema. O registro é mantido
-- (padrão do projeto: nunca apagar), mas user_removed = true faz com que a
-- Página fique oculta e o meta-sync nunca a reative como 'present', mesmo que o
-- acesso na Meta ainda esteja concedido.
alter table public.pages
  add column if not exists user_removed boolean not null default false,
  add column if not exists removed_at timestamptz;
