// Payload de saída dos webhooks e envio HTTP.
// O payload inclui os dados do lead, a conversão que disparou, os campos já
// mapeados e o histórico de todas as conversões do lead.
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
    .select("id,leadgen_id,form_id,page_id,ad_id,ad_name,campaign_id,campaign_name,platform,source,is_organic,is_test,mapped_data,converted_at,created_at")
    .eq("workspace_id", workspaceId)
    .eq("lead_id", leadId)
    .order("converted_at", { ascending: true });

  const history = (conversions ?? []) as ConversionRow[];
  const trigger =
    (triggerConversionId ? history.find((row) => row.id === triggerConversionId) : undefined) ??
    history[history.length - 1] ??
    null;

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
    mapped_data: trigger?.mapped_data ?? {},
    history: history.map((row) => ({
      id: row.id,
      leadgen_id: row.leadgen_id,
      form_id: row.form_id,
      page_id: row.page_id,
      ad_id: row.ad_id,
      ad_name: row.ad_name,
      campaign_id: row.campaign_id,
      campaign_name: row.campaign_name,
      platform: row.platform,
      source: row.source,
      is_organic: row.is_organic,
      is_test: row.is_test,
      mapped_data: row.mapped_data ?? {},
      converted_at: row.converted_at ?? row.created_at,
    })),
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
