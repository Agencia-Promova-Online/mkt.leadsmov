import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { metaApi, type DashboardInput } from "@/lib/metaApi";
import ShareLinksView from "./ShareLinksView";
import MetaSettingsView from "./MetaSettingsView";
import MetaLeadsView from "./MetaLeadsView";
import LeadsBaseView from "./LeadsBaseView";
import CustomFieldsView from "./CustomFieldsView";
import WebhooksView from "./WebhooksView";
import UsersView from "./UsersView";
import AccountSearchSelect from "@/components/AccountSearchSelect";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ArrowUpDown,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Database,
  Download,
  ExternalLink,
  Loader2,
  Eye,
  Gauge,
  Layers3,
  Link2,
  LogOut,
  Menu,
  MessageCircle,
  MousePointer2,
  PieChart as PieChartIcon,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Target,
  UserCog,
  WalletCards,
  Users,
  Webhook,
  X,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

type View = "overview" | "ads" | "recommendations" | "sharing" | "settings" | "leads" | "leads-base" | "leads-fields" | "webhooks" | "users";
type Period = "last_7d" | "last_30d" | "last_90d" | "this_month" | "custom";
type DateRange = { since: string; until: string };

type Account = {
  id: string;
  name: string;
  business?: string;
  status: "active" | "paused" | "attention";
  hasData: boolean;
  source?: "snapshot" | "meta_graph_api";
};

type CampaignMetric = {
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

type AdMetric = CampaignMetric & {
  adset: string;
  adsetId?: string;
  confidence: "strong" | "medium" | "small";
  results?: number | null;
  costPerResult?: number | null;
  roas?: number | null;
  campaignName?: string;
  previewUrl?: string;
};

const accounts: Account[] = [
  { id: "act_619705543361326", name: "[CA 01] [SUPREMA]", business: "SUPREMA CONSORCIO LTDA", status: "active", hasData: true },
  { id: "act_638681331483144", name: "C.A - Geane Imóveis - Conta Oficial", business: "Geane Sousa Paula", status: "active", hasData: false },
  { id: "act_401282340026234", name: "JOFRAN 01", business: "Jofran Cristiano", status: "active", hasData: false },
  { id: "act_1081014402928647", name: "VG CONSULTORIA", business: "VG REPRESENTACOES", status: "active", hasData: false },
  { id: "act_2236714437124432", name: "[CA 03] [MULTI]", status: "active", hasData: false },
  { id: "act_1700052634495776", name: "[CA 01] [GLEICE]", business: "Gleice Xavier dos Santos de Brito", status: "active", hasData: false },
  { id: "act_852989526340101", name: "Mount Burguer | 02", business: "Mount Burguer", status: "active", hasData: false },
  { id: "act_1922060341764960", name: "Eixo Consórcios", business: "EIXO CONSORCIOS LTDA", status: "active", hasData: false },
];

const campaignMetrics: CampaignMetric[] = [
  { name: "[SEMANA] [MAQUINA] [RMK] [29/04/26]", shortName: "RMK", impressions: 74224, allClicks: 1687, amountSpent: 1744.76, ctr: 2.27285, status: "active" },
  { name: "[SEMANA] [MAQUINA] [15/05/26]", shortName: "MAQUINA", impressions: 101956, allClicks: 2199, amountSpent: 4573.23, ctr: 2.156813, status: "active" },
  { name: "[ON] [IG] [28/07/26]", shortName: "IG", impressions: 969227, allClicks: 8715, amountSpent: 592.78, ctr: 0.89917, status: "active" },
  { name: "[SEMANA] [INGLATERRA] [MAQUINA] [20/08/26]", shortName: "INGLATERRA", impressions: 20167, allClicks: 522, amountSpent: 903.8, ctr: 2.588387, status: "active" },
];

const adMetrics: AdMetric[] = [
  { name: "[AD 05] [Escavadeira Volvo EC140DL]", shortName: "EC140DL", adset: "[EUROPA] · Inglaterra", impressions: 134, allClicks: 7, amountSpent: 5.34, ctr: 5.223881, status: "active", confidence: "small" },
  { name: "[AD 07] [Pá Carregadeira W20]", shortName: "W20", adset: "[EUA] · Máquina", impressions: 68, allClicks: 3, amountSpent: 3.65, ctr: 4.411765, status: "active", confidence: "small" },
  { name: "[AD 08] [Retroescavadeira Case 580N]", shortName: "Case 580N", adset: "[EUA] · Máquina", impressions: 1079, allClicks: 42, amountSpent: 54.36, ctr: 3.892493, status: "active", confidence: "medium" },
  { name: "[AD 01] [Caterpillar 416]", shortName: "Caterpillar 416", adset: "[EUA] · Máquina", impressions: 49036, allClicks: 1190, amountSpent: 2944.13, ctr: 2.426788, status: "active", confidence: "strong" },
  { name: "[ADS 04]", shortName: "ADS 04", adset: "[EUA] · Remarketing", impressions: 10514, allClicks: 224, amountSpent: 1147.61, ctr: 2.130493, status: "active", confidence: "strong" },
  { name: "[AD 05]", shortName: "AD 05 · IG", adset: "[ASIA] · Instagram", impressions: 165882, allClicks: 2908, amountSpent: 182.08, ctr: 1.753053, status: "active", confidence: "strong" },
];

const trendData = [
  { label: "Janela 01", amountSpent: 300.15, allClicks: 500, impressions: 34903 },
  { label: "Janela 02", amountSpent: 195.99, allClicks: 414, impressions: 29392 },
  { label: "Janela 03", amountSpent: 171.25, allClicks: 389, impressions: 31432 },
  { label: "Janela 04", amountSpent: 204.5, allClicks: 632, impressions: 51285 },
  { label: "Janela 05", amountSpent: 245.84, allClicks: 697, impressions: 54120 },
  { label: "Janela 06", amountSpent: 251.03, allClicks: 669, impressions: 61125 },
  { label: "Janela 07", amountSpent: 243.4, allClicks: 530, impressions: 42088 },
  { label: "Janela 08", amountSpent: 325.38, allClicks: 591, impressions: 49334 },
  { label: "Janela 09", amountSpent: 423.32, allClicks: 763, impressions: 64146 },
  { label: "Janela 10", amountSpent: 410.43, allClicks: 678, impressions: 55791 },
  { label: "Janela 11", amountSpent: 304.01, allClicks: 507, impressions: 44135 },
  { label: "Janela 12", amountSpent: 329.64, allClicks: 568, impressions: 57686 },
  { label: "Janela 13", amountSpent: 385.96, allClicks: 622, impressions: 60706 },
  { label: "Janela 14", amountSpent: 439.66, allClicks: 667, impressions: 68517 },
  { label: "Janela 15", amountSpent: 352.22, allClicks: 572, impressions: 55194 },
  { label: "Janela 16", amountSpent: 397.34, allClicks: 678, impressions: 63613 },
  { label: "Janela 17", amountSpent: 401.26, allClicks: 703, impressions: 71928 },
  { label: "Janela 18", amountSpent: 413.25, allClicks: 630, impressions: 63717 },
  { label: "Janela 19", amountSpent: 364.16, allClicks: 438, impressions: 44858 },
  { label: "Janela 20", amountSpent: 359.93, allClicks: 449, impressions: 46731 },
  { label: "Janela 21", amountSpent: 354.8, allClicks: 417, impressions: 37291 },
  { label: "Janela 22", amountSpent: 392.65, allClicks: 368, impressions: 28437 },
  { label: "Janela 23", amountSpent: 329.06, allClicks: 340, impressions: 23361 },
  { label: "Janela 24", amountSpent: 219.34, allClicks: 301, impressions: 25784 },
];

const recommendations = [
  { type: "Implementação", title: "Enviar eventos de compra pelo WhatsApp", text: "A conta pode estar gerando vendas por mensagens, mas os eventos de compra ainda não estão sendo compartilhados para otimização.", evidence: "Recomendação oficial do Meta: MESSAGING_EVENTS", tone: "violet", href: "https://adsmanager.facebook.com/adsmanager/manage/accounts?act=619705543361326" },
  { type: "Criativo", title: "Testar um mix de imagem e vídeo", text: "Duplicar anúncios ativos e alternar o formato pode ampliar a cobertura sem interromper o criativo original.", evidence: "Recomendação oficial do Meta: MIXED_FORMATS", tone: "cyan", href: "https://adsmanager.facebook.com/adsmanager/manage/adsets?act=619705543361326" },
  { type: "Mensuração", title: "Conectar CRM à API de Conversões", text: "Enviar a qualidade dos leads de volta para o Meta ajuda o sistema a priorizar conversas com maior potencial comercial.", evidence: "Recomendação oficial do Meta: CAPI_CRM_SETUP", tone: "amber", href: "https://adsmanager.facebook.com/adsmanager/manage/accounts?act=619705543361326" },
  { type: "Orçamento", title: "Testar aumento gradual nas campanhas estáveis", text: "Há recomendação de orçamento limitado e de escala em campanhas com veiculação estável. Trate a mudança como teste controlado, não como regra permanente.", evidence: "Recomendações oficiais: BUDGET_LIMITED + SCALE_GOOD_CAMPAIGN", tone: "emerald", href: "https://adsmanager.facebook.com/adsmanager/manage/accounts?act=619705543361326" },
];

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ALL_ACCOUNTS_ID = "__all__";

function MetricCard({ label, value, detail, icon: Icon, accent, trend }: { label: string; value: string; detail: string; icon: typeof WalletCards; accent: string; trend?: "up" | "down" }) {
  return (
    <div className={`metric-card group ${accent}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="metric-icon"><Icon size={18} strokeWidth={1.8} /></div>
        {trend && <span className={`trend ${trend === "up" ? "trend-up" : "trend-down"}`}>{trend === "up" ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />} 12,4%</span>}
      </div>
      <p className="eyebrow mt-5">{label}</p>
      <p className="metric-value">{value}</p>
      <p className="metric-detail">{detail}</p>
    </div>
  );
}

function SectionTitle({ eyebrow, title, detail, action }: { eyebrow?: string; title: string; detail?: string; action?: React.ReactNode }) {
  return <div className="flex items-end justify-between gap-4 mb-5"><div>{eyebrow && <p className="section-eyebrow">{eyebrow}</p>}<h2 className="section-title">{title}</h2>{detail && <p className="section-detail">{detail}</p>}</div>{action}</div>;
}

function aggregateAdMetrics(name: string, items: AdMetric[]): CampaignMetric {
  const amountSpent = items.reduce((sum, item) => sum + item.amountSpent, 0);
  const impressions = items.reduce((sum, item) => sum + item.impressions, 0);
  const allClicks = items.reduce((sum, item) => sum + item.allClicks, 0);
  const formValues = items.map(item => item.formLeads ?? item.results).filter((value): value is number => typeof value === "number");
  const conversationValues = items.map(item => item.conversations).filter((value): value is number => typeof value === "number");
  const roasValues = items.map(item => item.roas).filter((value): value is number => typeof value === "number");
  // A Meta retorna null para anúncios sem conversões. O agrupamento deve somar
  // os itens que têm valor e só usar N/A quando nenhum item retornou a métrica.
  const results = formValues.length ? formValues.reduce((sum, value) => sum + value, 0) : null;
  const conversations = conversationValues.length ? conversationValues.reduce((sum, value) => sum + value, 0) : null;
  return {
    name,
    shortName: name.length > 28 ? `${name.slice(0, 25)}…` : name,
    impressions,
    allClicks,
    amountSpent,
    ctr: impressions ? (allClicks / impressions) * 100 : 0,
    status: items.some(item => item.status === "active") ? "active" : "paused",
    results,
    formLeads: results,
    conversations,
    costPerResult: results && results > 0 ? amountSpent / results : null,
    roas: roasValues.length ? roasValues.reduce((sum, value) => sum + value, 0) / roasValues.length : null,
  };
}

function CustomPeriodEmpty({ since, until, onApply }: { since: string; until: string; onApply: () => void }) { return <div className="empty-state custom-empty-state"><div className="empty-orbit"><CalendarDays size={24} /></div><p className="text-base font-semibold text-white">Escolha um intervalo para analisar</p><p className="max-w-md text-center text-sm text-slate-400">Selecione a data inicial e final acima e clique em Aplicar período para atualizar as métricas da conta.</p><button className="button-primary mt-3" disabled={!since || !until || since > until} onClick={onApply}><CheckCircle2 size={15} /> Aplicar período</button></div>; }

function EmptyState({ account, onSync }: { account: Account; onSync: () => void }) {
  return <div className="empty-state"><div className="empty-orbit"><CircleDot size={24} /></div><p className="text-base font-semibold text-white">Data not available para esta conta</p><p className="max-w-md text-center text-sm text-slate-400">A conta {account.name} está conectada, mas não retornou insights para o período selecionado. Tente outro período ou sincronize novamente.</p><button className="button-secondary mt-3" onClick={onSync}><RefreshCw size={15} /> Sincronizar novamente</button></div>;
}

export default function Home() {
  const { user, logout } = useAuth();
  const [activeView, setActiveView] = useState<View>("overview");
  const [selectedAccountId, setSelectedAccountId] = useState(ALL_ACCOUNTS_ID);
  const [period, setPeriod] = useState<Period>("last_30d");
  const [customSince, setCustomSince] = useState("");
  const [customUntil, setCustomUntil] = useState("");
  const [appliedCustomRange, setAppliedCustomRange] = useState<DateRange | null>(null);
  const [search, setSearch] = useState("");
  const [adSort, setAdSort] = useState<{ key: "name" | "campaignName" | "adset" | "status" | "amountSpent" | "impressions" | "allClicks" | "ctr" | "results" | "roas"; direction: "asc" | "desc" }>({ key: "ctr", direction: "desc" });
  const [adColumnFilter, setAdColumnFilter] = useState<"name" | "campaignName" | "adset" | "status" | null>(null);
  const [adFilterText, setAdFilterText] = useState("");
  const [expandedCampaigns, setExpandedCampaigns] = useState<Set<string>>(new Set());
  const [expandedAdsets, setExpandedAdsets] = useState<Set<string>>(new Set());
  const adsScrollDrag = useRef<{ active: boolean; startX: number; scrollLeft: number }>({ active: false, startX: 0, scrollLeft: 0 });
  const [previewAd, setPreviewAd] = useState<{ id: string; name: string; previewUrl?: string } | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [clientLogo, setClientLogo] = useState<string | null>(null);
  const [costMetricMode, setCostMetricMode] = useState<"results" | "conversations">("results");
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const accountQuery = useQuery({ queryKey: ["meta", "accounts"], queryFn: metaApi.accounts, refetchInterval: 300000 });
  const statusQuery = useQuery({ queryKey: ["meta", "status"], queryFn: metaApi.status, refetchInterval: 30000 });
  const availableAccounts = accountQuery.data?.length ? accountQuery.data : accounts;
  const accountOptions = useMemo(() => [{ id: ALL_ACCOUNTS_ID, name: "Todas as contas", business: "Agregado da operação", status: "active" as const, hasData: true }, ...availableAccounts], [availableAccounts]);
  const selectedAccount = accountOptions.find(account => account.id === selectedAccountId) ?? accountOptions[0];
  const dateRangeInput = useMemo(() => period === "custom" && appliedCustomRange ? appliedCustomRange : null, [period, appliedCustomRange]);
  const customPending = period === "custom" && !appliedCustomRange;
  // Barra de controles (conta/período/exportação) só nas telas de dados.
  const showControlBar = !["settings", "sharing", "leads", "leads-base", "leads-fields", "webhooks", "users"].includes(activeView);
  // Recolhível apenas em "Visão geral" e "Campanhas", para liberar espaço de análise.
  const canCollapseControls = activeView === "overview" || activeView === "ads";
  const hideControls = canCollapseControls && controlsCollapsed;
  const dashboardInput = useMemo<DashboardInput>(() => ({ accountId: selectedAccount.id, period, dateRange: dateRangeInput }), [selectedAccount.id, period, dateRangeInput]);
  const dashboardQuery = useQuery({ queryKey: ["meta", "dashboard", dashboardInput], queryFn: () => metaApi.dashboard(dashboardInput), enabled: !customPending, refetchInterval: 300000, refetchOnWindowFocus: true });
  const aiSummaryQuery = useQuery({ queryKey: ["meta", "aiSummary", dashboardInput], queryFn: () => metaApi.aiSummary(dashboardInput), enabled: activeView === "recommendations" && !customPending && Boolean(dashboardQuery.data?.hasData) });
  const syncMutation = useMutation({ mutationFn: (input: DashboardInput) => metaApi.sync(input), onSuccess: () => { dashboardQuery.refetch(); accountQuery.refetch(); statusQuery.refetch(); aiSummaryQuery.refetch(); toast.success("Sincronização concluída", { description: `${selectedAccount.name} · ${periodLabel}` }); }, onError: () => toast.error("Não foi possível sincronizar esta conta agora.") });
  useEffect(() => { if (statusQuery.data?.lastWebhookAt) { dashboardQuery.refetch(); } }, [statusQuery.data?.lastWebhookAt]);
  // Retorno do OAuth de Leads Ads: abre a aba de Leads para o MetaLeadsView
  // concluir a sincronização, exibir o resultado e limpar a query string.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("meta_oauth")) setActiveView("leads");
    // Retorno da página independente de histórico do lead: reabre a Base de leads.
    if (params.get("view") === "leads-base") setActiveView("leads-base");
  }, []);
  useEffect(() => { if (accountQuery.data?.length && selectedAccountId !== ALL_ACCOUNTS_ID && !accountQuery.data.some(account => account.id === selectedAccountId)) setSelectedAccountId(accountQuery.data[0].id); }, [accountQuery.data, selectedAccountId]);
  // Conexão Meta: só é "live" quando o token consegue consultar a Graph API.
  // Enquanto o status não carregou, mantém otimista (verde) para evitar flash.
  const metaLive = statusQuery.data ? statusQuery.data.state === "live" : true;
  const snapshot = dashboardQuery.data;
  const activeCampaigns = snapshot?.campaigns?.length ? snapshot.campaigns : campaignMetrics;
  const activeAds = snapshot?.ads ?? (snapshot ? [] : adMetrics);
  const activeTrend = snapshot?.trend?.length ? snapshot.trend : trendData;
  const hasData = !customPending && (snapshot?.hasData ?? selectedAccount.hasData);
  const filteredCampaigns = useMemo(() => activeCampaigns.filter(item => item.name.toLowerCase().includes(search.toLowerCase())), [activeCampaigns, search]);
  const totalAmountSpent = activeCampaigns.reduce((sum, item) => sum + item.amountSpent, 0);
  const totalImpressions = activeCampaigns.reduce((sum, item) => sum + item.impressions, 0);
  const totalAllClicks = activeCampaigns.reduce((sum, item) => sum + item.allClicks, 0);
  const hasResults = activeCampaigns.some(item => item.results !== null && item.results !== undefined);
  const totalResults = hasResults ? activeCampaigns.reduce((sum, item) => sum + (item.results ?? 0), 0) : null;
  const hasFormLeads = activeCampaigns.some(item => item.formLeads !== null && item.formLeads !== undefined);
  const totalFormLeads = hasFormLeads ? activeCampaigns.reduce((sum, item) => sum + (item.formLeads ?? 0), 0) : null;
  const hasConversations = activeCampaigns.some(item => item.conversations !== null && item.conversations !== undefined);
  const totalConversations = hasConversations ? activeCampaigns.reduce((sum, item) => sum + (item.conversations ?? 0), 0) : null;
  const selectedCostDenominator = costMetricMode === "results" ? totalFormLeads : totalConversations;
  const selectedCostValue = selectedCostDenominator && selectedCostDenominator > 0 ? totalAmountSpent / selectedCostDenominator : null;
  const selectedCostLabel = costMetricMode === "results" ? "Resultados" : "Conversas iniciadas";
  const selectedCostDetail = costMetricMode === "results" ? "custo por conversão de formulário" : "custo por conversa iniciada";
  const roasValues = activeCampaigns.map(item => item.roas).filter((value): value is number => typeof value === "number");
  const blendedRoas = roasValues.length ? roasValues.reduce((sum, value) => sum + value, 0) / roasValues.length : null;
  const blendedCtr = totalImpressions ? (totalAllClicks / totalImpressions) * 100 : 0;
  const distribution = activeCampaigns.map(item => ({ name: item.shortName, value: item.amountSpent }));
  const periodLabel = snapshot?.periodLabel ?? (period === "last_7d" ? "Últimos 7 dias" : period === "last_90d" ? "Últimos 90 dias" : period === "this_month" ? "Este mês" : period === "custom" && customSince && customUntil ? `${customSince.split("-").reverse().join("/")} – ${customUntil.split("-").reverse().join("/")}` : period === "custom" ? "Período personalizado" : "Últimos 30 dias");
  const metricText = (value: number | null | undefined, formatter: (value: number) => string) => value === null || value === undefined ? "N/A" : formatter(value);
  const handleAdsPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest("button, input, a, select, textarea")) return;
    adsScrollDrag.current = { active: true, startX: event.clientX, scrollLeft: event.currentTarget.scrollLeft };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const handleAdsPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!adsScrollDrag.current.active) return;
    event.currentTarget.scrollLeft = adsScrollDrag.current.scrollLeft - (event.clientX - adsScrollDrag.current.startX);
  };
  const stopAdsPointerDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    adsScrollDrag.current.active = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const creativePreviewQuery = useQuery({
    queryKey: ["meta", "preview", selectedAccountId, previewAd?.id],
    queryFn: () => metaApi.creativePreview({ accountId: selectedAccountId, adId: previewAd?.id ?? "", adFormat: "MOBILE_FEED_STANDARD" }),
    enabled: Boolean(previewAd?.id) && selectedAccountId !== ALL_ACCOUNTS_ID,
    retry: false,
  });
  const openCreativePreview = (item: AdMetric) => {
    if (!item.id || selectedAccountId === ALL_ACCOUNTS_ID) {
      toast.info("Selecione uma conta específica para abrir a prévia do criativo.");
      return;
    }
    setPreviewAd({ id: item.id, name: item.name, previewUrl: item.previewUrl });
  };
  const openCreativePreviewInNewTab = () => {
    const iframeHtml = creativePreviewQuery.data?.iframeHtml;
    if (!iframeHtml) return;
    const previewWindow = window.open("", "_blank");
    if (!previewWindow) {
      toast.warning("O navegador bloqueou a nova guia. Permita pop-ups para abrir o preview.");
      return;
    }
    previewWindow.opener = null;
    previewWindow.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Preview · ${previewAd?.name ?? "Criativo"}</title><style>html,body{margin:0;min-height:100%;background:#070e1a;color:#e8eef8;font-family:Arial,sans-serif}body{display:grid;place-items:center;padding:28px;box-sizing:border-box}.preview{width:min(420px,100%);min-height:420px;overflow:hidden;border-radius:14px;background:#fff;box-shadow:0 24px 70px rgba(0,0,0,.45)}</style></head><body><main class="preview">${iframeHtml}</main></body></html>`);
    previewWindow.document.close();
  };
  const displayedAds = useMemo(() => {
    const query = search.trim().toLowerCase();
    const columnQuery = adFilterText.trim().toLowerCase();
    const filtered = activeAds.filter(item => {
      const campaignName = item.campaignName ?? "Campanha não informada";
      const matchesSearch = !query || [item.name, item.shortName, item.adset, campaignName].some(value => value.toLowerCase().includes(query));
      const columnValue = adColumnFilter === "name" ? item.name : adColumnFilter === "campaignName" ? campaignName : adColumnFilter === "adset" ? item.adset : adColumnFilter === "status" ? item.status : "";
      return matchesSearch && (!adColumnFilter || !columnQuery || columnValue.toLowerCase().includes(columnQuery));
    });
    return [...filtered].sort((a, b) => {
      const key = adSort.key;
      const av = key === "campaignName" ? (a.campaignName ?? "") : key === "results" ? (a.results ?? -1) : key === "roas" ? (a.roas ?? -1) : a[key];
      const bv = key === "campaignName" ? (b.campaignName ?? "") : key === "results" ? (b.results ?? -1) : key === "roas" ? (b.roas ?? -1) : b[key];
      const comparison = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv), "pt-BR");
      return adSort.direction === "asc" ? comparison : -comparison;
    });
  }, [activeAds, search, adColumnFilter, adFilterText, adSort]);
  const adHierarchy = useMemo(() => {
    const campaignsMap = new Map<string, Map<string, AdMetric[]>>();
    displayedAds.forEach(item => {
      const campaignName = item.campaignName ?? "Campanha não informada";
      const campaign = campaignsMap.get(campaignName) ?? new Map<string, AdMetric[]>();
      const adset = campaign.get(item.adset) ?? [];
      campaign.set(item.adset, [...adset, item]);
      campaignsMap.set(campaignName, campaign);
    });
    return Array.from(campaignsMap.entries()).map(([campaignName, adsets]) => ({
      campaignName,
      campaign: aggregateAdMetrics(campaignName, Array.from(adsets.values()).flat()),
      adsets: Array.from(adsets.entries()).map(([adsetName, ads]) => ({ adsetName, adset: aggregateAdMetrics(adsetName, ads), ads })),
    }));
  }, [displayedAds]);
  const toggleCampaign = (campaignName: string) => setExpandedCampaigns(current => {
    const next = new Set(current);
    if (next.has(campaignName)) next.delete(campaignName); else next.add(campaignName);
    return next;
  });
  const toggleAdset = (key: string) => setExpandedAdsets(current => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const expandAllHierarchy = () => {
    setExpandedCampaigns(new Set(adHierarchy.map(item => item.campaignName)));
    setExpandedAdsets(new Set(adHierarchy.flatMap(item => item.adsets.map(adset => `${item.campaignName}::${adset.adsetName}`))));
  };
  const collapseAllHierarchy = () => { setExpandedCampaigns(new Set()); setExpandedAdsets(new Set()); };
  const toggleAdColumn = (key: typeof adSort.key, filterable?: typeof adColumnFilter) => {
    setAdSort(current => current.key === key ? { key, direction: current.direction === "asc" ? "desc" : "asc" } : { key, direction: "desc" });
    if (filterable) setAdColumnFilter(current => current === filterable ? null : filterable);
  };
  const adSortIcon = (key: typeof adSort.key) => <ArrowUpDown size={12} className={adSort.key === key ? "table-sort-active" : ""} />;

  function downloadReport() {
    if (!hasData) {
      toast.warning("Não há dados disponíveis para exportar nesta conta.");
      return;
    }
    const rows = [
      ["Meta Ads Command Center", ""],
      ["Conta", selectedAccount.name],
      ["Período", periodLabel],
      ["Métrica", "Valor"],
      ["Amount spent", money.format(totalAmountSpent)],
      ["Impressions", integer.format(totalImpressions)],
      ["Clicks (all)", integer.format(totalAllClicks)],
      ["CTR (all)", `${percent.format(blendedCtr)}%`],
      ["", ""],
      ["Campanha", "Amount spent", "Impressions", "Clicks (all)", "CTR (all)", "Resultados", "Conversas iniciadas", "Custo por Resultado", "ROAS"],
      ...activeCampaigns.map(item => [item.name, money.format(item.amountSpent), integer.format(item.impressions), integer.format(item.allClicks), `${percent.format(item.ctr)}%`, metricText(item.results, integer.format), metricText(item.conversations, integer.format), metricText(item.costPerResult, money.format), metricText(item.roas, value => `${value.toFixed(2)}x`)]),
    ];
    const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `meta-ads-${selectedAccount.name.replaceAll(/[^a-z0-9]+/gi, "-").toLowerCase()}-${period}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Relatório CSV baixado.");
  }

  function syncData() {
    if (customPending) { toast.info("Aplique o período personalizado antes de sincronizar."); return; }
    syncMutation.mutate({ ...dashboardInput });
  }
  function changePeriod(next: Period) { setPeriod(next); if (next !== "custom") setAppliedCustomRange(null); }
  function applyCustomPeriod() { if (!customSince || !customUntil) { toast.warning("Informe a data inicial e a data final."); return; } if (customSince > customUntil) { toast.warning("A data inicial deve ser anterior à final."); return; } setAppliedCustomRange({ since: customSince, until: customUntil }); toast.success("Período aplicado", { description: `${customSince.split("-").reverse().join("/")} – ${customUntil.split("-").reverse().join("/")}` }); }

  function handleLogoUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setClientLogo(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  }

  function downloadPdf() {
    if (!hasData) { toast.warning("Não há dados disponíveis para exportar nesta conta."); return; }
    const logo = clientLogo ? `<img src="${clientLogo}" style="max-height:58px;max-width:220px;object-fit:contain;margin-bottom:16px" />` : `<div style="font-size:20px;font-weight:700;margin-bottom:18px;color:#111827">Meta Ads Command Center</div>`;
    const rows = activeCampaigns.map(item => `<tr><td>${item.name}</td><td>${money.format(item.amountSpent)}</td><td>${integer.format(item.impressions)}</td><td>${integer.format(item.allClicks)}</td><td>${percent.format(item.ctr)}%</td><td>${metricText(item.results, integer.format)}</td><td>${metricText(item.conversations, integer.format)}</td><td>${metricText(item.costPerResult, money.format)}</td></tr>`).join("");
    const printWindow = window.open("", "_blank", "width=1100,height=800");
    if (!printWindow) { toast.error("Permita pop-ups para gerar o PDF."); return; }
    printWindow.document.write(`<html><head><title>Relatório Meta Ads · ${selectedAccount.name}</title><style>body{font-family:Arial,sans-serif;color:#111827;padding:36px}h1{font-size:28px;margin:0 0 5px}p{color:#64748b;font-size:12px}.meta{display:flex;gap:28px;margin:22px 0}.kpi{padding:13px 16px;background:#f1f5f9;border-radius:10px}.kpi b{display:block;font-size:18px;color:#111827;margin-top:4px}table{width:100%;border-collapse:collapse;margin-top:24px;font-size:10px}th{text-align:left;background:#0f172a;color:white;padding:10px}td{border-bottom:1px solid #e2e8f0;padding:10px}small{color:#64748b}</style></head><body>${logo}<h1>Relatório de performance</h1><p>${selectedAccount.name} · ${periodLabel} · ${snapshot?.partial ? "Dados parciais e sujeitos a alteração" : ""}</p><div class="meta"><div class="kpi">Amount spent<b>${money.format(totalAmountSpent)}</b></div><div class="kpi">Impressions<b>${integer.format(totalImpressions)}</b></div><div class="kpi">Clicks (all)<b>${integer.format(totalAllClicks)}</b></div><div class="kpi">Resultados<b>${metricText(totalResults, integer.format)}</b></div><div class="kpi">Conversas iniciadas<b>${metricText(totalConversations, integer.format)}</b></div></div><table><thead><tr><th>Campanha</th><th>Amount spent</th><th>Impressions</th><th>Clicks (all)</th><th>CTR (all)</th><th>Resultados</th><th>Conversas iniciadas</th><th>Custo por Resultado</th></tr></thead><tbody>${rows}</tbody></table><p style="margin-top:30px">Gerado pelo Meta Ads Command Center · Métricas não retornadas pela API aparecem como N/A.</p></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    toast.success("Relatório pronto para salvar em PDF.");
  }

  // Iniciais exibidas no avatar do usuário na sidebar (nome ou e-mail).
  const userInitials = (() => {
    const source = (user?.name ?? user?.email ?? "").trim();
    if (!source) return "?";
    const parts = source.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return source.slice(0, 2).toUpperCase();
  })();

  async function handleLogout() {
    await logout();
    window.location.href = "/login";
  }

  return <div className="app-shell">
    <aside className={`app-sidebar ${mobileMenu ? "mobile-open" : ""}`}>
      <div className="brand-lockup"><div className="brand-mark"><Zap size={18} fill="currentColor" /></div><div className="brand-text"><p className="brand-name">command<span>center</span></p><p className="brand-subtitle">META ADS INTELLIGENCE</p></div><button className="mobile-close" onClick={() => setMobileMenu(false)}><X size={18} /></button></div>
      <div className="sidebar-rule" />
      <div className="sidebar-scroll">
      <p className="nav-label">Workspace</p>
      <nav className="nav-stack">
        <button className={`nav-item ${activeView === "overview" ? "active" : ""}`} onClick={() => { setActiveView("overview"); setMobileMenu(false); }}><BarChart3 size={17} /><span>Visão geral</span><span className="nav-active-dot" /></button>
        <button className={`nav-item ${activeView === "ads" ? "active" : ""}`} onClick={() => { setActiveView("ads"); setMobileMenu(false); }}><Layers3 size={17} /><span>Campanhas</span><span className="nav-counter">6</span></button>
        <button className={`nav-item ${activeView === "recommendations" ? "active" : ""}`} onClick={() => { setActiveView("recommendations"); setMobileMenu(false); }}><Sparkles size={17} /><span>Recomendações</span><span className="nav-counter highlight">4</span></button>
        <button className={`nav-item ${activeView === "leads" ? "active" : ""}`} onClick={() => { setActiveView("leads"); setMobileMenu(false); }}><Users size={17} /><span>Integrações</span></button>
        <button className={`nav-item ${activeView === "leads-base" ? "active" : ""}`} onClick={() => { setActiveView("leads-base"); setMobileMenu(false); }}><Database size={17} /><span>Base de leads</span></button>
        <button className={`nav-item ${activeView === "leads-fields" ? "active" : ""}`} onClick={() => { setActiveView("leads-fields"); setMobileMenu(false); }}><Settings2 size={17} /><span>Campos personalizados</span></button>
        <button className={`nav-item ${activeView === "webhooks" ? "active" : ""}`} onClick={() => { setActiveView("webhooks"); setMobileMenu(false); }}><Webhook size={17} /><span>Webhook</span></button>
        <button className={`nav-item ${activeView === "sharing" ? "active" : ""}`} onClick={() => { setActiveView("sharing"); setMobileMenu(false); }}><Link2 size={17} /><span>Links de clientes</span></button>
      </nav>
      <p className="nav-label mt-8">Acesso rápido</p>
      <nav className="nav-stack"><button className="nav-item" onClick={downloadPdf}><Download size={17} /><span>Baixar PDF</span></button><button className={`nav-item ${activeView === "users" ? "active" : ""}`} onClick={() => { setActiveView("users"); setMobileMenu(false); }}><UserCog size={17} /><span>Usuários</span></button><button className={`nav-item ${activeView === "settings" ? "active" : ""}`} onClick={() => { setActiveView("settings"); setMobileMenu(false); }}><SlidersHorizontal size={17} /><span>Configurações</span></button></nav>
      </div>
      <div className="sidebar-footer"><div className={`connection-status${metaLive ? "" : " is-offline"}`} title={metaLive ? undefined : statusQuery.data?.lastError ?? "Snapshot local"}><span className={`pulse-dot${metaLive ? "" : " is-offline"}`} /><div className="connection-text"><p className={`text-xs font-semibold ${metaLive ? "text-white" : "text-rose-400"}`}>{metaLive ? "Meta Ads conectado" : "Meta Ads desconectado"}</p><p className="text-[11px] text-slate-500">{metaLive ? `${availableAccounts.length} contas disponíveis` : "Exibindo snapshot local"}</p></div></div><div className="user-menu sidebar-user"><button className="sidebar-user-button" aria-label="Conta"><span className="avatar">{userInitials}</span><span className="sidebar-user-text"><strong className="sidebar-user-name">{user?.name ?? "Usuário"}</strong><small className="sidebar-user-email">{user?.email ?? "sessão ativa"}</small></span></button><div className="user-menu-panel"><div className="user-menu-card"><button className="user-menu-logout" onClick={handleLogout}><LogOut size={15} /> Sair</button></div></div></div><p className="sidebar-version text-[10px] uppercase tracking-[0.16em] text-slate-600">v1.0 · BR workspace</p></div>
    </aside>

    <main className="main-content">
      <button className="mobile-fab" onClick={() => setMobileMenu(true)} aria-label="Abrir menu"><Menu size={20} /></button>
      <div className="content-wrap">

        {showControlBar && !hideControls && <section className="control-bar">
          <div className="control-group grow"><label>Conta de anúncios</label><AccountSearchSelect accounts={accountOptions} value={selectedAccountId} onChange={setSelectedAccountId} /></div>
          <div className="control-group"><label>Período</label><div className="select-wrap period-select"><CalendarDays size={15} /><select value={period} onChange={event => changePeriod(event.target.value as Period)}><option value="last_7d">Últimos 7 dias</option><option value="last_30d">Últimos 30 dias</option><option value="last_90d">Últimos 90 dias</option><option value="this_month">Este mês</option><option value="custom">Personalizado</option></select><ChevronDown size={15} /></div></div>
          <button className="button-secondary logo-upload"><Sparkles size={15} /> {clientLogo ? "Logomarca adicionada" : "Adicionar logo"}<input type="file" accept="image/png,image/jpeg,image/svg+xml" onChange={handleLogoUpload} /></button>
          <button className="button-primary control-export" onClick={downloadReport}><Download size={15} /> CSV</button>
          <button className="button-secondary" onClick={downloadPdf}><Download size={15} /> PDF</button>
          {canCollapseControls && <button className="control-collapse" onClick={() => setControlsCollapsed(true)} aria-label="Recolher controles" aria-expanded={true} title="Recolher controles"><ChevronUp size={16} /></button>}
        </section>}
        {showControlBar && hideControls && <div className="control-collapse-rail">
          <button className="control-expand" onClick={() => setControlsCollapsed(false)} aria-label="Mostrar controles" aria-expanded={false} title="Mostrar controles"><ChevronDown size={16} /></button>
        </div>}

        {showControlBar && !hideControls && period === "custom" && <section className="custom-period-panel"><div><p className="section-eyebrow">Intervalo sob medida</p><h3>Qual janela você quer analisar?</h3></div><div className="custom-period-fields"><label>Data inicial<input type="date" value={customSince} onChange={event => setCustomSince(event.target.value)} /></label><span>até</span><label>Data final<input type="date" value={customUntil} onChange={event => setCustomUntil(event.target.value)} /></label><button className="button-primary" disabled={!customSince || !customUntil || customSince > customUntil} onClick={applyCustomPeriod}><CheckCircle2 size={15} /> Aplicar</button></div></section>}
        {activeView === "settings" ? <MetaSettingsView /> : activeView === "leads" ? <MetaLeadsView /> : activeView === "leads-base" ? <LeadsBaseView /> : activeView === "leads-fields" ? <CustomFieldsView /> : activeView === "webhooks" ? <WebhooksView /> : activeView === "users" ? <UsersView /> : activeView === "sharing" ? <ShareLinksView /> : customPending ? <CustomPeriodEmpty since={customSince} until={customUntil} onApply={applyCustomPeriod} /> : !hasData ? <EmptyState account={selectedAccount} onSync={syncData} /> : <>
          {activeView === "overview" && <>
            <div className="data-note"><div className="data-note-status"><span className={`pulse-dot${metaLive ? "" : " is-offline"}`} /><span className={metaLive ? undefined : "text-rose-400"}>{metaLive ? "Meta API conectada" : "Meta API desconectada"}</span></div><div className="data-note-sync"><span>{statusQuery.data?.lastSyncedAt ? `Última sincronização · ${new Date(statusQuery.data.lastSyncedAt).toLocaleString("pt-BR")}` : "Aguardando primeira sincronização"}{statusQuery.data?.lastWebhookAt ? ` · Webhook ${new Date(statusQuery.data.lastWebhookAt).toLocaleString("pt-BR")}` : ""}</span><button className="icon-button sm" onClick={syncData} aria-label="Sincronizar agora" title="Sincronizar agora" disabled={syncMutation.isPending}>{syncMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}</button></div></div>
            <section className="metric-grid"><MetricCard label="Amount spent" value={money.format(totalAmountSpent)} detail="BRL · conta selecionada" icon={WalletCards} accent="violet" trend="up" /><MetricCard label="Impressions" value={integer.format(totalImpressions)} detail="janela de análise" icon={Eye} accent="cyan" trend="up" /><MetricCard label="Clicks (all)" value={integer.format(totalAllClicks)} detail="ações atribuídas aos anúncios" icon={MousePointer2} accent="amber" trend="up" /><MetricCard label="CTR (all)" value={`${percent.format(blendedCtr)}%`} detail="taxa combinada da conta" icon={Target} accent="emerald" trend="down" /><MetricCard label="Resultados" value={metricText(totalFormLeads, integer.format)} detail="Conversões de formulário" icon={CheckCircle2} accent="violet" /><MetricCard label="Conversas iniciadas" value={metricText(totalConversations, integer.format)} detail="conversas atribuídas" icon={MessageCircle} accent="cyan" /><div className="metric-card amber cost-metric-card"><div className="flex items-start justify-between gap-3"><div className="metric-icon"><WalletCards size={18} strokeWidth={1.8} /></div><div className="cost-mode-switch" role="group" aria-label="Base do cálculo de custo"><button type="button" className={costMetricMode === "results" ? "active" : ""} aria-pressed={costMetricMode === "results"} onClick={() => setCostMetricMode("results")}>Resultados</button><button type="button" className={costMetricMode === "conversations" ? "active" : ""} aria-pressed={costMetricMode === "conversations"} onClick={() => setCostMetricMode("conversations")}>Conversas</button></div></div><p className="eyebrow mt-5">Custo por Resultado</p><p className="metric-value">{metricText(selectedCostValue, money.format)}</p><p className="metric-detail">{selectedCostDetail} · {selectedCostLabel}</p></div></section>
            <section className="grid grid-cols-1 gap-5 xl:grid-cols-[1.6fr_0.9fr] mt-5"><div className="panel chart-panel"><SectionTitle title="Ritmo de entrega" detail="Sequência das janelas retornadas no período selecionado" action={<span className="chart-legend"><span className="legend-dot cyan" />Amount spent</span>} /><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><LineChart data={activeTrend} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}><CartesianGrid stroke="#243047" strokeDasharray="3 5" vertical={false} /><XAxis dataKey="label" tick={{ fill: "#64748b", fontSize: 10 }} tickLine={false} axisLine={false} interval={3} /><YAxis tick={{ fill: "#64748b", fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={value => `R$${value}`} /><Tooltip contentStyle={{ background: "#10182a", border: "1px solid #273554", borderRadius: 12, color: "#fff" }} formatter={(value: number) => [money.format(value), "Amount spent"]} /><Line type="monotone" dataKey="amountSpent" stroke="#7dd3fc" strokeWidth={3} dot={false} activeDot={{ r: 5, fill: "#a78bfa", stroke: "#fff", strokeWidth: 2 }} /></LineChart></ResponsiveContainer></div><p className="chart-footnote">O Meta retornou as linhas sem data individual nesta consulta; o eixo preserva a ordem da janela de insights.</p></div><div className="panel chart-panel"><SectionTitle title="Onde o orçamento está" detail="Distribuição de Amount spent por campanha" action={<PieChartIcon size={18} className="text-slate-500" />} /><div className="donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={distribution} cx="50%" cy="50%" innerRadius={72} outerRadius={104} paddingAngle={4} dataKey="value" stroke="none"><Cell fill="#a78bfa" /><Cell fill="#67e8f9" /><Cell fill="#fbbf24" /><Cell fill="#34d399" /></Pie><Tooltip contentStyle={{ background: "#10182a", border: "1px solid #273554", borderRadius: 12 }} formatter={(value: number) => [money.format(value), "Amount spent"]} /></PieChart></ResponsiveContainer><div className="donut-center"><p>{money.format(totalAmountSpent)}</p><span>total</span></div></div><div className="donut-legend">{activeCampaigns.map((item, index) => <div key={item.name}><span className={`legend-dot dot-${index}`} /><span className="truncate">{item.shortName}</span><strong>{((item.amountSpent / totalAmountSpent) * 100).toFixed(1)}%</strong></div>)}</div></div></section>
            <section className="panel table-panel mt-5"><SectionTitle title="Campanhas em foco" detail="Compare eficiência, volume e status antes de mexer no orçamento" action={<button className="text-button" onClick={() => setActiveView("ads")}>Ver anúncios <ArrowUpRight size={14} /></button>} /><div className="table-scroll"><table><thead><tr><th>Campanha</th><th>Status</th><th>Amount spent</th><th>Impressions</th><th>Clicks (all)</th><th>CTR (all)</th><th>Resultados</th><th>Conversas iniciadas</th><th>Custo por Resultado</th><th>ROAS</th></tr></thead><tbody>{filteredCampaigns.map(item => <tr key={item.name}><td><div className="campaign-name"><span className="campaign-bullet" />{item.name}</div></td><td><span className="status-badge active"><span />Ativa</span></td><td className="strong-cell">{money.format(item.amountSpent)}</td><td>{integer.format(item.impressions)}</td><td>{integer.format(item.allClicks)}</td><td><span className={item.ctr >= 2 ? "good-number" : "muted-number"}>{percent.format(item.ctr)}%</span></td><td>{metricText(item.results, integer.format)}</td><td>{metricText(item.conversations, integer.format)}</td><td>{metricText(item.costPerResult, money.format)}</td><td>{metricText(item.roas, value => `${value.toFixed(2)}x`)}</td></tr>)}</tbody></table></div></section>
          </>}

          {activeView === "ads" && <section>
            <div className="page-heading">
              <div>
                <p className="section-eyebrow">Estrutura de entrega</p>
                <h2 className="page-title">Campanhas em cascata</h2>
                <p className="section-detail">Navegue como no Gerenciador de Anúncios: Campanha → Conjunto → Anúncio. Expanda apenas o nível que deseja investigar.</p>
              </div>
              <div className="search-wrap"><Search size={15} /><input placeholder="Buscar anúncio, campanha ou conjunto..." value={search} onChange={event => setSearch(event.target.value)} /></div>
            </div>
            <div className="hierarchy-toolbar">
              <div className="hierarchy-path"><Layers3 size={15} /><span>Hierarquia de ativos</span><b>Campanha</b><ChevronDown size={12} /><b>Conjunto</b><ChevronDown size={12} /><b>Anúncio</b></div>
              <div className="hierarchy-actions"><span>{adHierarchy.length} campanhas · {adHierarchy.reduce((sum, item) => sum + item.adsets.length, 0)} conjuntos · {displayedAds.length} anúncios</span><button className="text-button" onClick={expandAllHierarchy}>Expandir tudo</button><button className="text-button" onClick={collapseAllHierarchy}>Recolher tudo</button></div>
            </div>
            <div className="ad-summary-grid">
              <div className="mini-callout violet"><Layers3 size={17} /><div><p>Nível 01 · Campanha</p><strong>{adHierarchy.length} campanhas</strong><span>Orçamento e entrega consolidados por campanha</span></div></div>
              <div className="mini-callout amber"><CircleDot size={17} /><div><p>Nível 02 · Conjunto</p><strong>{adHierarchy.reduce((sum, item) => sum + item.adsets.length, 0)} conjuntos</strong><span>Público, posicionamento e segmentação</span></div></div>
              <div className="mini-callout cyan"><Zap size={17} /><div><p>Nível 03 · Anúncio</p><strong>{displayedAds.length} anúncios</strong><span>Abra a prévia e compare o criativo</span></div></div>
            </div>
            <div className="panel table-panel">
              <div className="ads-filter-hint"><span>{adColumnFilter ? <>Filtro na coluna <strong>{adColumnFilter === "campaignName" ? "Campanha" : adColumnFilter === "name" ? "Anúncio" : adColumnFilter === "adset" ? "Conjunto" : "Status"}</strong></> : "Clique em um título para ordenar ou filtrar. Use as setas para descer na estrutura."}</span>{adColumnFilter && <button className="text-button" onClick={() => { setAdColumnFilter(null); setAdFilterText(""); }}>Limpar filtro <X size={12} /></button>}</div>
              <div className="table-scroll ads-table-scroll" onPointerDown={handleAdsPointerDown} onPointerMove={handleAdsPointerMove} onPointerUp={stopAdsPointerDrag} onPointerCancel={stopAdsPointerDrag}>
                <table className="ads-hierarchy-table">
                  <thead><tr>{([ ["name", "Estrutura", true], ["status", "Status", true], ["amountSpent", "Amount spent", false], ["impressions", "Impressions", false], ["allClicks", "Clicks (all)", false], ["ctr", "CTR (all)", false], ["results", "Resultados", false], ["conversations", "Conversas iniciadas", false], ["roas", "ROAS", false] ] as const).map(([key, label, filterable]) => <th key={key}><button className="table-header-button" onClick={() => toggleAdColumn(key as typeof adSort.key, filterable ? key as typeof adColumnFilter : undefined)}>{label}{adSortIcon(key as typeof adSort.key)}</button>{adColumnFilter === key && <input className="column-filter-input" autoFocus placeholder={`Filtrar ${label.toLowerCase()}...`} value={adFilterText} onChange={event => setAdFilterText(event.target.value)} onClick={event => event.stopPropagation()} />}</th>)}<th>Preview</th><th>Leitura</th></tr></thead>
                  <tbody>
                    {adHierarchy.length === 0 && <tr><td colSpan={12} className="hierarchy-empty">Nenhum anúncio corresponde aos filtros atuais.</td></tr>}
                    {adHierarchy.map(({ campaignName, campaign, adsets }) => {
                      const campaignOpen = expandedCampaigns.has(campaignName);
                      return <Fragment key={campaignName}>
                        <tr className="hierarchy-row hierarchy-campaign-row">
                          <td><button className="hierarchy-toggle hierarchy-level-campaign" onClick={() => toggleCampaign(campaignName)} aria-expanded={campaignOpen}><ChevronDown size={15} className={campaignOpen ? "hierarchy-chevron open" : "hierarchy-chevron"} /><span className="hierarchy-node-icon campaign-node"><Layers3 size={14} /></span><span className="hierarchy-node-copy"><strong>{campaignName}</strong><small>Campanha · {adsets.length} {adsets.length === 1 ? "conjunto" : "conjuntos"}</small></span></button></td>
                          <td><span className="status-badge active"><span />{campaign.status === "active" ? "Ativa" : "Pausada"}</span></td><td className="strong-cell">{money.format(campaign.amountSpent)}</td><td>{integer.format(campaign.impressions)}</td><td>{integer.format(campaign.allClicks)}</td><td><span className={campaign.ctr >= 2 ? "good-number" : "muted-number"}>{percent.format(campaign.ctr)}%</span></td><td>{metricText(campaign.results, integer.format)}</td><td>{metricText(campaign.conversations, integer.format)}</td><td>{metricText(campaign.roas, value => `${value.toFixed(2)}x`)}</td><td><span className="hierarchy-count">{adsets.reduce((sum, item) => sum + item.ads.length, 0)} ads</span></td><td><span className="hierarchy-level-label">Nível 01</span></td>
                        </tr>
                        {campaignOpen && adsets.map(({ adsetName, adset, ads }) => {
                          const adsetKey = `${campaignName}::${adsetName}`;
                          const adsetOpen = expandedAdsets.has(adsetKey);
                          return <Fragment key={adsetKey}>
                            <tr className="hierarchy-row hierarchy-adset-row">
                              <td><button className="hierarchy-toggle hierarchy-level-adset" onClick={() => toggleAdset(adsetKey)} aria-expanded={adsetOpen}><ChevronDown size={14} className={adsetOpen ? "hierarchy-chevron open" : "hierarchy-chevron"} /><span className="hierarchy-node-icon adset-node"><CircleDot size={13} /></span><span className="hierarchy-node-copy"><strong>{adsetName}</strong><small>Conjunto · {ads.length} {ads.length === 1 ? "anúncio" : "anúncios"}</small></span></button></td>
                              <td><span className="status-badge active"><span />{adset.status === "active" ? "Ativo" : "Pausado"}</span></td><td className="strong-cell">{money.format(adset.amountSpent)}</td><td>{integer.format(adset.impressions)}</td><td>{integer.format(adset.allClicks)}</td><td><span className={adset.ctr >= 2 ? "good-number" : "muted-number"}>{percent.format(adset.ctr)}%</span></td><td>{metricText(adset.results, integer.format)}</td><td>{metricText(adset.conversations, integer.format)}</td><td>{metricText(adset.roas, value => `${value.toFixed(2)}x`)}</td><td><span className="hierarchy-count">{ads.length} ads</span></td><td><span className="hierarchy-level-label">Nível 02</span></td>
                            </tr>
                            {adsetOpen && ads.map((item: AdMetric) => <tr className="hierarchy-row hierarchy-ad-row" key={`${item.id ?? item.name}-${item.adset}`}><td><div className="hierarchy-ad-name"><span className="hierarchy-indent" /><span className="ad-thumb"><Zap size={13} /></span><span className="hierarchy-node-copy"><strong>{item.name}</strong><small>Anúncio · {item.campaignName ?? "Campanha não informada"}</small></span></div></td><td><span className="status-badge active"><span />{item.status === "active" ? "Ativo" : "Pausado"}</span></td><td className="strong-cell">{money.format(item.amountSpent)}</td><td>{integer.format(item.impressions)}</td><td>{integer.format(item.allClicks)}</td><td><span className={item.ctr >= 2 ? "good-number" : "muted-number"}>{percent.format(item.ctr)}%</span></td><td>{metricText(item.results, integer.format)}</td><td>{metricText(item.conversations, integer.format)}</td><td>{metricText(item.roas, value => `${value.toFixed(2)}x`)}</td><td>{item.id ? <button className="preview-link preview-button" onClick={() => openCreativePreview(item)}><Eye size={13} /> Visualizar</button> : <span className="muted-number" title="Disponível somente quando a Meta retornar o ID do anúncio">N/A</span>}</td><td><span className={`confidence ${item.confidence}`}>{item.confidence === "strong" ? "Sinal forte" : item.confidence === "medium" ? "Monitorar" : "Amostra pequena"}</span></td></tr>)}
                          </Fragment>;
                        })}
                      </Fragment>;
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>}

          {activeView === "recommendations" && <section><div className="page-heading"><div><p className="section-eyebrow">Decision support</p><h2 className="page-title">Recomendações acionáveis</h2><p className="section-detail">Cada sugestão combina o retorno oficial do Meta com uma hipótese de execução para o gestor.</p></div><div className="recommendation-score"><span>Score de oportunidade</span><strong>82</strong><small>/ 100</small></div></div><div className="ai-summary-panel"><div className="ai-summary-header"><div className="method-icon"><Sparkles size={18} /></div><div><p className="section-eyebrow">Resumo automático</p><h3>Leitura para o cliente</h3></div><span className="ai-badge">IA · gpt-5-mini</span></div><div className="ai-summary-text">{aiSummaryQuery.isLoading ? "Gerando uma leitura simples dos dados..." : (aiSummaryQuery.data?.text ?? "O resumo de IA ficará disponível após a primeira sincronização.")}</div><p className="ai-disclaimer">O resumo usa somente métricas retornadas pela API. Resultados, Custo por Resultado e ROAS aparecem como N/A quando não são enviados pelo Meta.</p></div><div className="recommendation-grid">{recommendations.map((item, index) => <article className={`recommendation-card ${item.tone}`} key={item.title}><div className="recommendation-top"><span className="recommendation-index">0{index + 1}</span><span className="recommendation-type">{item.type}</span><ExternalLink size={15} /></div><h3>{item.title}</h3><p>{item.text}</p><div className="evidence-box"><span>Base da recomendação</span><strong>{item.evidence}</strong></div><a href={item.href} target="_blank" rel="noreferrer">Abrir no Ads Manager <ArrowUpRight size={14} /></a></article>)}</div><div className="method-note"><div className="method-icon"><Sparkles size={18} /></div><div><p className="font-semibold text-white">Como usar esta área</p><p>Priorize uma hipótese por vez, compare o custo marginal do próximo resultado e valide o impacto antes de redistribuir verba. Evite pausar uma campanha somente por um Custo por Resultado médio mais alto.</p></div></div></section>}
        </>}
        {previewAd && <div className="preview-modal-backdrop" role="presentation" onClick={() => setPreviewAd(null)}><section className="preview-modal" role="dialog" aria-modal="true" aria-labelledby="creative-preview-title" onClick={event => event.stopPropagation()}><div className="preview-modal-header"><div><p className="section-eyebrow">Preview via Meta Graph API</p><h2 id="creative-preview-title">{previewAd.name}</h2><p>Player gerado pelo endpoint /previews do criativo.</p></div><div className="preview-modal-header-actions">{creativePreviewQuery.data?.iframeHtml && <button className="preview-new-tab" onClick={openCreativePreviewInNewTab}><ExternalLink size={14} /> Abrir player em outra aba</button>}{previewAd.previewUrl && <a className="preview-new-tab" href={previewAd.previewUrl} target="_blank" rel="noreferrer"><ArrowUpRight size={14} /> Abrir no Gerenciador</a>}<button className="icon-button" aria-label="Fechar preview" onClick={() => setPreviewAd(null)}><X size={18} /></button></div></div><div className="preview-modal-body">{creativePreviewQuery.isLoading && <div className="preview-loading"><Loader2 size={22} className="animate-spin" /> Gerando player do criativo…</div>}{creativePreviewQuery.isError && <div className="preview-error"><AlertTriangle size={20} /><strong>Não foi possível carregar esta prévia</strong><span>{creativePreviewQuery.error.message}</span><button className="button-secondary" onClick={() => creativePreviewQuery.refetch()}>Tentar novamente</button></div>}{creativePreviewQuery.data?.iframeHtml && <div className="meta-iframe-shell" dangerouslySetInnerHTML={{ __html: creativePreviewQuery.data.iframeHtml }} />}</div></section></div>}
        <footer className="app-footer"><span>Meta Ads Command Center</span><span>Snapshot de performance · BRL · America/Sao_Paulo</span></footer>
      </div>
    </main>
  </div>;
}
