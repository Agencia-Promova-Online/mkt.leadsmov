// meta-oauth-callback — guia, seções 4.3 e 5.
// Recebida pelo redirect do Facebook (sem JWT). Troca o código por um token de
// longa duração, roda o debug_token, guarda o token no Vault e grava a conexão.
import { META_OAUTH_REDIRECT_URI, APP_URL, requireEnv } from "../_shared/env.ts";
import { json, text } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabase.ts";
import { storeSecret } from "../_shared/secrets.ts";
import { verifyState } from "../_shared/state.ts";
import { debugToken, exchangeCodeForToken, graphGet } from "../_shared/graph.ts";

function toDate(unixSeconds: number | undefined): string | null {
  if (!unixSeconds || unixSeconds <= 0) return null;
  return new Date(unixSeconds * 1000).toISOString();
}

Deno.serve(async (req) => {
  if (req.method !== "GET") return json({ error: "Use GET" }, { status: 405 });

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const stateParam = url.searchParams.get("state");
  if (url.searchParams.get("error")) {
    return text(`Autorização recusada: ${url.searchParams.get("error_description") ?? url.searchParams.get("error")}`, { status: 400 });
  }
  if (!code || !stateParam) return text("Parâmetros `code`/`state` ausentes.", { status: 400 });

  const state = await verifyState(stateParam);
  if (!state) return text("State inválido ou expirado. Refaça a conexão.", { status: 400 });

  try {
    requireEnv("META_APP_ID", "META_APP_SECRET", "META_OAUTH_REDIRECT_URI");

    // 1) Código -> token de longa duração.
    const tokens = await exchangeCodeForToken(code, META_OAUTH_REDIRECT_URI);

    // 2) Verifica o que foi realmente concedido.
    const debug = await debugToken(tokens.access_token);

    // 3) Identifica quem conectou.
    const me = await graphGet<{ id: string; name?: string }>("me", { fields: "id,name" }, tokens.access_token);

    const admin = adminClient();

    // 4) Guarda o token no Vault e grava apenas o id do segredo.
    const secretId = await storeSecret(admin, tokens.access_token, `meta_user_token_${state.workspace_id}`);

    const record = {
      workspace_id: state.workspace_id,
      user_token_secret_id: secretId,
      meta_user_id: me.id,
      meta_user_name: me.name ?? null,
      token_type: debug?.type === "SYSTEM_USER" ? "system_user" : "user",
      scopes: debug?.scopes ?? [],
      granted_scopes: debug?.scopes ?? [],
      granular_scopes: debug?.granular_scopes ?? [],
      expires_at: toDate(debug?.expires_at),
      data_access_expires_at: toDate(debug?.data_access_expires_at),
      is_valid: debug?.is_valid ?? true,
      status: "active",
      last_error: null,
      updated_at: new Date().toISOString(),
    };

    const { data: existing } = await admin
      .from("meta_connections")
      .select("id")
      .eq("workspace_id", state.workspace_id)
      .eq("meta_user_id", me.id)
      .maybeSingle();

    if (existing) {
      const { error } = await admin.from("meta_connections").update(record).eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await admin.from("meta_connections").insert(record);
      if (error) throw error;
    }

    const target = APP_URL
      ? `${APP_URL.replace(/\/$/, "")}/?meta_oauth=success&workspace=${state.workspace_id}`
      : undefined;
    if (target) return Response.redirect(target, 302);
    return json({ ok: true, workspace_id: state.workspace_id, meta_user_id: me.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const target = APP_URL
      ? `${APP_URL.replace(/\/$/, "")}/?meta_oauth=error&reason=${encodeURIComponent(message)}`
      : undefined;
    if (target) return Response.redirect(target, 302);
    return json({ error: message }, { status: 500 });
  }
});
