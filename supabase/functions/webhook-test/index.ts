// webhook-test — reenvio/teste manual de um lead por uma integração configurada.
// Autenticado pelo painel: exige JWT e vínculo com o workspace. Monta o mesmo
// payload do worker e envia agora, devolvendo o status do destino.
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";
import { buildLeadPayload, postWebhook } from "../_shared/webhook.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: userData, error: userError } = await userClient(authHeader).auth.getUser();
    if (userError || !userData.user) return json({ error: "Não autenticado." }, { status: 401 });

    const body = (await req.json().catch(() => ({}))) as {
      workspace_id?: string;
      integration_id?: string;
      lead_id?: string;
    };
    if (!body.workspace_id || !body.integration_id || !body.lead_id) {
      return json({ error: "workspace_id, integration_id e lead_id são obrigatórios." }, { status: 400 });
    }

    const admin = adminClient();
    const { data: member } = await admin
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", body.workspace_id)
      .eq("user_id", userData.user.id)
      .maybeSingle();
    if (!member) return json({ error: "Usuário não é membro deste workspace." }, { status: 403 });

    const { data: integration } = await admin
      .from("integrations")
      .select("id,url")
      .eq("id", body.integration_id)
      .eq("workspace_id", body.workspace_id)
      .maybeSingle();
    if (!integration?.url) return json({ error: "Webhook não encontrado." }, { status: 404 });

    const payload = await buildLeadPayload(admin, body.workspace_id, body.lead_id);
    if (!payload) return json({ error: "Lead não encontrado." }, { status: 404 });

    const result = await postWebhook(integration.url, payload);
    return json({ ok: result.ok, status: result.status, response: result.response });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
