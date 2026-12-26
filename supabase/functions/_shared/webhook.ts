// Payload de saída dos webhooks e envio HTTP.
// O payload inclui os dados do lead, a conversão que disparou o envio, a
// primeira e a última conversão (cada uma com nome da página, nome do
// formulário, data/hora e as respostas do formulário) e os campos já mapeados.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

// Tempo máximo de espera pela resposta do destino.
const DELIVERY_TIMEOUT_MS = 10000;

type LeadRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  conversions_count: number;
  created_at: string;
  updated_at: string;
};

type ConversionRow = {
  id: string;
  leadgen_id: string;
  form_id: string | null;
  page_id: string | null;
  ad_id: string | null;
  ad_name: string | null;
  adset_id: string | null;
  adset_name: string | null;
  campaign_id: string | null;
  campaign_name: string | null;
  platform: string | null;
  source: string;
  is_organic: boolean;
  is_test: boolean;
  mapped_data: Record<string, unknown> | null;
  converted_at: string | null;
  created_at: string;
};

// Conversão enriquecida com nomes (página/formulário) e data/hora.
type ConversionPayload = {
  id: string;
  leadgen_id: string;
  page_id: string | null;
  page_name: string | null;
  form_id: string | null;
  form_name: string | null;
  ad_id: string | null;
  ad_name: string | null;
  adset_id: string | null;
  adset_name: string | null;
  campaign_id: string | null;
  campaign_name: string | null;
  platform: string | null;
  source: string;
  is_organic: boolean;
  is_test: boolean;
  converted_at: string;
  mapped_data: Record<string, unknown>;
};

/**
 * Monta o corpo enviado ao webhook de destino.
 * `triggerConversionId` identifica a conversão que originou o disparo; quando
 * ausente (reenvio manual) usa a conversão mais recente do lead.
 */
export async function buildLeadPayload(
  admin: SupabaseClient,
  workspaceId: string,
  leadId: string,
  triggerConversionId?: string | null,
): Promise<Record<string, unknown> | null> {
  const { data: lead } = await admin
    .from("leads")
    .select("id,name,email,phone,conversions_count,created_at,updated_at")
    .eq("workspace_id", workspaceId)
    .eq("id", leadId)
    .maybeSingle<LeadRow>();
  if (!lead) return null;

  const { data: conversions } = await admin
    .from("conversions")
    .select("id,leadgen_id,form_id,page_id,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,source,is_organic,is_test,mapped_data,converted_at,created_at")
    .eq("workspace_id", workspaceId)
    .eq("lead_id", leadId)
    .order("converted_at", { ascending: true });

  const rows = (conversions ?? []) as ConversionRow[];

  // Resolve os nomes de página e formulário para cada conversão.
  const pageIds = [...new Set(rows.map((r) => r.page_id).filter((v): v is string => Boolean(v)))];
  const formIds = [...new Set(rows.map((r) => r.form_id).filter((v): v is string => Boolean(v)))];
  const pageNames = new Map<string, string>();
  const formNames = new Map<string, string>();
  if (pageIds.length > 0) {
    const { data } = await admin.from("pages").select("page_id,name").eq("workspace_id", workspaceId).in("page_id", pageIds);
    for (const page of data ?? []) if (page.name) pageNames.set(page.page_id, page.name);
  }
  if (formIds.length > 0) {
    const { data } = await admin.from("forms").select("form_id,name").eq("workspace_id", workspaceId).in("form_id", formIds);
    for (const form of data ?? []) if (form.name) formNames.set(form.form_id, form.name);
  }

  const enrich = (row: ConversionRow): ConversionPayload => ({
    id: row.id,
    leadgen_id: row.leadgen_id,
    page_id: row.page_id,
    page_name: row.page_id ? pageNames.get(row.page_id) ?? null : null,
    form_id: row.form_id,
    form_name: row.form_id ? formNames.get(row.form_id) ?? null : null,
    ad_id: row.ad_id,
    ad_name: row.ad_name,
    adset_id: row.adset_id,
    adset_name: row.adset_name,
    campaign_id: row.campaign_id,
    campaign_name: row.campaign_name,
    platform: row.platform,
    source: row.source,
    is_organic: row.is_organic,
    is_test: row.is_test,
    converted_at: row.converted_at ?? row.created_at,
    mapped_data: row.mapped_data ?? {},
  });

  // Ordenadas por data/hora (asc): a primeira é history[0] e a última é o fim.
  const history = rows.map(enrich);
  const firstConversion = history[0] ?? null;
  const lastConversion = history[history.length - 1] ?? null;
  const trigger =
    (triggerConversionId ? history.find((row) => row.id === triggerConversionId) : undefined) ??
    lastConversion;

  return {
    event: "lead.conversion",
    workspace_id: workspaceId,
    sent_at: new Date().toISOString(),
    lead: {
      id: lead.id,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      conversions_count: lead.conversions_count,
      created_at: lead.created_at,
      updated_at: lead.updated_at,
    },
    conversion: trigger,
    first_conversion: firstConversion,
    last_conversion: lastConversion,
    mapped_data: trigger?.mapped_data ?? {},
  };
}

export type DeliveryResult = { ok: boolean; status: number; response: string };

/** Envia o payload por POST para a URL configurada (com timeout). */
export async function postWebhook(url: string, payload: Record<string, unknown>): Promise<DeliveryResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const response = (await res.text().catch(() => "")).slice(0, 500);
    return { ok: res.ok, status: res.status, response };
  } catch (err) {
    return { ok: false, status: 0, response: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timeout);
  }
}
