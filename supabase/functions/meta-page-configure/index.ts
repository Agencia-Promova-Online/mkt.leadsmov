// meta-page-configure — guia, seção 8.
// Ativa/desativa a captura de uma página via subscribed_apps, com o token da
// própria página guardado no Vault.
import { META_GRAPH_VERSION, requireEnv } from "../_shared/env.ts";
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";
import { readSecret } from "../_shared/secrets.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });

  try {
    requireEnv("META_APP_ID", "META_APP_SECRET");

    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: userData, error: userError } = await userClient(authHeader).auth.getUser();
    if (userError || !userData.user) return json({ error: "Não autenticado." }, { status: 401 });
    const userId = userData.user.id;

    const body = (await req.json().catch(() => ({}))) as { workspace_id?: string; page_id?: string; active?: boolean };
    if (!body.workspace_id || !body.page_id) {
      return json({ error: "workspace_id e page_id são obrigatórios." }, { status: 400 });
    }
    const active = body.active ?? true;

    const admin = adminClient();
    const { data: member } = await admin
      .from("workspace_members").select("user_id")
      .eq("workspace_id", body.workspace_id).eq("user_id", userId).maybeSingle();
    if (!member) return json({ error: "Usuário não é membro deste workspace." }, { status: 403 });

    const { data: page } = await admin
      .from("pages")
      .select("id, page_id, page_token_secret_id")
      .eq("workspace_id", body.workspace_id)
      .eq("page_id", body.page_id)
      .maybeSingle();
    if (!page) return json({ error: "Página não encontrada neste workspace." }, { status: 404 });

    const pageToken = await readSecret(admin, page.page_token_secret_id);
    if (!pageToken) return json({ error: "Página sem token válido no Vault." }, { status: 400 });

    const graphUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${page.page_id}/subscribed_apps`;
    let ok = false;
    let lastError: string | null = null;

    if (active) {
      const res = await fetch(graphUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ subscribed_fields: "leadgen", access_token: pageToken }),
      });
      const result = await res.json().catch(() => ({}));
      ok = res.ok && result?.success !== false;
      if (!ok) lastError = result?.error?.message ?? `HTTP ${res.status}`;
    } else {
      const res = await fetch(`${graphUrl}?access_token=${encodeURIComponent(pageToken)}`, { method: "DELETE" });
      const result = await res.json().catch(() => ({}));
      ok = res.ok;
      if (!ok) lastError = result?.error?.message ?? `HTTP ${res.status}`;
    }

    await admin.from("pages").update({
      subscribed: ok ? active : false,
      subscribed_fields: ok && active ? ["leadgen"] : [],
      active: ok ? active : false,
      last_error: lastError,
      updated_at: new Date().toISOString(),
    }).eq("id", page.id);

    if (!ok) return json({ ok: false, error: lastError }, { status: 502 });
    return json({ ok: true, active });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
