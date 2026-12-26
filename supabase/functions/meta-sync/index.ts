// meta-sync — guia, seções 5, 6 e 10.
// Junta TODAS as fontes (nunca só me/accounts), grava todos os ativos no banco,
// busca o token de cada página sem token, sincroniza os formulários e registra a
// rodada em meta_sync_runs.
import { META_GRAPH_VERSION, requireEnv } from "../_shared/env.ts";
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";
import { readSecret, storeSecret } from "../_shared/secrets.ts";
import { debugToken, graphGet, listGraphPagesSafe } from "../_shared/graph.ts";

type MetaPage = { id: string; name?: string; access_token?: string; tasks?: string[] };
type MetaAdAccount = { id: string; account_id?: string; name?: string; account_status?: number; currency?: string };
type MetaBusiness = { id: string; name?: string; verification_status?: string };
type MetaFormQuestion = { key?: string; label?: string; type?: string; options?: string[] };
type MetaForm = { id: string; name?: string; status?: string; locale?: string; created_time?: string; questions?: MetaFormQuestion[] };

const PAGE_FIELDS = "id,name,access_token,tasks";
const ADACCOUNT_FIELDS = "id,account_id,name,account_status,currency";
const FORM_FIELDS = "id,name,status,locale,created_time,questions{key,label,type}";

type DiscoveredPage = { page_id: string; name: string | null; access_token: string | null; tasks: string[]; source: string; business_id: string | null };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });

  try {
    requireEnv("META_APP_ID", "META_APP_SECRET");

    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: userData, error: userError } = await userClient(authHeader).auth.getUser();
    if (userError || !userData.user) return json({ error: "Não autenticado." }, { status: 401 });
    const userId = userData.user.id;

    const body = (await req.json().catch(() => ({}))) as { workspace_id?: string };
    const workspaceId = body.workspace_id;
    if (!workspaceId) return json({ error: "workspace_id é obrigatório." }, { status: 400 });

    const admin = adminClient();

    const { data: member } = await admin
      .from("workspace_members").select("user_id")
      .eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle();
    if (!member) return json({ error: "Usuário não é membro deste workspace." }, { status: 403 });

    const { data: connection } = await admin
      .from("meta_connections")
      .select("id, user_token_secret_id, token_type")
      .eq("workspace_id", workspaceId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!connection) return json({ error: "Nenhuma conexão Meta encontrada. Conecte o Facebook primeiro." }, { status: 400 });

    const userToken = await readSecret(admin, connection.user_token_secret_id);
    if (!userToken) return json({ error: "Token da conexão ausente no Vault. Reconecte." }, { status: 400 });

    const warnings: string[] = [];
    const counts: Record<string, number> = {};

    // ---- Etapa 5: verifica o que foi concedido (antes de descobrir) ----
    let granularTargets = new Set<string>();
    try {
      const debug = await debugToken(userToken);
      const granularScopes = debug?.granular_scopes ?? [];
      granularTargets = new Set(granularScopes.flatMap((g) => g.target_ids ?? []));
      await admin.from("meta_connections").update({
        scopes: debug?.scopes ?? [],
        granted_scopes: debug?.scopes ?? [],
        granular_scopes: granularScopes,
        is_valid: debug?.is_valid ?? true,
        expires_at: debug?.expires_at ? new Date(debug.expires_at * 1000).toISOString() : null,
        data_access_expires_at: debug?.data_access_expires_at ? new Date(debug.data_access_expires_at * 1000).toISOString() : null,
        updated_at: new Date().toISOString(),
      }).eq("id", connection.id);
    } catch (err) {
      warnings.push(`debug_token falhou: ${err instanceof Error ? err.message : String(err)}`);
    }

    // ---- Etapa 6: descoberta multi-fonte ----
    const pages = new Map<string, DiscoveredPage>();
    const accounts = new Map<string, MetaAdAccount & { source: string; business_id: string | null }>();
    const businesses: MetaBusiness[] = [];

    const addPage = (page: MetaPage, source: string, businessId: string | null = null) => {
      if (!page?.id) return;
      const current = pages.get(page.id);
      const incoming: DiscoveredPage = {
        page_id: page.id,
        name: page.name ?? current?.name ?? null,
        access_token: page.access_token ?? null,
        tasks: page.tasks ?? current?.tasks ?? [],
        source,
        business_id: businessId ?? current?.business_id ?? null,
      };
      // Prefere o registro que tenha token.
      if (!current || (!current.access_token && incoming.access_token)) pages.set(page.id, { ...incoming, name: incoming.name ?? current?.name ?? null });
    };

    const addAccount = (account: MetaAdAccount, source: string, businessId: string | null = null) => {
      if (!account?.id) return;
      if (!accounts.has(account.id)) accounts.set(account.id, { ...account, source, business_id: businessId });
    };

    // Páginas diretas + atribuídas.
    const meAccounts = await listGraphPagesSafe<MetaPage>("me/accounts", { fields: PAGE_FIELDS }, userToken);
    if (meAccounts.error) warnings.push(`me/accounts: ${meAccounts.error}`);
    meAccounts.data.forEach((p) => addPage(p, "me_accounts"));

    const assigned = await listGraphPagesSafe<MetaPage>("me/assigned_pages", { fields: "id,name,tasks" }, userToken);
    if (assigned.error) warnings.push(`me/assigned_pages: ${assigned.error}`);
    assigned.data.forEach((p) => addPage(p, "assigned"));

    // Portfólios.
    const bms = await listGraphPagesSafe<MetaBusiness>("me/businesses", { fields: "id,name,verification_status" }, userToken);
    if (bms.error) warnings.push(`me/businesses: ${bms.error}`);
    businesses.push(...bms.data);

    // Ativos de cada portfólio.
    for (const bm of businesses) {
      const [ownedPages, clientPages, ownedAccounts, clientAccounts] = await Promise.all([
        listGraphPagesSafe<MetaPage>(`${bm.id}/owned_pages`, { fields: "id,name" }, userToken),
        listGraphPagesSafe<MetaPage>(`${bm.id}/client_pages`, { fields: "id,name" }, userToken),
        listGraphPagesSafe<MetaAdAccount>(`${bm.id}/owned_ad_accounts`, { fields: ADACCOUNT_FIELDS }, userToken),
        listGraphPagesSafe<MetaAdAccount>(`${bm.id}/client_ad_accounts`, { fields: ADACCOUNT_FIELDS }, userToken),
      ]);
      ownedPages.data.forEach((p) => addPage(p, "owned", bm.id));
      clientPages.data.forEach((p) => addPage(p, "client", bm.id));
      ownedAccounts.data.forEach((a) => addAccount(a, "owned", bm.id));
      clientAccounts.data.forEach((a) => addAccount(a, "client", bm.id));
      const bmResults: Array<[string, { error?: string }]> = [
        ["owned_pages", ownedPages],
        ["client_pages", clientPages],
        ["owned_ad_accounts", ownedAccounts],
        ["client_ad_accounts", clientAccounts],
      ];
      for (const [label, result] of bmResults) {
        if (result.error) warnings.push(`Portfólio ${bm.name ?? bm.id} (${bm.id}) → ${label}: ${result.error}`);
      }
    }

    // Contas de anúncio do usuário.
    const meAccountsAds = await listGraphPagesSafe<MetaAdAccount>("me/adaccounts", { fields: ADACCOUNT_FIELDS }, userToken);
    if (meAccountsAds.error) warnings.push(`me/adaccounts: ${meAccountsAds.error}`);
    meAccountsAds.data.forEach((a) => addAccount(a, "me_accounts"));

    counts.bm_found = businesses.length;
    counts.pages_found = pages.size;
    counts.ad_accounts_found = accounts.size;

    // ---- Passo 4: token de cada página sem token (lotes de 5) ----
    const pagesNeedingToken = [...pages.values()].filter((p) => !p.access_token);
    for (let i = 0; i < pagesNeedingToken.length; i += 5) {
      const batch = pagesNeedingToken.slice(i, i + 5);
      await Promise.all(batch.map(async (p) => {
        try {
          const page = await graphGet<MetaPage>(p.page_id, { fields: PAGE_FIELDS }, userToken);
          const current = pages.get(p.page_id)!;
          pages.set(p.page_id, { ...current, access_token: page.access_token ?? null, tasks: page.tasks ?? current.tasks });
        } catch (err) {
          warnings.push(`Página ${p.page_id}: token indisponível (${err instanceof Error ? err.message : String(err)})`);
        }
      }));
    }

    // ---- Passo 5: comparação com granular_scopes.target_ids ----
    const knownIds = new Set<string>([...pages.keys(), ...accounts.keys(), ...businesses.map((b) => b.id)]);
    for (const target of granularTargets) {
      if (!knownIds.has(target)) warnings.push(`ID concedido não encontrado na descoberta: ${target}`);
    }

    const nowIso = new Date().toISOString();

    // ---- Gravação: business_managers ----
    if (businesses.length > 0) {
      await admin.from("business_managers").upsert(
        businesses.map((bm) => ({
          workspace_id: workspaceId,
          connection_id: connection.id,
          bm_id: bm.id,
          name: bm.name ?? null,
          verification_status: bm.verification_status ?? null,
          source: "me_businesses",
          discovery_status: "present",
          last_seen_at: nowIso,
          updated_at: nowIso,
        })),
        { onConflict: "workspace_id,bm_id" },
      );
    }

    // ---- Gravação: ad_accounts ----
    if (accounts.size > 0) {
      await admin.from("ad_accounts").upsert(
        [...accounts.values()].map((a) => ({
          workspace_id: workspaceId,
          connection_id: connection.id,
          business_id: a.business_id,
          ad_account_id: a.id,
          name: a.name ?? null,
          account_status: a.account_status ?? null,
          currency: a.currency ?? null,
          source: a.source,
          discovery_status: "present",
          last_seen_at: nowIso,
          updated_at: nowIso,
        })),
        { onConflict: "workspace_id,ad_account_id" },
      );
    }

    // ---- Gravação: pages (grava TODAS, com token_status) ----
    const pageRows = [];
    for (const p of pages.values()) {
      let tokenStatus: "ok" | "missing" | "invalid" = "missing";
      let tokenError: string | null = null;
      let secretId: string | null = null;
      if (p.access_token) {
        tokenStatus = "ok";
        secretId = await storeSecret(admin, p.access_token, `meta_page_token_${p.page_id}`);
      } else {
        tokenError = "Página sem access_token (obtido via portfólio).";
      }
      const row: Record<string, unknown> = {
        workspace_id: workspaceId,
        connection_id: connection.id,
        business_id: p.business_id,
        page_id: p.page_id,
        name: p.name,
        token_status: tokenStatus,
        token_error: tokenError,
        source: p.source,
        tasks: p.tasks,
        discovery_status: "present",
        last_seen_at: nowIso,
        updated_at: nowIso,
      };
      if (secretId) row.page_token_secret_id = secretId;
      pageRows.push(row);
    }
    if (pageRows.length > 0) {
      await admin.from("pages").upsert(pageRows, { onConflict: "page_id" });
    }

    // Marca como ausente tudo que já existia no workspace e não veio nesta rodada.
    const seenPageIds = [...pages.keys()];
    let absentQuery = admin.from("pages").update({ discovery_status: "absent", updated_at: nowIso }).eq("workspace_id", workspaceId);
    if (seenPageIds.length > 0) absentQuery = absentQuery.not("page_id", "in", `(${seenPageIds.join(",")})`);
    await absentQuery;

    // Páginas removidas pelo usuário permanecem ocultas e 'absent', mesmo que
    // ainda apareçam na descoberta (o acesso na Meta segue concedido até o
    // usuário revogá-lo). Isso impede que a rodada as reative como 'present'.
    await admin.from("pages")
      .update({ discovery_status: "absent", active: false, subscribed: false, subscribed_fields: [], updated_at: nowIso })
      .eq("workspace_id", workspaceId)
      .eq("user_removed", true);

    // ---- Ativação padrão: captura ativa em todas as páginas conectadas ----
    // Inscreve cada página no webhook do app (campo leadgen) para já receber
    // leads, mesmo antes de qualquer mapeamento. Páginas removidas pelo usuário
    // ficam de fora. Uma falha não interrompe a sincronização.
    const { data: removedRows } = await admin
      .from("pages").select("page_id").eq("workspace_id", workspaceId).eq("user_removed", true);
    const removedPageIds = new Set((removedRows ?? []).map((row) => row.page_id));
    const pagesToActivate = [...pages.values()].filter((p) => p.access_token && !removedPageIds.has(p.page_id));
    let activated = 0;
    for (let i = 0; i < pagesToActivate.length; i += 5) {
      const batch = pagesToActivate.slice(i, i + 5);
      await Promise.all(batch.map(async (p) => {
        const now = new Date().toISOString();
        try {
          const res = await fetch(`https://graph.facebook.com/${META_GRAPH_VERSION}/${p.page_id}/subscribed_apps`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ subscribed_fields: "leadgen", access_token: p.access_token! }),
          });
          const result = await res.json().catch(() => ({}));
          const ok = res.ok && result?.success !== false;
          await admin.from("pages").update({
            subscribed: ok,
            subscribed_fields: ok ? ["leadgen"] : [],
            active: ok,
            last_error: ok ? null : (result?.error?.message ?? `HTTP ${res.status}`),
            updated_at: now,
          }).eq("workspace_id", workspaceId).eq("page_id", p.page_id);
          if (ok) activated++;
        } catch (err) {
          await admin.from("pages").update({
            subscribed: false,
            active: false,
            last_error: err instanceof Error ? err.message : String(err),
            updated_at: now,
          }).eq("workspace_id", workspaceId).eq("page_id", p.page_id);
        }
      }));
    }
    counts.pages_activated = activated;

    // ---- Etapa 9: formulários das páginas com token ----
    let formsCount = 0;
    const pagesWithToken = [...pages.values()].filter((p) => p.access_token);
    for (const p of pagesWithToken) {
      const forms = await listGraphPagesSafe<MetaForm>(`${p.page_id}/leadgen_forms`, { fields: FORM_FIELDS }, p.access_token!);
      if (forms.error) {
        warnings.push(`leadgen_forms ${p.page_id}: ${forms.error}`);
        continue;
      }
      if (forms.data.length === 0) continue;
      const rows = forms.data.map((f) => ({
        workspace_id: workspaceId,
        page_id: p.page_id,
        form_id: f.id,
        name: f.name ?? null,
        status: f.status ?? null,
        locale: f.locale ?? null,
        questions: (f.questions ?? []).map((q) => ({ key: q.key ?? null, label: q.label ?? null, type: q.type ?? null })),
        last_synced_at: nowIso,
        updated_at: nowIso,
      }));
      await admin.from("forms").upsert(rows, { onConflict: "workspace_id,form_id" });
      formsCount += rows.length;
    }
    counts.forms_synced = formsCount;
    counts.pages_with_token = pagesWithToken.length;
    counts.pages_without_token = pages.size - pagesWithToken.length;

    // ---- Resumo da rodada ----
    await admin.from("meta_connections").update({ last_sync_at: nowIso, updated_at: nowIso }).eq("id", connection.id);
    await admin.from("meta_sync_runs").insert({
      workspace_id: workspaceId,
      connection_id: connection.id,
      finished_at: new Date().toISOString(),
      counts,
      warnings,
    });

    return json({ ok: true, counts, warnings });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
