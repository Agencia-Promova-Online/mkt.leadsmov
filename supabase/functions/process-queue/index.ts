// process-queue — guia, seção 11.1.
// Busca cada lead enfileirado, aplica o mapeamento, normaliza e chama
// register_conversion. Enriquecimento de anúncio é opcional e nunca bloqueia.
import { requireEnv } from "../_shared/env.ts";
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, type SupabaseClient } from "../_shared/supabase.ts";
import { readSecret } from "../_shared/secrets.ts";
import { isAuthorizedCron } from "../_shared/cron.ts";
import { graphGet } from "../_shared/graph.ts";

const LEAD_FIELDS =
  "id,created_time,field_data,form_id,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,is_organic,platform";

type MetaLead = {
  id: string;
  created_time?: string;
  field_data?: Array<{ name: string; values?: unknown[] }>;
  form_id?: string;
  ad_id?: string;
  ad_name?: string;
  adset_id?: string;
  adset_name?: string;
  campaign_id?: string;
  campaign_name?: string;
  is_organic?: boolean;
  platform?: string;
};

const userTokenCache = new Map<string, string | null>();

async function getUserToken(admin: SupabaseClient, workspaceId: string): Promise<string | null> {
  if (userTokenCache.has(workspaceId)) return userTokenCache.get(workspaceId)!;
  const { data: connection } = await admin
    .from("meta_connections")
    .select("user_token_secret_id")
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const token = await readSecret(admin, connection?.user_token_secret_id);
  userTokenCache.set(workspaceId, token);
  return token;
}

function normalizeLead(fieldData: MetaLead["field_data"], mappings: Record<string, string>) {
  const raw: Record<string, string> = {};
  for (const field of fieldData ?? []) {
    const value = Array.isArray(field.values)
      ? field.values.length === 1 ? String(field.values[0]) : field.values.join(", ")
      : String(field.values ?? "");
    raw[field.name] = value;
  }

  const mapped: Record<string, string> = {};
  let email: string | null = null;
  let phone: string | null = null;
  let name: string | null = null;

  for (const [key, value] of Object.entries(raw)) {
    const target = mappings[key];
    if (target) {
      mapped[target] = value;
      if (target === "email") email = value;
      else if (target === "phone") phone = value;
      else if (target === "name") name = value;
      continue;
    }
    const lower = key.toLowerCase();
    if (!email && lower.includes("email")) email = value;
    else if (!phone && lower.includes("phone")) phone = value;
    else if (!name && lower.includes("name")) name = value;
    mapped[key] = value;
  }

  return {
    email: email ? email.trim().toLowerCase() : null,
    phone: phone ? phone.replace(/\D/g, "") : null,
    name: name ? name.trim() : null,
    mapped,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });
  if (!isAuthorizedCron(req)) return json({ error: "Não autorizado." }, { status: 401 });

  try {
    requireEnv("META_APP_ID", "META_APP_SECRET");
    const admin = adminClient();
    const limit = Number(new URL(req.url).searchParams.get("limit") ?? "25");

    const { data: items } = await admin
      .from("meta_lead_queue")
      .select("*")
      .eq("status", "pending")
      .order("received_at", { ascending: true })
      .limit(limit);

    let processed = 0;
    let failed = 0;

    for (const item of items ?? []) {
      await admin.from("meta_lead_queue").update({ status: "processing", attempts: (item.attempts ?? 0) + 1 }).eq("id", item.id);
      try {
        const { data: page } = await admin
          .from("pages")
          .select("page_id, page_token_secret_id")
          .eq("page_id", item.page_id)
          .maybeSingle();
        const pageToken = await readSecret(admin, page?.page_token_secret_id);
        if (!pageToken) throw new Error(`Página ${item.page_id} sem token no Vault.`);

        const lead = await graphGet<MetaLead>(item.leadgen_id, { fields: LEAD_FIELDS }, pageToken);

        // Mapeamento por formulário (padrão por página). E-mail sempre -> email.
        let mappings: Record<string, string> = {};
        if (item.form_id) {
          const { data: mappingRows } = await admin
            .from("field_mappings")
            .select("meta_field_key, target_field")
            .eq("workspace_id", item.workspace_id)
            .eq("form_id", item.form_id);
          mappings = Object.fromEntries((mappingRows ?? []).map((r) => [r.meta_field_key, r.target_field]));
        }

        const normalized = normalizeLead(lead.field_data, mappings);

        // Enriquecimento de anúncio (não bloqueia se falhar).
        let adName = lead.ad_name ?? null;
        let adsetId = lead.adset_id ?? null;
        let adsetName = lead.adset_name ?? null;
        let campaignId = lead.campaign_id ?? null;
        let campaignName = lead.campaign_name ?? null;
        if (lead.ad_id && (!adName || !campaignName)) {
          try {
            const userToken = await getUserToken(admin, item.workspace_id);
            if (userToken) {
              const ad = await graphGet<{
                id: string; name?: string;
                adset?: { id?: string; name?: string };
                campaign?: { id?: string; name?: string };
              }>(lead.ad_id, { fields: "id,name,adset{id,name},campaign{id,name},account_id" }, userToken);
              adName = adName ?? ad.name ?? null;
              adsetId = adsetId ?? ad.adset?.id ?? null;
              adsetName = adsetName ?? ad.adset?.name ?? null;
              campaignId = campaignId ?? ad.campaign?.id ?? null;
              campaignName = campaignName ?? ad.campaign?.name ?? null;
            }
          } catch (_err) {
            // Segue sem os nomes.
          }
        }

        const isTest = !lead.is_organic && !lead.ad_id;

        const { error } = await admin.rpc("register_conversion", {
          p_workspace_id: item.workspace_id,
          p_leadgen_id: item.leadgen_id,
          p_conversion: {
            page_id: item.page_id,
            form_id: item.form_id ?? lead.form_id ?? null,
            ad_id: lead.ad_id ?? null,
            ad_name: adName,
            adset_id: adsetId,
            adset_name: adsetName,
            campaign_id: campaignId,
            campaign_name: campaignName,
            is_organic: lead.is_organic ?? false,
            is_test: isTest,
            platform: lead.platform ?? null,
            raw_payload: lead,
            mapped_data: normalized.mapped,
            email: normalized.email,
            phone: normalized.phone,
            name: normalized.name,
            source: item.source ?? "webhook",
            converted_at: lead.created_time ?? new Date().toISOString(),
          },
        });
        if (error) throw error;

        await admin.from("meta_lead_queue").update({ status: "done", processed_at: new Date().toISOString(), last_error: null }).eq("id", item.id);
        processed++;
      } catch (err) {
        failed++;
        const attempts = (item.attempts ?? 0) + 1;
        await admin.from("meta_lead_queue").update({
          status: attempts >= 5 ? "failed" : "pending",
          last_error: err instanceof Error ? err.message : String(err),
        }).eq("id", item.id);
      }
    }

    return json({ ok: true, processed, failed, total: items?.length ?? 0 });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
