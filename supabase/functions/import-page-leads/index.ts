// import-page-leads — traz para o sistema os leads históricos de TODOS os
// formulários de uma página (Meta Lead Ads), gravando cada conversão no
// histórico. Idempotente: nada duplica — a RPC register_conversion deduplica
// por leadgen_id e reaproveita o lead existente pelo e-mail; os leads sem
// e-mail (só telefone) são consolidados depois por apply_lead_merges
// (disparado pelo backfill-leads no painel, logo após a importação).
//
// Chamada autenticada pelo painel (mesmo padrão de backfill-leads): valida o
// JWT, confirma o vínculo com o workspace e opera com service role.
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";
import { readSecret } from "../_shared/secrets.ts";
import { listGraphPagesSafe } from "../_shared/graph.ts";
import { normalizeLead, type MetaFieldData } from "../_shared/lead-fields.ts";

type MetaFormLead = {
  id: string;
  created_time?: string;
  field_data?: MetaFieldData;
  form_id?: string;
  ad_id?: string;
  is_organic?: boolean;
  platform?: string;
};

// field_data vem já na listagem: evita uma chamada por lead.
const LEAD_FIELDS = "id,created_time,field_data,form_id,ad_id,is_organic,platform";
const CONCURRENCY = 15;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: userData, error: userError } = await userClient(authHeader).auth.getUser();
    if (userError || !userData.user) return json({ error: "Não autenticado." }, { status: 401 });
    const userId = userData.user.id;

    const body = (await req.json().catch(() => ({}))) as { workspace_id?: string; page_id?: string };
    if (!body.workspace_id) return json({ error: "workspace_id é obrigatório." }, { status: 400 });
    if (!body.page_id) return json({ error: "page_id é obrigatório." }, { status: 400 });

    const admin = adminClient();
    const { data: member } = await admin
      .from("workspace_members").select("user_id")
      .eq("workspace_id", body.workspace_id).eq("user_id", userId).maybeSingle();
    if (!member) return json({ error: "Usuário não é membro deste workspace." }, { status: 403 });

    const { data: page } = await admin
      .from("pages").select("page_id, page_token_secret_id")
      .eq("workspace_id", body.workspace_id).eq("page_id", body.page_id).maybeSingle();
    if (!page) return json({ error: "Página não encontrada neste workspace." }, { status: 404 });
    const pageToken = await readSecret(admin, page.page_token_secret_id);
    if (!pageToken) return json({ error: "Página sem token de acesso no Vault." }, { status: 400 });

    const { data: forms } = await admin
      .from("forms").select("form_id").eq("workspace_id", body.workspace_id).eq("page_id", body.page_id);
    if (!forms?.length) return json({ ok: true, forms: 0, found: 0, processed: 0, skipped: 0, warnings: ["Nenhum formulário sincronizado para esta página."] });

    // Mapeamentos por formulário e tipos dos campos personalizados do workspace.
    const [{ data: mappingRows }, { data: fieldRows }] = await Promise.all([
      admin.from("field_mappings").select("form_id, meta_field_key, target_field").eq("workspace_id", body.workspace_id),
      admin.from("custom_fields").select("field_key, field_type").eq("workspace_id", body.workspace_id),
    ]);
    const mappingsByForm = new Map<string, Record<string, string>>();
    for (const row of mappingRows ?? []) {
      const map = mappingsByForm.get(row.form_id) ?? {};
      map[row.meta_field_key] = row.target_field;
      mappingsByForm.set(row.form_id, map);
    }
    const fieldTypes = Object.fromEntries((fieldRows ?? []).map((r) => [r.field_key, r.field_type]));

    // 1) Lista todos os leads de cada formulário (paginado).
    const warnings: string[] = [];
    const items: Array<{ formId: string; lead: MetaFormLead }> = [];
    for (const form of forms) {
      const result = await listGraphPagesSafe<MetaFormLead>(
        `${form.form_id}/leads`,
        { fields: LEAD_FIELDS, limit: "100" },
        pageToken,
      );
      if (result.error) {
        warnings.push(`leads ${form.form_id}: ${result.error}`);
        continue;
      }
      for (const lead of result.data) items.push({ formId: form.form_id, lead });
    }

    // 2) Grava cada conversão (idempotente por leadgen_id).
    let processed = 0;
    let skipped = 0;
    let cursor = 0;
    const worker = async () => {
      while (cursor < items.length) {
        const item = items[cursor++];
        const formId = item.lead.form_id ?? item.formId;
        const normalized = normalizeLead(item.lead.field_data, mappingsByForm.get(formId) ?? {}, fieldTypes);
        const { error } = await admin.rpc("register_conversion", {
          p_workspace_id: body.workspace_id,
          p_leadgen_id: item.lead.id,
          p_conversion: {
            page_id: body.page_id,
            form_id: formId,
            ad_id: item.lead.ad_id ?? null,
            is_organic: item.lead.is_organic ?? false,
            is_test: !item.lead.is_organic && !item.lead.ad_id,
            platform: item.lead.platform ?? null,
            raw_payload: item.lead,
            mapped_data: normalized.mapped,
            email: normalized.email,
            phone: normalized.phone,
            name: normalized.name,
            source: "backfill",
            converted_at: item.lead.created_time ?? new Date().toISOString(),
          },
        });
        if (error) skipped += 1;
        else processed += 1;
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));

    return json({ ok: true, forms: forms.length, found: items.length, processed, skipped, warnings });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
