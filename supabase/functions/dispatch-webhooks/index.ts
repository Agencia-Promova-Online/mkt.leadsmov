// dispatch-webhooks — worker de entrega das integrações de saída.
// Roda pelo pg_cron: pega as entregas pendentes criadas por register_conversion,
// monta o payload (campos mapeados + histórico do lead) e envia por POST para a
// URL configurada. Sem sucesso, mantém pendente para nova tentativa.
import { json, preflight } from "../_shared/cors.ts";
import { adminClient } from "../_shared/supabase.ts";
import { isAuthorizedCron } from "../_shared/cron.ts";
import { buildLeadPayload, postWebhook } from "../_shared/webhook.ts";

const MAX_ATTEMPTS = 5;

type DeliveryRow = {
  id: string;
  workspace_id: string;
  conversion_id: string | null;
  integration_id: string | null;
  url: string | null;
  delivery_attempts: number;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });
  if (!isAuthorizedCron(req)) return json({ error: "Não autorizado." }, { status: 401 });

  try {
    const admin = adminClient();
    const limit = Number(new URL(req.url).searchParams.get("limit") ?? "25");

    const { data: deliveries } = await admin
      .from("webhook_deliveries")
      .select("id,workspace_id,conversion_id,integration_id,url,delivery_attempts")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(limit);

    let delivered = 0;
    let failed = 0;
    let retried = 0;

    for (const delivery of (deliveries ?? []) as DeliveryRow[]) {
      const attempts = (delivery.delivery_attempts ?? 0) + 1;

      // Confirma que a integração segue ativa e usa a URL mais recente.
      let url = delivery.url;
      if (delivery.integration_id) {
        const { data: integration } = await admin
          .from("integrations")
          .select("url,active")
          .eq("id", delivery.integration_id)
          .maybeSingle();
        if (integration && !integration.active) {
          await admin.from("webhook_deliveries")
            .update({ status: "failed", delivery_attempts: attempts, last_error: "Integração desativada." })
            .eq("id", delivery.id);
          failed++;
          continue;
        }
        if (integration?.url) url = integration.url;
      }
      if (!url) {
        await admin.from("webhook_deliveries")
          .update({ status: "failed", delivery_attempts: attempts, last_error: "URL de destino ausente." })
          .eq("id", delivery.id);
        failed++;
        continue;
      }

      // Descobre o lead da conversão e monta o payload.
      let payload: Record<string, unknown> | null = null;
      if (delivery.conversion_id) {
        const { data: conversion } = await admin
          .from("conversions")
          .select("lead_id")
          .eq("id", delivery.conversion_id)
          .maybeSingle();
        if (conversion?.lead_id) {
          payload = await buildLeadPayload(admin, delivery.workspace_id, conversion.lead_id, delivery.conversion_id);
        }
      }
      if (!payload) {
        await admin.from("webhook_deliveries")
          .update({ status: "failed", delivery_attempts: attempts, last_error: "Conversão/lead não encontrado para montar o payload." })
          .eq("id", delivery.id);
        failed++;
        continue;
      }

      const result = await postWebhook(url, payload);
      if (result.ok) {
        await admin.from("webhook_deliveries")
          .update({ status: "delivered", delivery_attempts: attempts, delivered_at: new Date().toISOString(), last_error: null })
          .eq("id", delivery.id);
        delivered++;
      } else if (attempts >= MAX_ATTEMPTS) {
        await admin.from("webhook_deliveries")
          .update({ status: "failed", delivery_attempts: attempts, last_error: `HTTP ${result.status}: ${result.response}`.slice(0, 500) })
          .eq("id", delivery.id);
        failed++;
      } else {
        await admin.from("webhook_deliveries")
          .update({ delivery_attempts: attempts, last_error: `HTTP ${result.status}: ${result.response}`.slice(0, 500) })
          .eq("id", delivery.id);
        retried++;
      }
    }

    return json({ ok: true, delivered, failed, retried, total: deliveries?.length ?? 0 });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
