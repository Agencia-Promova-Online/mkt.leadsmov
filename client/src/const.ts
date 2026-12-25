/**
 * Inicia o fluxo de login. Com o Supabase Auth a autenticação acontece na
 * página dedicada `/login`, então basta navegar até ela.
 *
 * Tem efeito colateral (navegação), por isso deve ser chamada em um handler de
 * evento ou efeito — nunca durante a renderização.
 */
export const startLogin = () => {
  const redirect = `${window.location.pathname}${window.location.search}`;
  const target = redirect && redirect !== "/login" ? `/login?redirect=${encodeURIComponent(redirect)}` : "/login";
  window.location.href = target;
};
