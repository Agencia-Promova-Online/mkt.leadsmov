// Lógica Meta Graph compartilhada pelas Edge Functions (meta-api, share-links).
// Portada de server/metaAds.ts + server/metaSettings.ts (getStoredMetaAccessToken).
// O token Meta é lido de public.meta_api_settings (id=1), cifrado com AES-256-GCM
// (chave = SHA-256 de JWT_SECRET, partes em base64url) e decifrado aqui.

import { adminClient } from "./supabase.ts";

export type Period = "last_7d" | "last_30d" | "last_90d" | "this_month" | "custom";
export type DateRange = { since: string; until: string };
export type ConnectionState = "live" | "snapshot" | "error";

export type MetaAccount = {
  id: string;
  name: string;
  business?: string;
  currency: string;
  status: "active" | "paused" | "attention";
  hasData: boolean;
  source: "snapshot" | "meta_graph_api";
};

export type MetaCampaign = {
  id?: string;
  name: string;
  shortName: string;
  impressions: number;
  allClicks: number;
  amountSpent: number;
  ctr: number;
  status: "active" | "paused";
  results: number | null;
  formLeads?: number | null;
  conversations?: number | null;
  costPerResult: number | null;
  roas: number | null;
};

export type MetaAd = MetaCampaign & {
  adset: string;
  campaignName: string;
  previewUrl?: string;
  confidence: "strong" | "medium" | "small";
};

export type TrendPoint = { label: string; amountSpent: number; allClicks: number; impressions: number };

export type DashboardSnapshot = {
  accountId: string;
  accountName: string;
  currency: string;
  period: Period;
  periodLabel: string;
  dateRange?: DateRange;
  partial: boolean;
  source: "snapshot" | "meta_graph_api";
  connection: ConnectionState;
  connectionMessage: string;
  hasData: boolean;
  lastSyncedAt: string | null;
  lastWebhookAt: string | null;
  webhookConfigured: boolean;
  campaigns: MetaCampaign[];
  ads: MetaAd[];
  trend: TrendPoint[];
};

export type CreativePreview = { creativeId: string; creativeName: string; iframeHtml: string; adFormat: string };

type GraphInsight = Record<string, unknown>;
type GraphAccount = { id: string; name?: string; currency?: string; account_status?: number; business_name?: string };

const apiVersion = Deno.env.get("META_GRAPH_API_VERSION") ?? "v26.0";
const envMetaToken = Deno.env.get("META_ACCESS_TOKEN") ?? "";
const tokenSecret = Deno.env.get("JWT_SECRET") ?? "meta-ads-command-center-secret";
const webhookVerifyToken = Deno.env.get("META_VERIFY_TOKEN") ?? "";

// Estado por isolate (Edge Functions são stateless): cache efêmero de contas e
// último timestamp/erro observados. Não persiste entre invocações.
const runtime = {
  accounts: null as MetaAccount[] | null,
  lastSyncAt: null as string | null,
  lastError: null as string | null,
};

// -----------------------------------------------------------------------------
// Token Meta (decifra o valor persistido em meta_api_settings)
// -----------------------------------------------------------------------------
function fromBase64url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function decryptToken(value: string): Promise<string> {
  const [ivText, tagText, encryptedText] = value.split(".");
  if (!ivText || !tagText || !encryptedText) throw new Error("Token Meta armazenado em formato inválido.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tokenSecret));
  const cryptoKey = await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["decrypt"]);
  const data = fromBase64url(encryptedText);
  const tag = fromBase64url(tagText);
  const combined = new Uint8Array(data.length + tag.length);
  combined.set(data);
  combined.set(tag, data.length);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64url(ivText) }, cryptoKey, combined);
  return new TextDecoder().decode(plain);
}

export async function getStoredMetaAccessToken(): Promise<string> {
  try {
    const admin = adminClient();
    const { data } = await admin
      .from("meta_api_settings")
      .select("encryptedAccessToken")
      .eq("id", 1)
      .maybeSingle();
    const stored = (data as { encryptedAccessToken?: string } | null)?.encryptedAccessToken;
    if (stored) return await decryptToken(stored);
  } catch (error) {
    console.error("[meta] Falha ao ler/decifrar o token persistido:", error);
  }
  return envMetaToken;
}

// -----------------------------------------------------------------------------
// Meta Graph API
// -----------------------------------------------------------------------------
const labels: Record<Period, string> = {
  last_7d: "Últimos 7 dias",
  last_30d: "Últimos 30 dias",
  last_90d: "Últimos 90 dias",
  this_month: "Este mês",
  custom: "Período personalizado",
};

const accountPath = (id: string) => (id.startsWith("act_") ? id : `act_${id}`);

function parseNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function firstAvailableActionTotal(row: GraphInsight, preferredTypes: string[]) {
  const actions = Array.isArray(row.actions) ? (row.actions as Array<{ action_type?: string; value?: string }>) : [];
  for (const type of preferredTypes) {
    const matched = actions.filter(action => action.action_type === type);
    if (matched.length) return matched.reduce((sum, action) => sum + parseNumber(action.value), 0);
  }
  return null;
}

const formActionTypes = ["onsite_conversion.lead_grouped", "leadgen_grouped", "lead", "offsite_conversion.fb_pixel_lead"];
const conversationActionTypes = [
  "onsite_conversion.messaging_conversation_started_7d",
  "messaging_conversation_started_7d",
  "messaging_conversation_started",
  "contact_total",
];

function conversionMetricsFor(row: GraphInsight) {
  const formLeads = firstAvailableActionTotal(row, formActionTypes);
  const conversations = firstAvailableActionTotal(row, conversationActionTypes);
  return { formLeads, conversations, results: formLeads };
}

function roasFor(row: GraphInsight) {
  const direct = Array.isArray(row.purchase_roas)
    ? parseNumber((row.purchase_roas as Array<{ value?: string }>)[0]?.value)
    : parseNumber(row.purchase_roas);
  if (direct > 0) return direct;
  const values = Array.isArray(row.action_values)
    ? (row.action_values as Array<{ action_type?: string; value?: string }>)
        .filter(item => ["purchase", "omni_purchase"].includes(item.action_type ?? ""))
        .reduce((sum, item) => sum + parseNumber(item.value), 0)
    : 0;
  const spend = parseNumber(row.spend);
  return spend > 0 && values > 0 ? values / spend : null;
}

function mapMetric(row: GraphInsight, level: "campaign" | "ad"): MetaCampaign | MetaAd {
  const spend = parseNumber(row.spend);
  const impressions = parseNumber(row.impressions);
  const clicks = parseNumber(row.clicks ?? row.all_clicks);
  const conversions = conversionMetricsFor(row);
  const name = String(
    level === "ad"
      ? row.ad_name ?? row.name ?? row.ad_id ?? "Anúncio"
      : row.campaign_name ?? row.name ?? row.campaign_id ?? "Campanha"
  );
  const base: MetaCampaign = {
    id: String(level === "ad" ? row.ad_id ?? row.id ?? "" : row.campaign_id ?? row.id ?? ""),
    name,
    shortName: name.length > 28 ? name.slice(0, 25) + "…" : name,
    impressions,
    allClicks: clicks,
    amountSpent: spend,
    ctr: parseNumber(row.ctr) || (impressions ? (clicks / impressions) * 100 : 0),
    status: String(row.campaign_effective_status ?? row.effective_status ?? "ACTIVE").toUpperCase() === "ACTIVE" ? "active" : "paused",
    results: conversions.results,
    formLeads: conversions.formLeads,
    conversations: conversions.conversations,
    costPerResult: conversions.results && conversions.results > 0 ? spend / conversions.results : null,
    roas: roasFor(row),
  };
  if (level === "ad") {
    return {
      ...base,
      adset: String(row.adset_name ?? row.adset_id ?? "Conjunto"),
      campaignName: String(row.campaign_name ?? "Campanha não informada"),
      previewUrl: row.ad_id ? `https://www.facebook.com/ads/manager/preview/?id=${encodeURIComponent(String(row.ad_id))}` : undefined,
      confidence: impressions >= 10000 ? "strong" : impressions >= 1000 ? "medium" : "small",
    };
  }
  return base;
}

async function graphRequest<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const accessToken = await getStoredMetaAccessToken();
  if (!accessToken) throw new Error("Token Meta não configurado em Configurações");
  const url = new URL(`https://graph.facebook.com/${apiVersion}/${path.replace(/^\//, "")}`);
  Object.entries({ ...params, access_token: accessToken }).forEach(([key, value]) => {
    if (value !== undefined) url.searchParams.set(key, String(value));
  });
  const response = await fetch(url);
  const body = (await response.json()) as T & { error?: { message?: string } };
  if (!response.ok || body.error) throw new Error(body.error?.message ?? `Meta Graph API respondeu ${response.status}`);
  return body;
}

export function validateDateRange(dateRange?: DateRange) {
  if (!dateRange) return false;
  const since = new Date(`${dateRange.since}T00:00:00Z`).getTime();
  const until = new Date(`${dateRange.until}T23:59:59Z`).getTime();
  return Number.isFinite(since) && Number.isFinite(until) && since <= until;
}

function rangeParam(period: Period, dateRange?: DateRange) {
  return period === "custom" && dateRange ? JSON.stringify({ since: dateRange.since, until: dateRange.until }) : undefined;
}

function rangeLabel(period: Period, dateRange?: DateRange) {
  return period === "custom" && dateRange
    ? `${dateRange.since.split("-").reverse().join("/")} – ${dateRange.until.split("-").reverse().join("/")}`
    : labels[period];
}

async function graphInsights(accountId: string, level: "campaign" | "ad", period: Period, dateRange?: DateRange) {
  const fields = "campaign_id,campaign_name,ad_id,ad_name,adset_id,adset_name,impressions,clicks,spend,ctr,actions,cost_per_action_type,action_values,purchase_roas";
  const response = await graphRequest<{ data?: GraphInsight[] }>(`${accountPath(accountId)}/insights`, {
    level,
    date_preset: period === "custom" ? undefined : period,
    time_range: rangeParam(period, dateRange),
    action_attribution_windows: JSON.stringify(["1d_click"]),
    fields,
    limit: 100,
  });
  return response.data ?? [];
}

async function graphTrend(accountId: string, period: Period, dateRange?: DateRange): Promise<TrendPoint[]> {
  try {
    const response = await graphRequest<{ data?: GraphInsight[] }>(`${accountPath(accountId)}/insights`, {
      level: "account",
      time_increment: 1,
      date_preset: period === "custom" ? undefined : period,
      time_range: rangeParam(period, dateRange),
      fields: "date_start,impressions,clicks,spend",
      limit: 100,
    });
    return (response.data ?? []).map(row => ({
      label: String(row.date_start ?? "Dia"),
      amountSpent: parseNumber(row.spend),
      allClicks: parseNumber(row.clicks),
      impressions: parseNumber(row.impressions),
    }));
  } catch {
    return [];
  }
}

async function loadLiveAccounts() {
  const response = await graphRequest<{ data?: GraphAccount[] }>("me/adaccounts", {
    fields: "id,name,account_status,currency,business_name",
    limit: 100,
  });
  const list: MetaAccount[] = (response.data ?? []).map(account => ({
    id: accountPath(account.id),
    name: account.name ?? account.id,
    business: account.business_name,
    currency: account.currency ?? "BRL",
    status: account.account_status === 1 ? "active" : account.account_status ? "attention" : "paused",
    hasData: true,
    source: "meta_graph_api",
  }));
  runtime.accounts = list;
  runtime.lastSyncAt = new Date().toISOString();
  runtime.lastError = null;
  return list;
}

export async function listAccounts(): Promise<MetaAccount[]> {
  if (!(await getStoredMetaAccessToken())) return runtime.accounts ?? [];
  try {
    return await loadLiveAccounts();
  } catch (error) {
    runtime.lastError = error instanceof Error ? error.message : "Erro ao listar contas";
    return runtime.accounts ?? [];
  }
}

async function liveDashboard(account: MetaAccount, period: Period, dateRange?: DateRange): Promise<DashboardSnapshot> {
  const [campaignRows, adRows, trend] = await Promise.all([
    graphInsights(account.id, "campaign", period, dateRange),
    graphInsights(account.id, "ad", period, dateRange),
    graphTrend(account.id, period, dateRange),
  ]);
  const campaigns = campaignRows.map(row => mapMetric(row, "campaign") as MetaCampaign);
  const ads = adRows.map(row => mapMetric(row, "ad") as MetaAd);
  const timestamp = new Date().toISOString();
  runtime.lastSyncAt = timestamp;
  runtime.lastError = null;
  return {
    accountId: account.id,
    accountName: account.name,
    currency: account.currency,
    period,
    periodLabel: rangeLabel(period, dateRange),
    dateRange,
    partial: true,
    source: "meta_graph_api",
    connection: "live",
    connectionMessage: "Conectado à Meta Graph API",
    hasData: campaigns.length > 0 || ads.length > 0,
    lastSyncedAt: timestamp,
    lastWebhookAt: null,
    webhookConfigured: Boolean(webhookVerifyToken),
    campaigns,
    ads,
    trend,
  };
}

function emptyDashboard(
  accountId: string,
  accountName: string,
  currency: string,
  period: Period,
  dateRange: DateRange | undefined,
  hasData: boolean
): DashboardSnapshot {
  return {
    accountId,
    accountName,
    currency,
    period,
    periodLabel: rangeLabel(period, dateRange),
    dateRange,
    partial: true,
    source: "snapshot",
    connection: runtime.lastError ? "error" : "snapshot",
    connectionMessage: runtime.lastError
      ? `Falha na Meta Graph API: ${runtime.lastError}`
      : "Snapshot local — configure o token Meta para dados live",
    hasData,
    lastSyncedAt: runtime.lastSyncAt,
    lastWebhookAt: null,
    webhookConfigured: Boolean(webhookVerifyToken),
    campaigns: [],
    ads: [],
    trend: [],
  };
}

export async function getDashboard(accountId: string, period: Period, dateRange?: DateRange): Promise<DashboardSnapshot> {
  if (period === "custom" && !validateDateRange(dateRange)) throw new Error("Informe um intervalo personalizado válido.");
  const accounts = runtime.accounts ?? (await listAccounts());
  const account = accounts.find(item => item.id === accountId);
  if (account && (await getStoredMetaAccessToken())) {
    try {
      return await liveDashboard(account, period, dateRange);
    } catch (error) {
      runtime.lastError = error instanceof Error ? error.message : "Erro na Meta Graph API";
    }
  }
  // Sem token/conta live: devolve snapshot vazio. O frontend usa seus próprios
  // dados de demonstração quando o snapshot vem vazio.
  return emptyDashboard(accountId, account?.name ?? accountId, account?.currency ?? "BRL", period, dateRange, false);
}

export function aggregateSnapshots(snapshots: DashboardSnapshot[], period: Period, dateRange?: DateRange, accountName = "Todas as contas"): DashboardSnapshot {
  const campaignMap = new Map<string, MetaCampaign>();
  const adMap = new Map<string, MetaAd>();
  const trendMap = new Map<string, TrendPoint>();
  for (const snapshot of snapshots) {
    for (const item of snapshot.campaigns) {
      const key = item.id || item.name;
      const current = campaignMap.get(key);
      if (!current) campaignMap.set(key, { ...item });
      else {
        const results = current.results !== null && item.results !== null ? (current.results ?? 0) + (item.results ?? 0) : null;
        const formLeads = current.formLeads !== null && item.formLeads !== null ? (current.formLeads ?? 0) + (item.formLeads ?? 0) : null;
        const conversations = current.conversations !== null && item.conversations !== null ? (current.conversations ?? 0) + (item.conversations ?? 0) : null;
        const spend = current.amountSpent + item.amountSpent;
        const impressions = current.impressions + item.impressions;
        const clicks = current.allClicks + item.allClicks;
        campaignMap.set(key, { ...current, impressions, allClicks: clicks, amountSpent: spend, ctr: impressions ? (clicks / impressions) * 100 : 0, results, formLeads, conversations, costPerResult: results ? spend / results : null, roas: current.roas !== null && item.roas !== null ? (current.roas ?? 0) + (item.roas ?? 0) : null });
      }
    }
    for (const item of snapshot.ads) {
      const key = item.id || `${item.name}:${item.adset}`;
      const current = adMap.get(key);
      if (!current) adMap.set(key, { ...item });
      else {
        const results = current.results !== null && item.results !== null ? (current.results ?? 0) + (item.results ?? 0) : null;
        const formLeads = current.formLeads !== null && item.formLeads !== null ? (current.formLeads ?? 0) + (item.formLeads ?? 0) : null;
        const conversations = current.conversations !== null && item.conversations !== null ? (current.conversations ?? 0) + (item.conversations ?? 0) : null;
        const spend = current.amountSpent + item.amountSpent;
        const impressions = current.impressions + item.impressions;
        const clicks = current.allClicks + item.allClicks;
        adMap.set(key, { ...current, impressions, allClicks: clicks, amountSpent: spend, ctr: impressions ? (clicks / impressions) * 100 : 0, results, formLeads, conversations, costPerResult: results ? spend / results : null, roas: current.roas !== null && item.roas !== null ? (current.roas ?? 0) + (item.roas ?? 0) : null });
      }
    }
    for (const point of snapshot.trend) {
      const current = trendMap.get(point.label);
      if (current) {
        current.amountSpent += point.amountSpent;
        current.allClicks += point.allClicks;
        current.impressions += point.impressions;
      } else trendMap.set(point.label, { ...point });
    }
  }
  const latest = snapshots.map(item => item.lastSyncedAt).filter(Boolean).sort().at(-1) ?? null;
  const live = snapshots.some(item => item.source === "meta_graph_api");
  return {
    accountId: "__all__",
    accountName,
    currency: "BRL",
    period,
    periodLabel: rangeLabel(period, dateRange),
    dateRange,
    partial: true,
    source: live ? "meta_graph_api" : "snapshot",
    connection: live ? "live" : "snapshot",
    connectionMessage: live ? "Conectado à Meta Graph API" : "Snapshot local",
    hasData: snapshots.some(item => item.hasData),
    lastSyncedAt: latest,
    lastWebhookAt: null,
    webhookConfigured: Boolean(webhookVerifyToken),
    campaigns: Array.from(campaignMap.values()),
    ads: Array.from(adMap.values()),
    trend: Array.from(trendMap.values()),
  };
}

// Busca dashboards apenas das contas informadas e agrega em um snapshot "Todas".
// Usado pela visão pública de links compartilhados (escopo controlado).
export async function getDashboardsFor(accountIds: string[], period: Period, dateRange?: DateRange): Promise<{ snapshots: DashboardSnapshot[]; allSnapshot: DashboardSnapshot; scopedAccountIds: string[] }> {
  if (period === "custom" && !validateDateRange(dateRange)) throw new Error("Informe um intervalo personalizado válido.");
  const available = new Set((await listAccounts()).map(account => account.id));
  const scoped = accountIds.filter(accountId => available.has(accountId));
  if (!scoped.length) throw new Error("Nenhuma das contas autorizadas está disponível no momento.");
  const snapshots: DashboardSnapshot[] = [];
  for (let index = 0; index < scoped.length; index += 6) {
    const batch = scoped.slice(index, index + 6);
    snapshots.push(...(await Promise.all(batch.map(accountId => getDashboard(accountId, period, dateRange)))));
  }
  return { snapshots, allSnapshot: aggregateSnapshots(snapshots, period, dateRange), scopedAccountIds: scoped };
}

export async function getAllDashboards(period: Period, dateRange?: DateRange): Promise<DashboardSnapshot> {
  if (period === "custom" && !validateDateRange(dateRange)) throw new Error("Informe um intervalo personalizado válido.");
  const available = await listAccounts();
  const snapshots: DashboardSnapshot[] = [];
  for (let index = 0; index < available.length; index += 6) {
    const batch = available.slice(index, index + 6);
    snapshots.push(...(await Promise.all(batch.map(account => liveDashboard(account, period, dateRange)))));
  }
  return aggregateSnapshots(snapshots, period, dateRange);
}

export async function getCreativePreview(accountId: string, adId: string, adFormat: string): Promise<CreativePreview> {
  const adsResponse = await graphRequest<{ data?: Array<{ id?: string; creative?: { id?: string; name?: string } }> }>(
    `${accountPath(accountId)}/ads`,
    { fields: "id,creative{id,name}", limit: 500 }
  );
  const ad = (adsResponse.data ?? []).find(item => String(item.id ?? "") === adId);
  const creativeId = ad?.creative?.id;
  if (!creativeId) throw new Error("A Meta não retornou o criativo associado a este anúncio.");
  const previewResponse = await graphRequest<{ data?: Array<{ body?: string }> }>(`${creativeId}/previews`, { ad_format: adFormat });
  const iframeHtml = previewResponse.data?.[0]?.body;
  if (!iframeHtml) throw new Error("A Meta não retornou o player de prévia para este criativo.");
  return { creativeId, creativeName: ad?.creative?.name ?? "Criativo sem nome", iframeHtml, adFormat };
}

// Resolve a prévia a partir do id do anúncio (o id é um nó único na Graph API),
// sem precisar enumerar os anúncios de uma conta. Usado no histórico do lead.
export async function getCreativePreviewByAdId(adId: string, adFormat: string): Promise<CreativePreview> {
  const adResponse = await graphRequest<{ id?: string; creative?: { id?: string; name?: string } }>(adId, {
    fields: "id,creative{id,name}",
  });
  const creativeId = adResponse.creative?.id;
  if (!creativeId) throw new Error("A Meta não retornou o criativo associado a este anúncio.");
  const previewResponse = await graphRequest<{ data?: Array<{ body?: string }> }>(`${creativeId}/previews`, { ad_format: adFormat });
  const iframeHtml = previewResponse.data?.[0]?.body;
  if (!iframeHtml) throw new Error("A Meta não retornou o player de prévia para este criativo.");
  return { creativeId, creativeName: adResponse.creative?.name ?? "Criativo sem nome", iframeHtml, adFormat };
}

export async function getConnectionStatus() {
  const configured = Boolean(await getStoredMetaAccessToken());
  return {
    configured,
    state: runtime.lastError ? ("error" as const) : configured ? ("live" as const) : ("snapshot" as const),
    lastSyncedAt: runtime.lastSyncAt,
    lastWebhookAt: null,
    lastError: runtime.lastError,
    webhookConfigured: Boolean(webhookVerifyToken),
  };
}

// Resumo determinístico (sem LLM), para não inventar dados quando não há IA.
export function generateAiSummary(snapshot: DashboardSnapshot) {
  if (!snapshot.hasData) {
    return "Não há dados disponíveis para esta conta e período. Selecione um período sincronizado ou atualize a conexão com o Meta Ads.";
  }
  const totalSpend = snapshot.campaigns.reduce((sum, item) => sum + item.amountSpent, 0);
  const totalImpressions = snapshot.campaigns.reduce((sum, item) => sum + item.impressions, 0);
  const best = [...snapshot.campaigns].sort((a, b) => b.ctr - a.ctr)[0];
  const spendText = totalSpend.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const impressionsText = totalImpressions.toLocaleString("pt-BR");
  return `A conta investiu ${spendText} e gerou ${impressionsText} impressões. O melhor sinal de eficiência veio de ${best?.shortName ?? "—"}, com CTR (all) de ${(best?.ctr ?? 0).toFixed(2).replace(".", ",")}%.\n\nResultados, Custo por Resultado e ROAS aparecem como N/A quando não são enviados pelo Meta.`;
}
