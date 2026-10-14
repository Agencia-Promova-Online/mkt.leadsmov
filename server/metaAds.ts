import { invokeLLM, listLLMModels } from "./_core/llm";
import { ENV } from "./_core/env";
import { getStoredMetaAccessToken } from "./metaSettings";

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
  name: string;
  shortName: string;
  id?: string;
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

export type MetaAd = MetaCampaign & { adset: string; campaignName: string; previewUrl?: string; confidence: "strong" | "medium" | "small" };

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
  trend: Array<{ label: string; amountSpent: number; allClicks: number; impressions: number }>;
};

type GraphInsight = Record<string, unknown> & { id?: string; campaign_id?: string; ad_id?: string; campaign_name?: string; ad_name?: string; adset_name?: string; effective_status?: string; campaign_effective_status?: string };
type GraphAccount = { id: string; name?: string; currency?: string; account_status?: number; business_name?: string };

const snapshotAccounts: MetaAccount[] = [
  { id: "act_619705543361326", name: "[CA 01] [SUPREMA]", business: "SUPREMA CONSORCIO LTDA", currency: "BRL", status: "active", hasData: true, source: "snapshot" },
  { id: "act_638681331483144", name: "C.A - Geane Imóveis - Conta Oficial", business: "Geane Sousa Paula", currency: "BRL", status: "active", hasData: false, source: "snapshot" },
  { id: "act_401282340026234", name: "JOFRAN 01", business: "Jofran Cristiano", currency: "BRL", status: "active", hasData: false, source: "snapshot" },
  { id: "act_1081014402928647", name: "VG CONSULTORIA", business: "VG REPRESENTACOES", currency: "BRL", status: "active", hasData: false, source: "snapshot" },
  { id: "act_2236714437124432", name: "[CA 03] [MULTI]", currency: "BRL", status: "active", hasData: false, source: "snapshot" },
  { id: "act_1700052634495776", name: "[CA 01] [GLEICE]", business: "Gleice Xavier dos Santos de Brito", currency: "BRL", status: "active", hasData: false, source: "snapshot" },
  { id: "act_852989526340101", name: "Mount Burguer | 02", business: "Mount Burguer", currency: "BRL", status: "active", hasData: false, source: "snapshot" },
  { id: "act_1922060341764960", name: "Eixo Consórcios", business: "EIXO CONSORCIOS LTDA", currency: "BRL", status: "active", hasData: false, source: "snapshot" },
];

const campaigns: MetaCampaign[] = [
  { name: "[SEMANA] [MAQUINA] [RMK] [29/04/26]", shortName: "RMK", impressions: 74224, allClicks: 1687, amountSpent: 1744.76, ctr: 2.27285, status: "active", results: null, costPerResult: null, roas: null },
  { name: "[SEMANA] [MAQUINA] [15/05/26]", shortName: "MAQUINA", impressions: 101956, allClicks: 2199, amountSpent: 4573.23, ctr: 2.156813, status: "active", results: null, costPerResult: null, roas: null },
  { name: "[ON] [IG] [28/07/26]", shortName: "IG", impressions: 969227, allClicks: 8715, amountSpent: 592.78, ctr: 0.89917, status: "active", results: null, costPerResult: null, roas: null },
  { name: "[SEMANA] [INGLATERRA] [MAQUINA] [20/08/26]", shortName: "INGLATERRA", impressions: 20167, allClicks: 522, amountSpent: 903.8, ctr: 2.588387, status: "active", results: null, costPerResult: null, roas: null },
];

const campaignsByPeriod: Record<Exclude<Period, "custom">, MetaCampaign[]> = {
  last_7d: [
    { name: "[SEMANA] [MAQUINA] [RMK] [29/04/26]", shortName: "RMK", impressions: 23912, allClicks: 560, amountSpent: 514.4, ctr: 2.34192, status: "active", results: null, costPerResult: null, roas: null },
    { name: "[SEMANA] [MAQUINA] [15/05/26]", shortName: "MAQUINA", impressions: 25856, allClicks: 533, amountSpent: 1365.03, ctr: 2.061417, status: "active", results: null, costPerResult: null, roas: null },
    { name: "[ON] [IG] [28/07/26]", shortName: "IG", impressions: 197553, allClicks: 2676, amountSpent: 164.05, ctr: 1.354573, status: "active", results: null, costPerResult: null, roas: null },
    { name: "[SEMANA] [INGLATERRA] [MAQUINA] [20/08/26]", shortName: "INGLATERRA", impressions: 5016, allClicks: 114, amountSpent: 249.5, ctr: 2.272727, status: "active", results: null, costPerResult: null, roas: null },
  ],
  last_30d: campaigns,
  last_90d: [
    { name: "[SEMANA] [MAQUINA] [RMK] [29/04/26]", shortName: "RMK", impressions: 122508, allClicks: 2665, amountSpent: 3533.48, ctr: 2.175368, status: "active", results: null, costPerResult: null, roas: null },
    { name: "[SEMANA] [MAQUINA] [15/05/26]", shortName: "MAQUINA", impressions: 269588, allClicks: 6658, amountSpent: 10199.27, ctr: 2.469695, status: "active", results: null, costPerResult: null, roas: null },
    { name: "[ON] [IG] [28/07/26]", shortName: "IG", impressions: 1059987, allClicks: 10250, amountSpent: 1083.77, ctr: 0.966993, status: "active", results: null, costPerResult: null, roas: null },
    { name: "[SEMANA] [INGLATERRA] [MAQUINA] [20/08/26]", shortName: "INGLATERRA", impressions: 22415, allClicks: 586, amountSpent: 985.15, ctr: 2.614321, status: "active", results: null, costPerResult: null, roas: null },
  ],
  this_month: [
    { name: "[SEMANA] [MAQUINA] [RMK] [29/04/26]", shortName: "RMK", impressions: 61205, allClicks: 1416, amountSpent: 1280.78, ctr: 2.313536, status: "active", results: null, costPerResult: null, roas: null },
    { name: "[SEMANA] [MAQUINA] [15/05/26]", shortName: "MAQUINA", impressions: 72708, allClicks: 1484, amountSpent: 3428.67, ctr: 2.041041, status: "active", results: null, costPerResult: null, roas: null },
    { name: "[ON] [IG] [28/07/26]", shortName: "IG", impressions: 603124, allClicks: 6185, amountSpent: 406.86, ctr: 1.025494, status: "active", results: null, costPerResult: null, roas: null },
    { name: "[SEMANA] [INGLATERRA] [MAQUINA] [20/08/26]", shortName: "INGLATERRA", impressions: 13102, allClicks: 322, amountSpent: 619.74, ctr: 2.45764, status: "active", results: null, costPerResult: null, roas: null },
  ],
};

const snapshotAds: MetaAd[] = [
  { ...campaigns[0], name: "[ADS 04]", shortName: "ADS 04", adset: "[EUA] · Remarketing", impressions: 10514, allClicks: 224, amountSpent: 1147.61, ctr: 2.130493, campaignName: campaigns[0].name, confidence: "strong" },
  { ...campaigns[1], name: "[AD 01] [Caterpillar 416]", shortName: "Caterpillar 416", adset: "[EUA] · Máquina", impressions: 49036, allClicks: 1190, amountSpent: 2944.13, ctr: 2.426788, campaignName: campaigns[0].name, confidence: "strong" },
  { ...campaigns[1], name: "[AD 08] [Retroescavadeira Case 580N]", shortName: "Case 580N", adset: "[EUA] · Máquina", impressions: 1079, allClicks: 42, amountSpent: 54.36, ctr: 3.892493, campaignName: campaigns[1].name, confidence: "medium" },
  { ...campaigns[3], name: "[AD 05] [Escavadeira Volvo EC140DL]", shortName: "EC140DL", adset: "[EUROPA] · Inglaterra", impressions: 134, allClicks: 7, amountSpent: 5.34, ctr: 5.223881, campaignName: campaigns[3].name, confidence: "small" },
  { ...campaigns[2], name: "[AD 05] · Instagram", shortName: "AD 05 · IG", adset: "[ASIA] · Instagram", impressions: 165882, allClicks: 2908, amountSpent: 182.08, ctr: 1.753053, campaignName: campaigns[2].name, confidence: "strong" },
  { ...campaigns[1], name: "[AD 07] [Pá Carregadeira W20]", shortName: "W20", adset: "[EUA] · Máquina", impressions: 68, allClicks: 3, amountSpent: 3.65, ctr: 4.411765, campaignName: campaigns[1].name, confidence: "small" },
];

const fallbackTrend = [300.15, 195.99, 171.25, 204.5, 245.84, 251.03, 243.4, 325.38, 423.32, 410.43, 304.01, 329.64, 385.96, 439.66, 352.22, 397.34, 401.26, 413.25, 364.16, 359.93, 354.8, 392.65, 329.06, 219.34].map((amountSpent, index) => ({ label: `Janela ${String(index + 1).padStart(2, "0")}`, amountSpent, allClicks: Math.round(amountSpent * 1.75), impressions: Math.round(amountSpent * 145) }));
const labels: Record<Period, string> = { last_7d: "Últimos 7 dias", last_30d: "Últimos 30 dias", last_90d: "Últimos 90 dias", this_month: "Este mês", custom: "Período personalizado" };

const runtime = { accounts: null as MetaAccount[] | null, snapshots: new Map<string, DashboardSnapshot>(), lastSyncAt: null as string | null, lastWebhookAt: null as string | null, lastError: null as string | null };
const apiVersion = ENV.metaGraphApiVersion || "v26.0";
const accountPath = (id: string) => id.startsWith("act_") ? id : `act_${id}`;

function parseNumber(value: unknown) { const number = Number(value); return Number.isFinite(number) ? number : 0; }
function matchedActionTotal(row: GraphInsight, keys: string[]) {
  const actions = Array.isArray(row.actions) ? row.actions as Array<{ action_type?: string; value?: string }> : [];
  const matched = actions.filter(action => keys.includes(action.action_type ?? ""));
  return matched.length ? matched.reduce((sum, action) => sum + parseNumber(action.value), 0) : null;
}
function firstAvailableActionTotal(row: GraphInsight, preferredTypes: string[]) {
  const actions = Array.isArray(row.actions) ? row.actions as Array<{ action_type?: string; value?: string }> : [];
  for (const type of preferredTypes) {
    const matched = actions.filter(action => action.action_type === type);
    if (matched.length) return matched.reduce((sum, action) => sum + parseNumber(action.value), 0);
  }
  return null;
}
// A mesma conversão pode aparecer em aliases diferentes no retorno da Meta.
// A coluna Resultados do Ads Manager usa um único tipo canônico; não somamos aliases.
const formActionTypes = ["onsite_conversion.lead_grouped", "leadgen_grouped", "lead", "offsite_conversion.fb_pixel_lead"];
const conversationActionTypes = ["onsite_conversion.messaging_conversation_started_7d", "messaging_conversation_started_7d", "messaging_conversation_started", "contact_total"];
export function conversionMetricsFor(row: GraphInsight) {
  const formLeads = firstAvailableActionTotal(row, formActionTypes);
  const conversations = firstAvailableActionTotal(row, conversationActionTypes);
  return { formLeads, conversations, results: formLeads };
}
function roasFor(row: GraphInsight) {
  const direct = Array.isArray(row.purchase_roas) ? parseNumber((row.purchase_roas as Array<{ value?: string }>)[0]?.value) : parseNumber(row.purchase_roas);
  if (direct > 0) return direct;
  const values = Array.isArray(row.action_values) ? (row.action_values as Array<{ action_type?: string; value?: string }>).filter(item => ["purchase", "omni_purchase"].includes(item.action_type ?? "")).reduce((sum, item) => sum + parseNumber(item.value), 0) : 0;
  const spend = parseNumber(row.spend);
  return spend > 0 && values > 0 ? values / spend : null;
}
function mapMetric(row: GraphInsight, level: "campaign" | "ad"): MetaCampaign | MetaAd {
  const spend = parseNumber(row.spend); const impressions = parseNumber(row.impressions); const clicks = parseNumber(row.clicks ?? row.all_clicks); const conversions = conversionMetricsFor(row); const name = String(level === "ad" ? row.ad_name ?? row.name ?? row.ad_id ?? "Anúncio" : row.campaign_name ?? row.name ?? row.campaign_id ?? "Campanha");
  const base: MetaCampaign = { id: String(level === "ad" ? row.ad_id ?? row.id ?? "" : row.campaign_id ?? row.id ?? ""), name, shortName: name.length > 28 ? name.slice(0, 25) + "…" : name, impressions, allClicks: clicks, amountSpent: spend, ctr: parseNumber(row.ctr) || (impressions ? clicks / impressions * 100 : 0), status: String(row.campaign_effective_status ?? row.effective_status ?? "ACTIVE").toUpperCase() === "ACTIVE" ? "active" : "paused", results: conversions.results, formLeads: conversions.formLeads, conversations: conversions.conversations, costPerResult: conversions.results && conversions.results > 0 ? spend / conversions.results : null, roas: roasFor(row) };
  return level === "ad" ? { ...base, adset: String(row.adset_name ?? row.adset_id ?? "Conjunto"), campaignName: String(row.campaign_name ?? "Campanha não informada"), previewUrl: row.ad_id ? `https://www.facebook.com/ads/manager/preview/?id=${encodeURIComponent(String(row.ad_id))}` : undefined, confidence: impressions >= 10000 ? "strong" : impressions >= 1000 ? "medium" : "small" } : base;
}

async function graphRequest<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const accessToken = await getStoredMetaAccessToken();
  if (!accessToken) throw new Error("Token Meta não configurado em Configurações");
  const url = new URL(`https://graph.facebook.com/${apiVersion}/${path.replace(/^\//, "")}`);
  Object.entries({ ...params, access_token: accessToken }).forEach(([key, value]) => { if (value !== undefined) url.searchParams.set(key, String(value)); });
  const response = await fetch(url);
  const body = await response.json() as T & { error?: { message?: string } };
  if (!response.ok || body.error) throw new Error(body.error?.message ?? `Meta Graph API respondeu ${response.status}`);
  return body;
}
function validateDateRange(dateRange?: DateRange) {
  if (!dateRange) return false;
  const since = new Date(`${dateRange.since}T00:00:00Z`).getTime(); const until = new Date(`${dateRange.until}T23:59:59Z`).getTime();
  return Number.isFinite(since) && Number.isFinite(until) && since <= until;
}
function rangeParam(period: Period, dateRange?: DateRange) { return period === "custom" && dateRange ? JSON.stringify({ since: dateRange.since, until: dateRange.until }) : undefined; }
function periodKey(period: Period, dateRange?: DateRange) { return `${period}:${dateRange ? `${dateRange.since}:${dateRange.until}` : ""}`; }
function rangeLabel(period: Period, dateRange?: DateRange) { return period === "custom" && dateRange ? `${dateRange.since.split("-").reverse().join("/")} – ${dateRange.until.split("-").reverse().join("/")}` : labels[period]; }

async function graphInsights(accountId: string, level: "campaign" | "ad", period: Period, dateRange?: DateRange) {
  const fields = "campaign_id,campaign_name,ad_id,ad_name,adset_id,adset_name,impressions,clicks,spend,ctr,actions,cost_per_action_type,action_values,purchase_roas";
  const response = await graphRequest<{ data?: GraphInsight[] }>(`${accountPath(accountId)}/insights`, { level, date_preset: period === "custom" ? undefined : period, time_range: rangeParam(period, dateRange), action_attribution_windows: JSON.stringify(["1d_click"]), fields, limit: 100 });
  return response.data ?? [];
}
export type CreativePreview = { creativeId: string; creativeName: string; iframeHtml: string; adFormat: string };

export async function getCreativePreview(accountId: string, adId: string, adFormat = "MOBILE_FEED_STANDARD"): Promise<CreativePreview> {
  const adsResponse = await graphRequest<{ data?: Array<{ id?: string; creative?: { id?: string; name?: string } }> }>(`${accountPath(accountId)}/ads`, {
    fields: "id,creative{id,name}",
    limit: 500,
  });
  const ad = (adsResponse.data ?? []).find(item => String(item.id ?? "") === adId);
  const creativeId = ad?.creative?.id;
  if (!creativeId) throw new Error("A Meta não retornou o criativo associado a este anúncio.");

  const previewResponse = await graphRequest<{ data?: Array<{ body?: string }> }>(`${creativeId}/previews`, { ad_format: adFormat });
  const iframeHtml = previewResponse.data?.[0]?.body;
  if (!iframeHtml) throw new Error("A Meta não retornou o player de prévia para este criativo.");
  return { creativeId, creativeName: ad?.creative?.name ?? "Criativo sem nome", iframeHtml, adFormat };
}

async function graphTrend(accountId: string, period: Period, dateRange?: DateRange) {
  try {
    const response = await graphRequest<{ data?: GraphInsight[] }>(`${accountPath(accountId)}/insights`, { level: "account", time_increment: 1, date_preset: period === "custom" ? undefined : period, time_range: rangeParam(period, dateRange), fields: "date_start,impressions,clicks,spend", limit: 100 });
    return (response.data ?? []).map(row => ({ label: String(row.date_start ?? "Dia"), amountSpent: parseNumber(row.spend), allClicks: parseNumber(row.clicks), impressions: parseNumber(row.impressions) }));
  } catch { return fallbackTrend; }
}

async function loadLiveAccounts() {
  const response = await graphRequest<{ data?: GraphAccount[] }>("me/adaccounts", { fields: "id,name,account_status,currency,business_name", limit: 100 });
  const list: MetaAccount[] = (response.data ?? []).map(account => ({ id: accountPath(account.id), name: account.name ?? account.id, business: account.business_name, currency: account.currency ?? "BRL", status: (account.account_status === 1 ? "active" : account.account_status ? "attention" : "paused") as MetaAccount["status"], hasData: true, source: "meta_graph_api" as const }));
  runtime.accounts = list;
  runtime.lastSyncAt = new Date().toISOString(); runtime.lastError = null;
  return list;
}

export async function listAccounts() {
  if (!(await getStoredMetaAccessToken())) return snapshotAccounts;
  try { return await loadLiveAccounts(); } catch (error) { runtime.lastError = error instanceof Error ? error.message : "Erro ao listar contas"; return runtime.accounts ?? snapshotAccounts; }
}

async function liveDashboard(account: MetaAccount, period: Period, dateRange?: DateRange): Promise<DashboardSnapshot> {
  const [campaignRows, adRows, trend] = await Promise.all([graphInsights(account.id, "campaign", period, dateRange), graphInsights(account.id, "ad", period, dateRange), graphTrend(account.id, period, dateRange)]);
  const campaignsLive = campaignRows.map(row => mapMetric(row, "campaign") as MetaCampaign);
  const adsLive = adRows.map(row => mapMetric(row, "ad") as MetaAd);
  const timestamp = new Date().toISOString(); runtime.lastSyncAt = timestamp; runtime.lastError = null;
  const snapshot: DashboardSnapshot = { accountId: account.id, accountName: account.name, currency: account.currency, period, periodLabel: rangeLabel(period, dateRange), dateRange, partial: true, source: "meta_graph_api", connection: "live", connectionMessage: "Conectado à Meta Graph API", hasData: campaignsLive.length > 0 || adsLive.length > 0, lastSyncedAt: timestamp, lastWebhookAt: runtime.lastWebhookAt, webhookConfigured: Boolean(ENV.metaWebhookVerifyToken), campaigns: campaignsLive, ads: adsLive, trend };
  runtime.snapshots.set(`${account.id}:${periodKey(period, dateRange)}`, snapshot); return snapshot;
}

export function aggregateSnapshots(snapshots: DashboardSnapshot[], period: Period, dateRange?: DateRange, accountName = "Todas as contas"): DashboardSnapshot {
  const campaignMap = new Map<string, MetaCampaign>();
  const adMap = new Map<string, MetaAd>();
  const trendMap = new Map<string, { label: string; amountSpent: number; allClicks: number; impressions: number }>();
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
        campaignMap.set(key, { ...current, impressions, allClicks: clicks, amountSpent: spend, ctr: impressions ? clicks / impressions * 100 : 0, results, formLeads, conversations, costPerResult: results ? spend / results : null, roas: current.roas !== null && item.roas !== null ? (current.roas ?? 0) + (item.roas ?? 0) : null });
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
        adMap.set(key, { ...current, impressions, allClicks: clicks, amountSpent: spend, ctr: impressions ? clicks / impressions * 100 : 0, results, formLeads, conversations, costPerResult: results ? spend / results : null, roas: current.roas !== null && item.roas !== null ? (current.roas ?? 0) + (item.roas ?? 0) : null });
      }
    }
    for (const point of snapshot.trend) {
      const current = trendMap.get(point.label);
      if (current) { current.amountSpent += point.amountSpent; current.allClicks += point.allClicks; current.impressions += point.impressions; }
      else trendMap.set(point.label, { ...point });
    }
  }
  const latest = snapshots.map(item => item.lastSyncedAt).filter(Boolean).sort().at(-1) ?? null;
  const live = snapshots.some(item => item.source === "meta_graph_api");
  const hasData = snapshots.some(item => item.hasData);
  return { accountId: "__all__", accountName, currency: "BRL", period, periodLabel: rangeLabel(period, dateRange), dateRange, partial: true, source: live ? "meta_graph_api" : "snapshot", connection: live ? "live" : "snapshot", connectionMessage: live ? "Conectado à Meta Graph API" : "Snapshot local", hasData, lastSyncedAt: latest, lastWebhookAt: runtime.lastWebhookAt, webhookConfigured: Boolean(ENV.metaWebhookVerifyToken), campaigns: Array.from(campaignMap.values()), ads: Array.from(adMap.values()), trend: Array.from(trendMap.values()) };
}

export async function getAllDashboards(period: Period, dateRange?: DateRange, forceRefresh = false) {
  if (period === "custom" && !validateDateRange(dateRange)) throw new Error("Informe um intervalo personalizado válido.");
  const available = await listAccounts();
  const snapshots: DashboardSnapshot[] = [];
  for (let index = 0; index < available.length; index += 6) {
    const batch = available.slice(index, index + 6);
    snapshots.push(...await Promise.all(batch.map(account => getDashboard(account.id, period, forceRefresh, dateRange))));
  }
  return aggregateSnapshots(snapshots, period, dateRange);
}

export async function getDashboard(accountId: string, period: Period, forceRefresh = false, dateRange?: DateRange): Promise<DashboardSnapshot> {
  if (period === "custom" && !validateDateRange(dateRange)) throw new Error("Informe um intervalo personalizado válido.");
  const account = (runtime.accounts ?? snapshotAccounts).find(item => item.id === accountId) ?? snapshotAccounts.find(item => item.id === accountId) ?? snapshotAccounts[0];
  if (await getStoredMetaAccessToken()) {
    const cached = runtime.snapshots.get(`${account.id}:${periodKey(period, dateRange)}`);
    if (!forceRefresh && cached) return { ...cached, lastWebhookAt: runtime.lastWebhookAt };
    try { return await liveDashboard(account, period, dateRange); } catch (error) { runtime.lastError = error instanceof Error ? error.message : "Erro na Meta Graph API"; }
  }
  const hasData = account.id === snapshotAccounts[0].id;
  const fallbackPeriod: Exclude<Period, "custom"> = period === "custom" ? "last_30d" : period;
  const snapshot: DashboardSnapshot = { accountId: account.id, accountName: account.name, currency: account.currency, period, periodLabel: rangeLabel(period, dateRange), dateRange, partial: true, source: "snapshot", connection: runtime.lastError ? "error" : "snapshot", connectionMessage: (await getStoredMetaAccessToken()) ? `Falha na Meta Graph API: ${runtime.lastError}` : "Snapshot local — configure META_ACCESS_TOKEN para dados live", hasData, lastSyncedAt: runtime.lastSyncAt, lastWebhookAt: runtime.lastWebhookAt, webhookConfigured: Boolean(ENV.metaWebhookVerifyToken), campaigns: hasData ? campaignsByPeriod[fallbackPeriod] : [], ads: hasData && fallbackPeriod === "last_30d" ? snapshotAds : [], trend: hasData ? fallbackTrend : [] };
  runtime.snapshots.set(`${account.id}:${periodKey(period, dateRange)}`, snapshot); return snapshot;
}

export async function syncAccount(accountId: string, period: Period, dateRange?: DateRange) { if (await getStoredMetaAccessToken()) await listAccounts(); return getDashboard(accountId, period, true, dateRange); }
export function markWebhookReceived() { runtime.lastWebhookAt = new Date().toISOString(); runtime.snapshots.clear(); }
export function getMetaWebhookVerifyToken() { return ENV.metaWebhookVerifyToken; }
export async function getConnectionStatus() { const configured = Boolean(await getStoredMetaAccessToken()); return { configured, state: runtime.lastError ? "error" as const : configured ? "live" as const : "snapshot" as const, lastSyncedAt: runtime.lastSyncAt, lastWebhookAt: runtime.lastWebhookAt, lastError: runtime.lastError, webhookConfigured: Boolean(ENV.metaWebhookVerifyToken) }; }

export async function generateAiSummary(snapshot: DashboardSnapshot) {
  if (!snapshot.hasData) return "Não há dados disponíveis para esta conta e período. Selecione um período sincronizado ou atualize a conexão com o Meta Ads.";
  const totalSpend = snapshot.campaigns.reduce((sum, item) => sum + item.amountSpent, 0); const totalImpressions = snapshot.campaigns.reduce((sum, item) => sum + item.impressions, 0); const totalClicks = snapshot.campaigns.reduce((sum, item) => sum + item.allClicks, 0);
  const prompt = `Resuma em português simples o desempenho desta conta Meta Ads. Não invente métricas. Dados: conta=${snapshot.accountName}; período=${snapshot.periodLabel}; Amount spent=${totalSpend.toFixed(2)} BRL; Impressions=${totalImpressions}; Clicks (all)=${totalClicks}; campanhas=${JSON.stringify(snapshot.campaigns)}. Entregue 2 parágrafos curtos e 3 recomendações em bullets.`;
  try { const catalog = await listLLMModels(); const model = catalog.data?.find(item => item.id === "gpt-5-mini")?.id ?? catalog.data?.[0]?.id; const response = await invokeLLM({ model, messages: [{ role: "system", content: "Você é um analista de mídia responsável por explicar dados sem inventar métricas." }, { role: "user", content: prompt }] }); const content = response.choices?.[0]?.message?.content; return typeof content === "string" ? content : "O modelo não retornou um resumo nesta tentativa."; } catch { const best = [...snapshot.campaigns].sort((a, b) => b.ctr - a.ctr)[0]; return `A conta investiu ${totalSpend.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} e gerou ${totalImpressions.toLocaleString("pt-BR")} Impressions. O melhor sinal de eficiência veio de ${best.shortName}, com CTR (all) de ${best.ctr.toFixed(2).replace(".", ",")}%.\n\nResultados, Custo por Resultado e ROAS não foram retornados pelo Meta nesta consulta.`; }
}
