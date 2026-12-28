// delete-lead — remove um lead e todo o seu histórico de conversões.
// O delete é feito com service role (o painel não possui policy de DELETE) após
// validar que o usuário autenticado é membro do workspace.
//
// Observação: as linhas de meta_lead_queue são mantidas de propósito. Como o
// reconcile-leads usa upsert com ignoreDuplicates por leadgen_id, manter o
// registro na fila impede que a reconciliação reintroduza o lead apagado.
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: userData, error: userError } = await userClient(authHeader).auth.getUser();
    if (userError || !userData.user) return json({ error: "Não autenticado." }, { status: 401 });
    const userId = userData.user.id;

    const body = (await req.json().catch(() => ({}))) as { workspace_id?: string; lead_id?: string };
    if (!body.workspace_id || !body.lead_id) {
      return json({ error: "workspace_id e lead_id são obrigatórios." }, { status: 400 });
    }

    const admin = adminClient();
    const { data: member } = await admin
      .from("workspace_members").select("user_id")
      .eq("workspace_id", body.workspace_id).eq("user_id", userId).maybeSingle();
    if (!member) return json({ error: "Usuário não é membro deste workspace." }, { status: 403 });

    const { data: lead } = await admin
      .from("leads").select("id")
      .eq("workspace_id", body.workspace_id).eq("id", body.lead_id).maybeSingle();
    if (!lead) return json({ error: "Lead não encontrado neste workspace." }, { status: 404 });

    // Apaga primeiro as conversões do lead (webhook_deliveries cascateia).
    const { error: convError } = await admin
      .from("conversions").delete()
      .eq("workspace_id", body.workspace_id).eq("lead_id", body.lead_id);
    if (convError) throw convError;

    const { error: leadError } = await admin
      .from("leads").delete()
      .eq("workspace_id", body.workspace_id).eq("id", body.lead_id);
    if (leadError) throw leadError;

    return json({ ok: true });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
