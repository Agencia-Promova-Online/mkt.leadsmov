// backfill-leads — reaplica o mapeamento atual às conversões já gravadas,
// atualiza name/email/phone dos leads e funde oportunidades duplicadas
// (mesmo telefone ou mesmo e-mail).
//
// Chamada autenticada pelo painel (mesmo padrão de delete-lead): valida o JWT,
// confirma o vínculo com o workspace e opera com service role (sem policy de
// UPDATE/DELETE para o cliente).
//
// As regras de mapeamento vivem em TypeScript (normalizeLead), então a
// identidade de cada lead é recalculada aqui e os grupos de duplicatas são
// montados por união-busca. A gravação da fusão roda no banco, em
// public.apply_lead_merges(...), para ficar rápida e consistente.
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";
import { normalizeLead, type MetaFieldData } from "../_shared/lead-fields.ts";

type ConversionRow = {
  lead_id: string | null;
  form_id: string | null;
  raw_payload: Record<string, unknown> | null;
};

type Identity = { name: string | null; email: string | null; phone: string | null };

type LeadRow = Identity & { id: string; created_at: string };

type MergeGroup = {
  survivor: string;
  duplicates: string[];
  name: string | null;
  email: string | null;
  phone: string | null;
};

const PAGE = 1000;

/** União-busca sobre os ids dos leads, para achar componentes conexos. */
function createUnionFind() {
  const parent = new Map<string, string>();
  const find = (value: string): string => {
    let root = value;
    while (parent.get(root) !== root) root = parent.get(root)!;
    while (parent.get(value) !== root) {
      const next = parent.get(value)!;
      parent.set(value, root);
      value = next;
    }
    return root;
  };
  return {
    add(value: string) {
      if (!parent.has(value)) parent.set(value, value);
    },
    union(a: string, b: string) {
      const rootA = find(a);
      const rootB = find(b);
      if (rootA !== rootB) parent.set(rootA, rootB);
    },
    find,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: userData, error: userError } = await userClient(authHeader).auth.getUser();
    if (userError || !userData.user) return json({ error: "Não autenticado." }, { status: 401 });
    const userId = userData.user.id;

    const body = (await req.json().catch(() => ({}))) as { workspace_id?: string };
    if (!body.workspace_id) return json({ error: "workspace_id é obrigatório." }, { status: 400 });

    const admin = adminClient();
    const { data: member } = await admin
      .from("workspace_members").select("user_id")
      .eq("workspace_id", body.workspace_id).eq("user_id", userId).maybeSingle();
    if (!member) return json({ error: "Usuário não é membro deste workspace." }, { status: 403 });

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

    // Agrega as conversões por lead, da mais antiga para a mais recente: o
    // primeiro valor não nulo de cada papel vence (mesma regra do register_conversion).
    const identities = new Map<string, Identity>();
    let scanned = 0;
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await admin
        .from("conversions")
        .select("lead_id, form_id, raw_payload")
        .eq("workspace_id", body.workspace_id)
        .order("created_at", { ascending: true })
        .range(offset, offset + PAGE - 1);
      if (error) throw error;
      const rows = (data ?? []) as ConversionRow[];
      scanned += rows.length;
      for (const row of rows) {
        if (!row.lead_id) continue;
        const fieldData = (row.raw_payload as { field_data?: MetaFieldData } | null)?.field_data;
        const normalized = normalizeLead(
          fieldData,
          row.form_id ? mappingsByForm.get(row.form_id) ?? {} : {},
          fieldTypes,
        );
        const current = identities.get(row.lead_id) ?? { name: null, email: null, phone: null };
        current.name = current.name ?? normalized.name;
        current.email = current.email ?? normalized.email;
        current.phone = current.phone ?? normalized.phone;
        identities.set(row.lead_id, current);
      }
      if (rows.length < PAGE) break;
    }

    // Lê os leads atuais para calcular o que muda e agrupar as duplicatas.
    const leadsById = new Map<string, LeadRow>();
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await admin
        .from("leads")
        .select("id, name, email, phone, created_at")
        .eq("workspace_id", body.workspace_id)
        .order("created_at", { ascending: true })
        .range(offset, offset + PAGE - 1);
      if (error) throw error;
      const rows = (data ?? []) as LeadRow[];
      for (const row of rows) leadsById.set(row.id, row);
      if (rows.length < PAGE) break;
    }

    // Identidade final de um lead depois do backfill (o valor novo vence).
    const finalIdentity = (lead: LeadRow): Identity => {
      const normalized = identities.get(lead.id);
      return {
        name: normalized?.name ?? lead.name,
        email: normalized?.email ?? lead.email,
        phone: normalized?.phone ?? lead.phone,
      };
    };

    // Componentes conexos: leads que compartilham e-mail OU telefone se fundem.
    const unionFind = createUnionFind();
    const byEmail = new Map<string, string>();
    const byPhone = new Map<string, string>();
    for (const lead of leadsById.values()) {
      unionFind.add(lead.id);
      const identity = finalIdentity(lead);
      if (identity.email) {
        const previous = byEmail.get(identity.email);
        if (previous) unionFind.union(previous, lead.id);
        else byEmail.set(identity.email, lead.id);
      }
      if (identity.phone) {
        const previous = byPhone.get(identity.phone);
        if (previous) unionFind.union(previous, lead.id);
        else byPhone.set(identity.phone, lead.id);
      }
    }

    const groupsByRoot = new Map<string, LeadRow[]>();
    for (const lead of leadsById.values()) {
      const root = unionFind.find(lead.id);
      const group = groupsByRoot.get(root) ?? [];
      group.push(lead);
      groupsByRoot.set(root, group);
    }

    const merges: MergeGroup[] = [];
    const removedIds = new Set<string>();
    for (const group of groupsByRoot.values()) {
      if (group.length < 2) continue;
      // Sobrevivente: o lead mais antigo (mesma regra do register_conversion).
      const ordered = [...group].sort((a, b) =>
        a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
      const survivor = ordered[0];
      const duplicates = ordered.slice(1);
      const pick = (field: keyof Identity): string | null => {
        const own = finalIdentity(survivor)[field];
        if (own) return own;
        for (const duplicate of duplicates) {
          const value = finalIdentity(duplicate)[field];
          if (value) return value;
        }
        return null;
      };
      merges.push({
        survivor: survivor.id,
        duplicates: duplicates.map((item) => item.id),
        name: pick("name"),
        email: pick("email"),
        phone: pick("phone"),
      });
      for (const duplicate of duplicates) removedIds.add(duplicate.id);
    }

    // A fusão roda no banco: reaponta conversões, remove duplicadas e consolida
    // contadores — tudo por grupo, dentro da mesma transação.
    let merged = 0;
    let removed = 0;
    if (merges.length) {
      const { data, error } = await admin.rpc("apply_lead_merges", {
        p_workspace_id: body.workspace_id,
        p_groups: merges,
      });
      if (error) throw error;
      const result = (data ?? {}) as { groups?: number; leads_removed?: number };
      merged = result.groups ?? 0;
      removed = result.leads_removed ?? 0;
    }

    // Monta apenas os patches que realmente mudam algo, ignorando os leads que
    // saíram na fusão (o sobrevivente já foi consolidado pela RPC).
    const queue: Array<{ id: string; patch: Record<string, string> }> = [];
    for (const [leadId, identity] of identities) {
      if (removedIds.has(leadId)) continue;
      const current = leadsById.get(leadId);
      if (!current) continue;
      const patch: Record<string, string> = {};
      if (identity.name && identity.name !== current.name) patch.name = identity.name;
      if (identity.email && identity.email !== current.email) patch.email = identity.email;
      if (identity.phone && identity.phone !== current.phone) patch.phone = identity.phone;
      if (Object.keys(patch).length) queue.push({ id: leadId, patch });
    }

    // Grava com concorrência limitada: uma gravação por lead em série estoura o
    // limite de wall clock da Edge Function (~150s). Um pool mantém o trabalho
    // dentro do orçamento sem abrir conexões demais.
    const CONCURRENCY = 20;
    let updated = 0;
    let skipped = 0;
    let cursor = 0;
    const worker = async () => {
      while (cursor < queue.length) {
        const item = queue[cursor++];
        // Colisão no índice único de e-mail é ignorada (o lead mantém o valor atual).
        const { error } = await admin.from("leads").update(item.patch)
          .eq("workspace_id", body.workspace_id).eq("id", item.id);
        if (error) skipped += 1;
        else updated += 1;
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));

    return json({ ok: true, scanned, leads: identities.size, updated, skipped, merged, removed });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
