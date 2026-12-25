import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ENV } from "./env";

let _admin: SupabaseClient | null = null;

/**
 * Cliente Supabase com a service role key. Usado apenas no servidor para
 * validar tokens de sessão e sincronizar usuários com `auth.users`.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  if (!_admin) {
    if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) {
      console.warn(
        "[Supabase] SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY não estão configuradas."
      );
      return null;
    }
    _admin = createClient(ENV.supabaseUrl, ENV.supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return _admin;
}

export type SupabaseUserInfo = {
  authUserId: string;
  email: string | null;
  name: string | null;
  loginMethod: string | null;
};

/**
 * Valida um access token do Supabase Auth e devolve os dados básicos do usuário.
 * Retorna `null` quando o token é inválido/expirado.
 */
export async function getSupabaseUser(
  accessToken: string
): Promise<SupabaseUserInfo | null> {
  const client = getSupabaseAdmin();
  if (!client) return null;

  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data.user) {
    if (error) console.warn("[Supabase] Token inválido:", error.message);
    return null;
  }

  const user = data.user;
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    typeof metadata.full_name === "string"
      ? metadata.full_name
      : typeof metadata.name === "string"
        ? metadata.name
        : null;

  return {
    authUserId: user.id,
    email: user.email ?? null,
    name,
    loginMethod: user.app_metadata?.provider ?? null,
  };
}
