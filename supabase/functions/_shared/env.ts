// Variáveis de ambiente das Edge Functions.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são injetadas automaticamente pelo
// runtime do Supabase; as demais devem ser configuradas com
// `supabase secrets set META_APP_ID=... META_APP_SECRET=...` etc.

function env(name: string, fallback = ""): string {
  return Deno.env.get(name) ?? fallback;
}

export const SUPABASE_URL = env("SUPABASE_URL");
export const SERVICE_ROLE_KEY = env("SUPABASE_SERVICE_ROLE_KEY") || env("SERVICE_ROLE_KEY");

// App Meta (um único app para todo o sistema — ver guia, seção 2).
export const META_APP_ID = env("META_APP_ID");
export const META_APP_SECRET = env("META_APP_SECRET");
export const META_VERIFY_TOKEN = env("META_VERIFY_TOKEN");
export const META_GRAPH_VERSION = env("META_GRAPH_VERSION", "v26.0");

// URI exata cadastrada em Facebook Login (deve bater caractere por caractere).
export const META_OAUTH_REDIRECT_URI = env("META_OAUTH_REDIRECT_URI");

// Para onde redirecionar o usuário de volta após o OAuth (o painel).
export const APP_URL = env("APP_URL");

// Segredo para assinar o `state` do OAuth (padrão: o app secret).
export const STATE_SECRET = env("STATE_SECRET") || META_APP_SECRET;

// Segredo compartilhado exigido pelas funções chamadas pelo pg_cron.
export const CRON_SECRET = env("CRON_SECRET");

// Permissões solicitadas no login (guia, seção 3).
export const OAUTH_SCOPES = [
  "leads_retrieval",
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_metadata",
  "pages_manage_ads",
  "business_management",
  "ads_read",
] as const;

export function requireEnv(...names: string[]): void {
  const missing = names.filter((n) => !env(n));
  if (missing.length > 0) {
    throw new Error(`Variáveis de ambiente ausentes: ${missing.join(", ")}`);
  }
}
