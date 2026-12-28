import { invokeFunction } from "@/lib/invokeFunction";

export type Period = "last_7d" | "last_30d" | "last_90d" | "this_month" | "custom";
export type DateRange = { since: string; until: string };

export type Account = {
  id: string;
  name: string;
  business?: string;
  status: "active" | "paused" | "attention";
  hasData: boolean;
  source?: "snapshot" | "meta_graph_api";
  currency?: string;
};

export type CampaignMetric = {
  id?: string;
  name: string;
  shortName: string;
  impressions: number;
  allClicks: number;
  amountSpent: number;
  ctr: number;
  status: "active" | "paused";
  results?: number | null;
  formLeads?: number | null;
  conversations?: number | null;
  costPerResult?: number | null;
  roas?: number | null;
};

export type AdMetric = CampaignMetric & {
  adset: string;
  adsetId?: string;
  confidence: "strong" | "medium" | "small";
  campaignName?: string;
  previewUrl?: string;
};

export type DashboardSnapshot = {
  accountId: string;
  accountName: string;
  currency: string;
  period: Period;
  periodLabel: string;
  dateRange?: DateRange;
  partial: boolean;
  source: "snapshot" | "meta_graph_api";
  connection: "live" | "snapshot" | "error";
  connectionMessage: string;
  hasData: boolean;
  lastSyncedAt: string | null;
  lastWebhookAt: string | null;
  webhookConfigured: boolean;
  campaigns: CampaignMetric[];
  ads: AdMetric[];
  trend: Array<{ label: string; amountSpent: number; allClicks: number; impressions: number }>;
};

export type ConnectionStatus = {
  configured: boolean;
  state: "live" | "snapshot" | "error";
  lastSyncedAt: string | null;
  lastWebhookAt: string | null;
  lastError: string | null;
  webhookConfigured: boolean;
};

export type AiSummary = { text: string; generatedAt: string; source: string };

export type CreativePreview = { creativeId: string; creativeName: string; iframeHtml: string; adFormat: string };

export type DashboardInput = {
  accountId: string;
  period: Period;
  dateRange: DateRange | null;
};

// Chama a Edge Function `meta-api`. Mesmo padrão de erro usado na página Leads.
function invokeMeta<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  return invokeFunction<T>("meta-api", { action, ...payload });
}

export const metaApi = {
  accounts: () => invokeMeta<{ accounts: Account[] }>("accounts").then(result => result.accounts),
  status: () => invokeMeta<ConnectionStatus>("status"),
  dashboard: (input: DashboardInput) => invokeMeta<DashboardSnapshot>("dashboard", input),
  sync: (input: DashboardInput) => invokeMeta<DashboardSnapshot>("sync", input),
  aiSummary: (input: DashboardInput) => invokeMeta<AiSummary>("aiSummary", input),
  creativePreview: (input: { accountId: string; adId: string; adFormat?: string }) => invokeMeta<CreativePreview>("creativePreview", input),
  /** Prévia do criativo resolvida direto pelo id do anúncio (usada no histórico do lead). */
  creativePreviewByAd: (input: { adId: string; adFormat?: string }) => invokeMeta<CreativePreview>("creativePreviewByAd", input),
};
