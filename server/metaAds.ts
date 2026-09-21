import { invokeLLM, listLLMModels } from "./_core/llm";

export type Period = "last_7d" | "last_30d" | "last_90d" | "this_month";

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
  impressions: number;
  allClicks: number;
  amountSpent: number;
  ctr: number;
  status: "active" | "paused";
  results: number | null;
  costPerResult: number | null;
  roas: number | null;
};

export type MetaAd = MetaCampaign & { adset: string; confidence: "strong" | "medium" | "small" };

export type DashboardSnapshot = {
  accountId: string;
  accountName: string;
  currency: string;
  period: Period;
  periodLabel: string;
  partial: boolean;
  source: "snapshot" | "meta_graph_api";
  hasData: boolean;
  campaigns: MetaCampaign[];
  ads: MetaAd[];
  trend: Array<{ label: string; amountSpent: number; allClicks: number; impressions: number }>;
};

const accounts: MetaAccount[] = [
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

const campaignsByPeriod: Record<Period, MetaCampaign[]> = {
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

const ads: MetaAd[] = [
  { ...campaigns[0], name: "[ADS 04]", shortName: "ADS 04", adset: "[EUA] · Remarketing", impressions: 10514, allClicks: 224, amountSpent: 1147.61, ctr: 2.130493, confidence: "strong" },
  { ...campaigns[1], name: "[AD 01] [Caterpillar 416]", shortName: "Caterpillar 416", adset: "[EUA] · Máquina", impressions: 49036, allClicks: 1190, amountSpent: 2944.13, ctr: 2.426788, confidence: "strong" },
  { ...campaigns[1], name: "[AD 08] [Retroescavadeira Case 580N]", shortName: "Case 580N", adset: "[EUA] · Máquina", impressions: 1079, allClicks: 42, amountSpent: 54.36, ctr: 3.892493, confidence: "medium" },
  { ...campaigns[3], name: "[AD 05] [Escavadeira Volvo EC140DL]", shortName: "EC140DL", adset: "[EUROPA] · Inglaterra", impressions: 134, allClicks: 7, amountSpent: 5.34, ctr: 5.223881, confidence: "small" },
  { ...campaigns[2], name: "[AD 05] · Instagram", shortName: "AD 05 · IG", adset: "[ASIA] · Instagram", impressions: 165882, allClicks: 2908, amountSpent: 182.08, ctr: 1.753053, confidence: "strong" },
];

const trend = [300.15, 195.99, 171.25, 204.5, 245.84, 251.03, 243.4, 325.38, 423.32, 410.43, 304.01, 329.64, 385.96, 439.66, 352.22, 397.34, 401.26, 413.25, 364.16, 359.93, 354.8, 392.65, 329.06, 219.34].map((amountSpent, index) => ({ label: `Janela ${String(index + 1).padStart(2, "0")}`, amountSpent, allClicks: Math.round(amountSpent * 1.75), impressions: Math.round(amountSpent * 145) }));

const labels: Record<Period, string> = { last_7d: "Últimos 7 dias", last_30d: "Últimos 30 dias", last_90d: "Últimos 90 dias", this_month: "Este mês" };

export function listAccounts() { return accounts; }

export function getDashboard(accountId: string, period: Period): DashboardSnapshot {
  const account = accounts.find(item => item.id === accountId) ?? accounts[0];
  const hasData = account.id === accounts[0].id;
  return { accountId: account.id, accountName: account.name, currency: account.currency, period, periodLabel: labels[period], partial: true, source: account.source, hasData, campaigns: hasData ? campaignsByPeriod[period] : [], ads: hasData && period === "last_30d" ? ads : [], trend: hasData ? trend : [] };
}

export async function syncAccount(accountId: string, period: Period) {
  // In production, add META_ACCESS_TOKEN and replace this adapter with a Graph API request.
  // The connector used by the agent is not exposed to the website runtime.
  return getDashboard(accountId, period);
}

export async function generateAiSummary(snapshot: DashboardSnapshot) {
  if (!snapshot.hasData) return "Não há dados disponíveis para esta conta e período. Selecione um período sincronizado ou atualize a conexão com o Meta Ads.";
  const totalSpend = snapshot.campaigns.reduce((sum, item) => sum + item.amountSpent, 0);
  const totalImpressions = snapshot.campaigns.reduce((sum, item) => sum + item.impressions, 0);
  const totalClicks = snapshot.campaigns.reduce((sum, item) => sum + item.allClicks, 0);
  const prompt = `Resuma em português simples o desempenho desta conta Meta Ads para um cliente não técnico. Não invente resultados, CPA, ROAS ou conversões; se estiverem ausentes, diga que não foram retornados. Dados: conta=${snapshot.accountName}; período=${snapshot.periodLabel}; Amount spent=${totalSpend.toFixed(2)} BRL; Impressions=${totalImpressions}; Clicks (all)=${totalClicks}; campanhas=${JSON.stringify(snapshot.campaigns.map(item => ({ nome: item.shortName, gasto: item.amountSpent, ctr: item.ctr, resultados: item.results, custoPorResultado: item.costPerResult, roas: item.roas })))}. Entregue 2 parágrafos curtos e 3 recomendações em bullets.`;
  try {
    const catalog = await listLLMModels();
    const model = catalog.data?.find(item => item.id === "gpt-5-mini")?.id ?? catalog.data?.[0]?.id;
    const response = await invokeLLM({ model, messages: [{ role: "system", content: "Você é um analista de mídia responsável por explicar dados sem inventar métricas." }, { role: "user", content: prompt }] });
    const content = response.choices?.[0]?.message?.content;
    return typeof content === "string" ? content : "O modelo não retornou um resumo nesta tentativa.";
  } catch {
    const best = [...snapshot.campaigns].sort((a, b) => b.ctr - a.ctr)[0];
    return `A conta investiu ${totalSpend.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} e gerou ${totalImpressions.toLocaleString("pt-BR")} Impressions. O melhor sinal de eficiência veio de ${best.shortName}, com CTR (all) de ${best.ctr.toFixed(2).replace(".", ",")}%.\n\nResultados, Custo por resultado e ROAS não foram retornados pelo snapshot atual. Priorize validar eventos de conversão e testar criativos antes de redistribuir orçamento.`;
  }
}
