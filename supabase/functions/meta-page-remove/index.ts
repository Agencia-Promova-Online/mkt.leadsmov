// meta-page-remove — remove uma Página conectada do sistema.
// Desinscreve a Página no webhook do app na Meta (para de enviar leads) e marca
// user_removed = true + discovery_status = 'absent', escondendo-a de vez.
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

    const body = (await req.json().catch(() => ({}))) as { workspace_id?: string; page_id?: string };
    if (!body.workspace_id || !body.page_id) {
      return json({ error: "workspace_id e page_id são obrigatórios." }, { status: 400 });
    }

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

    // Desinscreve a Página do webhook do app na Meta (para de enviar leadgen).
    // A remoção no sistema acontece mesmo se a chamada à Meta falhar.
    const pageToken = await readSecret(admin, page.page_token_secret_id);
    let unsubscribed = false;
    let warning: string | null = null;

    if (pageToken) {
      try {
        const res = await fetch(
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${page.page_id}/subscribed_apps?access_token=${encodeURIComponent(pageToken)}`,
          { method: "DELETE" },
        );
        const result = await res.json().catch(() => ({}));
        unsubscribed = res.ok && result?.success !== false;
        if (!unsubscribed) warning = result?.error?.message ?? `HTTP ${res.status}`;
      } catch (err) {
        warning = err instanceof Error ? err.message : String(err);
      }
    } else {
      warning = "Página sem token no Vault; apenas ocultada no sistema.";
    }

    const nowIso = new Date().toISOString();
    await admin.from("pages").update({
      user_removed: true,
      removed_at: nowIso,
      discovery_status: "absent",
      subscribed: false,
      subscribed_fields: [],
      active: false,
      last_error: warning,
      updated_at: nowIso,
    }).eq("id", page.id);

    return json({ ok: true, unsubscribed, warning });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
