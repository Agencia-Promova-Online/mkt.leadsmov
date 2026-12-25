export const ENV = {
  isProduction: process.env.NODE_ENV === "production",
  // Supabase (projeto: leadsmov-marketing)
  databaseUrl: process.env.DATABASE_URL ?? "",
  supabaseUrl: process.env.SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  // Chave de criptografia dos tokens Meta (também usada como segredo de sessão legado)
  cookieSecret: process.env.JWT_SECRET ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  ownerEmail: process.env.OWNER_EMAIL ?? "",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  metaAccessToken: process.env.META_ACCESS_TOKEN ?? "",
  metaGraphApiVersion: process.env.META_GRAPH_API_VERSION ?? "v26.0",
  metaWebhookVerifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN ?? "",
};
