// share-links — links públicos de visualização (client access).
// Porta server/shareLinksDb.ts + procedimentos shareLinks.* de server/routers.ts.
// Ações autenticadas: list | create | revoke.
// Ações públicas (sem sessão, rota /share/:token): publicView | publicCreativePreview.
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";
import { getCreativePreview, getDashboardsFor, listAccounts, type DateRange, type Period } from "../_shared/meta.ts";

export type ShareSettings = { showAds: boolean; showRecommendations: boolean; allowAccountSwitch: boolean };

export type ShareLinkView = {
  token: string;
  name: string;
  accountIds: string[];
  period: Period;
  customSince: string | null;
  customUntil: string | null;
  settings: ShareSettings;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  lastViewedAt: string | null;
};

type ShareLinkRow = {
  token: string;
  name: string;
  accountIds: string;
  period: Period;
  customSince: string | null;
  customUntil: string | null;
  settings: string;
  createdByOpenId: string;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  lastViewedAt: string | null;
};

const defaultSettings: ShareSettings = { showAds: true, showRecommendations: false, allowAccountSwitch: true };

function parseRow(row: ShareLinkRow): ShareLinkView {
  let accountIds: string[] = [];
  let settings: ShareSettings = { ...defaultSettings };
  try { accountIds = JSON.parse(row.accountIds) as string[]; } catch { accountIds = []; }
  try { settings = { ...defaultSettings, ...(JSON.parse(row.settings) as Partial<ShareSettings>) }; } catch { /* keep defaults */ }
  return {
    token: row.token,
    name: row.name,
    accountIds,
    period: row.period,
    customSince: row.customSince,
    customUntil: row.customUntil,
    settings,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
    lastViewedAt: row.lastViewedAt,
  };
}

// Token URL-safe de 32 caracteres (equivalente ao nanoid(32) do backend Node).
function generateToken(length = 32) {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
}

async function createShareLink(input: {
  name: string;
  accountIds: string[];
  period: Period;
  customSince: string | null;
  customUntil: string | null;
  settings: ShareSettings;
  expiresAt: string | null;
  createdByOpenId: string;
}): Promise<ShareLinkView> {
  const admin = adminClient();
  const token = generateToken();
  const { data, error } = await admin
    .from("share_links")
    .insert({
      token,
      name: input.name,
      accountIds: JSON.stringify(input.accountIds),
      period: input.period,
      customSince: input.customSince,
      customUntil: input.customUntil,
      settings: JSON.stringify(input.settings),
      expiresAt: input.expiresAt,
      createdByOpenId: input.createdByOpenId,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Banco de dados indisponível para criar o link.");
  return parseRow(data as ShareLinkRow);
}

async function listShareLinks(createdByOpenId: string): Promise<ShareLinkView[]> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("share_links")
    .select("*")
    .eq("createdByOpenId", createdByOpenId)
    .order("createdAt", { ascending: false });
  if (error) return [];
  return (data as ShareLinkRow[]).map(parseRow);
}

async function revokeShareLink(token: string, createdByOpenId: string) {
  const admin = adminClient();
  const { error } = await admin
    .from("share_links")
    .update({ revokedAt: new Date().toISOString() })
    .eq("token", token)
    .eq("createdByOpenId", createdByOpenId)
    .is("revokedAt", null);
  if (error) throw new Error("Banco de dados indisponível para revogar o link.");
  return { success: true } as const;
}

async function resolveShareLink(token: string): Promise<ShareLinkView | null> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("share_links")
    .select("*")
    .eq("token", token)
    .is("revokedAt", null)
    .limit(1);
  if (error || !data?.length) return null;
  const row = data[0] as ShareLinkRow;
  if (row.expiresAt && new Date(row.expiresAt).getTime() <= Date.now()) return null;
  await admin.from("share_links").update({ lastViewedAt: new Date().toISOString() }).eq("token", token);
  return parseRow(row);
}

// -----------------------------------------------------------------------------
// Ações
// -----------------------------------------------------------------------------
async function handleProtected(action: string, body: Record<string, unknown>, openId: string) {
  switch (action) {
    case "list":
      return { links: await listShareLinks(openId) };
    case "create": {
      const name = String(body.name ?? "").trim();
      const accountIds = (body.accountIds as string[] | undefined) ?? [];
      const period = (body.period as Period) ?? "last_30d";
      const dateRange = (body.dateRange as DateRange | null | undefined) ?? null;
      const settings = { ...defaultSettings, ...(body.settings as Partial<ShareSettings> | undefined) };
      const expiresAt = (body.expiresAt as string | null | undefined) ?? null;
      if (name.length < 2 || !accountIds.length) throw new Error("Nome e ao menos uma conta são obrigatórios.");
      if (period === "custom" && (!dateRange?.since || !dateRange?.until)) throw new Error("Informe a data inicial e final.");
      const available = new Set((await listAccounts()).map(account => account.id));
      if (accountIds.some(accountId => !available.has(accountId))) {
        throw new Error("Uma ou mais contas selecionadas não estão disponíveis para este gestor.");
      }
      const link = await createShareLink({
        name,
        accountIds,
        period,
        customSince: period === "custom" ? dateRange?.since ?? null : null,
        customUntil: period === "custom" ? dateRange?.until ?? null : null,
        settings,
        expiresAt,
        createdByOpenId: openId,
      });
      return { link };
    }
    case "revoke": {
      const token = String(body.token ?? "");
      if (token.length < 20) throw new Error("Token inválido.");
      return revokeShareLink(token, openId);
    }
    default:
      throw new Error(`Ação desconhecida: ${action}`);
  }
}

async function handlePublic(action: string, body: Record<string, unknown>) {
  switch (action) {
    case "publicView": {
      const token = String(body.token ?? "");
      if (token.length < 20) throw new Error("Este link não existe, expirou ou foi revogado.");
      const link = await resolveShareLink(token);
      if (!link) throw new Error("Este link não existe, expirou ou foi revogado.");
      const hasPeriod = typeof body.period === "string";
      const effectivePeriod = hasPeriod ? (body.period as Period) : link.period;
      const requestedRange = (body.dateRange as DateRange | null | undefined) ?? undefined;
      const effectiveRange = hasPeriod
        ? requestedRange ?? undefined
        : link.customSince && link.customUntil
          ? { since: link.customSince, until: link.customUntil }
          : undefined;
      const { snapshots, allSnapshot, scopedAccountIds } = await getDashboardsFor(link.accountIds, effectivePeriod, effectiveRange);
      return {
        link: {
          ...link,
          accountIds: scopedAccountIds,
          period: effectivePeriod,
          customSince: effectiveRange?.since ?? null,
          customUntil: effectiveRange?.until ?? null,
        },
        snapshots,
        allSnapshot,
      };
    }
    case "publicCreativePreview": {
      const token = String(body.token ?? "");
      const accountId = String(body.accountId ?? "");
      const adId = String(body.adId ?? "");
      const adFormat = (body.adFormat as string) ?? "MOBILE_FEED_STANDARD";
      const link = token.length >= 20 ? await resolveShareLink(token) : null;
      if (!link || !link.settings.showAds || !link.accountIds.includes(accountId)) {
        throw new Error("Este anúncio não está autorizado neste link.");
      }
      const available = new Set((await listAccounts()).map(account => account.id));
      if (!available.has(accountId)) throw new Error("A conta deste anúncio não está disponível no momento.");
      return getCreativePreview(accountId, adId, adFormat);
    }
    default:
      throw new Error(`Ação desconhecida: ${action}`);
  }
}

const PUBLIC_ACTIONS = new Set(["publicView", "publicCreativePreview"]);

Deno.serve(async req => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? "");
    if (!action) return json({ error: "action é obrigatório." }, { status: 400 });

    if (PUBLIC_ACTIONS.has(action)) {
      const result = await handlePublic(action, body);
      return json(result);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: userData, error: userError } = await userClient(authHeader).auth.getUser();
    if (userError || !userData.user) return json({ error: "Não autenticado." }, { status: 401 });

    const result = await handleProtected(action, body, userData.user.id);
    return json(result);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
});
