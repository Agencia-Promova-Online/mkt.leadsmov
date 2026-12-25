// check-tokens — guia, seção 12.
// Roda de hora em hora: valida os tokens de usuário e de página e marca
// `reauth_required` / `token_status = invalid` quando necessário.
import { requireEnv } from "../_shared/env.ts";
import { json, preflight } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabase.ts";
import { readSecret } from "../_shared/secrets.ts";
import { isAuthorizedCron } from "../_shared/cron.ts";
import { debugToken } from "../_shared/graph.ts";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function toDate(unixSeconds: number | undefined): string | null {
  if (!unixSeconds || unixSeconds <= 0) return null;
  return new Date(unixSeconds * 1000).toISOString();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });
  if (!isAuthorizedCron(req)) return json({ error: "Não autorizado." }, { status: 401 });

  try {
    requireEnv("META_APP_ID", "META_APP_SECRET");
    const admin = adminClient();
    let reauthMarked = 0;
    let invalidPages = 0;
    const warnings: string[] = [];

    // ---- Tokens de usuário (conexões) ----
    const { data: connections } = await admin
      .from("meta_connections")
      .select("id, user_token_secret_id, data_access_expires_at");

    for (const connection of connections ?? []) {
      const token = await readSecret(admin, connection.user_token_secret_id);
      if (!token) {
        await admin.from("meta_connections").update({ is_valid: false, status: "reauth_required", last_error: "Token ausente no Vault.", updated_at: new Date().toISOString() }).eq("id", connection.id);
        reauthMarked++;
        continue;
      }
      try {
        const debug = await debugToken(token);
        const dataExpiresAt = toDate(debug?.data_access_expires_at);
        const soon = dataExpiresAt ? new Date(dataExpiresAt).getTime() - Date.now() < SEVEN_DAYS_MS : false;
        const reauth = !(debug?.is_valid ?? false) || soon;
        await admin.from("meta_connections").update({
          is_valid: debug?.is_valid ?? false,
          expires_at: toDate(debug?.expires_at),
          data_access_expires_at: dataExpiresAt,
          status: reauth ? "reauth_required" : "active",
          last_error: reauth ? "Token inválido ou perto de expirar (menos de 7 dias)." : null,
          updated_at: new Date().toISOString(),
        }).eq("id", connection.id);
        if (reauth) reauthMarked++;
      } catch (err) {
        warnings.push(`debug_token conexão ${connection.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // ---- Tokens de página ----
    const { data: pages } = await admin
      .from("pages")
      .select("id, page_token_secret_id")
      .eq("discovery_status", "present")
      .neq("token_status", "invalid");

    for (const page of pages ?? []) {
      const token = await readSecret(admin, page.page_token_secret_id);
      if (!token) continue;
      try {
        const debug = await debugToken(token);
        if (!(debug?.is_valid ?? false)) {
          await admin.from("pages").update({ token_status: "invalid", token_error: "Token de página inválido.", updated_at: new Date().toISOString() }).eq("id", page.id);
          invalidPages++;
        }
      } catch (err) {
        warnings.push(`debug_token página ${page.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return json({ ok: true, reauthMarked, invalidPages, warnings });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
