// reconcile-leads — guia, seção 11.2 (rede de segurança).
// Polling dos formulários das páginas ativas: enfileira leads novos que o
// webhook eventualmente não entregou. Idempotente por leadgen_id.
import { requireEnv } from "../_shared/env.ts";
import { json, preflight } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabase.ts";
import { readSecret } from "../_shared/secrets.ts";
import { isAuthorizedCron } from "../_shared/cron.ts";
import { listGraphPagesSafe } from "../_shared/graph.ts";

type MetaFormLead = { id: string; created_time?: string; form_id?: string; ad_id?: string; adgroup_id?: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });
  if (!isAuthorizedCron(req)) return json({ error: "Não autorizado." }, { status: 401 });

  try {
    requireEnv("META_APP_ID", "META_APP_SECRET");
    const admin = adminClient();

    const url = new URL(req.url);
    const lookbackMinutes = Number(url.searchParams.get("minutes") ?? "60");
    const sinceUnix = Math.floor((Date.now() - lookbackMinutes * 60 * 1000) / 1000);
    const filtering = JSON.stringify([
      { field: "time_created", operator: "GREATER_THAN", value: sinceUnix },
    ]);

    const { data: pages } = await admin
      .from("pages")
      .select("workspace_id, page_id, page_token_secret_id")
      .eq("active", true)
      .eq("discovery_status", "present");

    let enqueued = 0;
    const warnings: string[] = [];

    for (const page of pages ?? []) {
      const pageToken = await readSecret(admin, page.page_token_secret_id);
      if (!pageToken) {
        warnings.push(`Página ${page.page_id} sem token no Vault.`);
        continue;
      }

      const { data: forms } = await admin
        .from("forms")
        .select("form_id")
        .eq("workspace_id", page.workspace_id)
        .eq("page_id", page.page_id);

      for (const form of forms ?? []) {
        const result = await listGraphPagesSafe<MetaFormLead>(
          `${form.form_id}/leads`,
          { fields: "id,created_time,form_id,ad_id,adgroup_id", filtering, limit: "100" },
          pageToken,
        );
        if (result.error) {
          warnings.push(`leads ${form.form_id}: ${result.error}`);
          continue;
        }
        if (result.data.length === 0) continue;

        const rows = result.data.map((lead) => ({
          workspace_id: page.workspace_id,
          leadgen_id: lead.id,
          page_id: page.page_id,
          form_id: lead.form_id ?? form.form_id,
          ad_id: lead.ad_id ?? null,
          adgroup_id: lead.adgroup_id ?? null,
          created_time: lead.created_time ? new Date(lead.created_time).toISOString() : null,
          source: "polling",
        }));
        const { error } = await admin
          .from("meta_lead_queue")
          .upsert(rows, { onConflict: "leadgen_id", ignoreDuplicates: true });
        if (error) warnings.push(`enfileirar ${form.form_id}: ${error.message}`);
        else enqueued += rows.length;
      }
    }

    return json({ ok: true, enqueued, warnings });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
