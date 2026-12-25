// Acesso ao Supabase Vault pelos wrappers SQL `store_secret`/`read_secret`.
// Os segredos nunca trafegam para o frontend: as tabelas guardam apenas o id.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export async function storeSecret(client: SupabaseClient, secret: string, name: string): Promise<string> {
  const { data, error } = await client.rpc("store_secret", { p_secret: secret, p_name: name });
  if (error) throw new Error(`Falha ao gravar segredo no Vault: ${error.message}`);
  return data as string;
}

export async function readSecret(client: SupabaseClient, id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  const { data, error } = await client.rpc("read_secret", { p_id: id });
  if (error) throw new Error(`Falha ao ler segredo do Vault: ${error.message}`);
  return (data as string | null) ?? null;
}
