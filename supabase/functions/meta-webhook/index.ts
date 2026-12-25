// meta-webhook — guia, seção 9.
// GET: verificação do hub (hub.challenge). POST: valida a assinatura HMAC e
// enfileira os leadgen_id em meta_lead_queue (idempotente), respondendo 200.
import { META_APP_SECRET, META_VERIFY_TOKEN } from "../_shared/env.ts";
import { json, preflight, text } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabase.ts";
import { hmacSha256Hex } from "../_shared/graph.ts";

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

type LeadgenValue = {
  leadgen_id?: string;
  page_id?: string;
  form_id?: string;
  ad_id?: string;
  adgroup_id?: string;
  created_time?: number | string;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();

  const url = new URL(req.url);

  // ---- GET: verificação do webhook ----
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge") ?? "";
    if (mode === "subscribe" && token && META_VERIFY_TOKEN && token === META_VERIFY_TOKEN) {
      return text(challenge, { status: 200 });
    }
    return text("Forbidden", { status: 403 });
  }

  if (req.method !== "POST") return json({ error: "Método não suportado" }, { status: 405 });

  // ---- POST: valida assinatura sobre o corpo BRUTO ----
  const rawBody = await req.text();
  const signatureHeader = req.headers.get("X-Hub-Signature-256") ?? "";
  if (!META_APP_SECRET || !signatureHeader) return json({ error: "Assinatura ausente" }, { status: 401 });

  const expected = `sha256=${await hmacSha256Hex(META_APP_SECRET, rawBody)}`;
  if (!timingSafeEqual(expected, signatureHeader)) {
    return json({ error: "Assinatura inválida" }, { status: 401 });
  }

  let payload: { object?: string; entry?: Array<{ id?: string; changes?: Array<{ field?: string; value?: LeadgenValue }> }> };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "JSON inválido" }, { status: 400 });
  }

  try {
    if (payload.object === "page") {
      const admin = adminClient();
      const rows: Record<string, unknown>[] = [];

      for (const entry of payload.entry ?? []) {
        for (const change of entry.changes ?? []) {
          if (change.field !== "leadgen") continue;
          const value = change.value ?? {};
          if (!value.leadgen_id || !value.page_id) continue;

          // O workspace vem da página ativa no banco, nunca do payload.
          const { data: page } = await admin
            .from("pages")
            .select("workspace_id")
            .eq("page_id", value.page_id)
            .eq("discovery_status", "present")
            .maybeSingle();
          if (!page) continue;

          rows.push({
            workspace_id: page.workspace_id,
            leadgen_id: value.leadgen_id,
            page_id: value.page_id,
            form_id: value.form_id ?? null,
            ad_id: value.ad_id ?? null,
            adgroup_id: value.adgroup_id ?? null,
            created_time: value.created_time ? new Date(Number(value.created_time) * 1000).toISOString() : null,
            source: "webhook",
          });
        }
      }

      if (rows.length > 0) {
        const { error } = await admin
          .from("meta_lead_queue")
          .upsert(rows, { onConflict: "leadgen_id", ignoreDuplicates: true });
        if (error) console.error("[meta-webhook] falha ao enfileirar:", error.message);
      }
    }

    // Responde 200 imediatamente (a Meta reenvia se não receber 200).
    return json({ received: true }, { status: 200 });
  } catch (err) {
    console.error("[meta-webhook]", err);
    // Ainda responde 200 para evitar reentregas em loop por erro nosso.
    return json({ received: true }, { status: 200 });
  }
});
