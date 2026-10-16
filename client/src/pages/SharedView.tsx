import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BarChart3, CheckCircle2, Eye, Gauge, Link2, MousePointer2, RefreshCw, WalletCards } from "lucide-react";
import { useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import AccountSearchSelect from "@/components/AccountSearchSelect";

type Period = "last_7d" | "last_30d" | "last_90d" | "this_month" | "custom";
type DateRange = { since: string; until: string };
const ALL_ACCOUNTS_ID = "__all__";
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function Metric({ label, value, icon: Icon }: { label: string; value: string; icon: typeof WalletCards }) { return <div className="shared-metric"><Icon size={16} /><small>{label}</small><strong>{value}</strong></div>; }
function periodLabel(period: Period, range?: DateRange | null) { if (period === "last_7d") return "Últimos 7 dias"; if (period === "last_90d") return "Últimos 90 dias"; if (period === "this_month") return "Este mês"; if (period === "custom" && range) return `${range.since.split("-").reverse().join("/")} – ${range.until.split("-").reverse().join("/")}`; return period === "custom" ? "Período personalizado" : "Últimos 30 dias"; }

export default function SharedView() {
  const [, params] = useRoute("/share/:token");
  const token = params?.token ?? "";
  const [selectedPeriod, setSelectedPeriod] = useState<Period | null>(null);
  const [customSince, setCustomSince] = useState("");
  const [customUntil, setCustomUntil] = useState("");
  const [appliedCustomRange, setAppliedCustomRange] = useState<DateRange | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const customReady = selectedPeriod !== "custom" || Boolean(appliedCustomRange);
  const queryInput = useMemo(() => selectedPeriod ? { token, period: selectedPeriod, dateRange: selectedPeriod === "custom" ? appliedCustomRange : null } : { token }, [token, selectedPeriod, appliedCustomRange]);
  const query = trpc.shareLinks.publicView.useQuery(queryInput, { enabled: token.length > 0 && customReady, retry: false, refetchInterval: 300000 });

  useEffect(() => {
    const initial = query.data?.link;
    if (!initial || selectedPeriod !== null) return;
    const initialRange = initial.customSince && initial.customUntil ? { since: initial.customSince, until: initial.customUntil } : null;
    setSelectedPeriod(initial.period);
    setCustomSince(initial.customSince ?? "");
    setCustomUntil(initial.customUntil ?? "");
    setAppliedCustomRange(initial.period === "custom" ? initialRange : null);
  }, [query.data, selectedPeriod]);

  if (query.isLoading && !query.data) return <div className="shared-shell"><div className="share-empty"><RefreshCw className="animate-spin" size={18} /> Carregando visão compartilhada...</div></div>;
  if (query.isError || !query.data) return <div className="shared-shell"><div className="shared-error"><AlertTriangle size={26} /><h1>Link indisponível</h1><p>Este link não existe, expirou ou foi revogado pelo gestor.</p></div></div>;

  const { link, snapshots } = query.data;
  const active = activeIndex === -1 ? query.data.allSnapshot : snapshots[Math.min(activeIndex, snapshots.length - 1)];
  const customPending = selectedPeriod === "custom" && !appliedCustomRange;
  const currentRange = selectedPeriod === "custom" ? appliedCustomRange : null;
  const totalSpend = active.campaigns.reduce((sum, item) => sum + item.amountSpent, 0);
  const totalImpressions = active.campaigns.reduce((sum, item) => sum + item.impressions, 0);
  const totalClicks = active.campaigns.reduce((sum, item) => sum + item.allClicks, 0);
  const totalResults = active.campaigns.reduce((sum, item) => sum + (item.results ?? 0), 0);
  const totalConversations = active.campaigns.reduce((sum, item) => sum + (item.conversations ?? 0), 0);
  const ctr = totalImpressions ? totalClicks / totalImpressions * 100 : 0;
  const sharedRecommendations = [
    ctr >= 2 ? "CTR acima de 2%: preserve os criativos vencedores e teste escala gradual." : "CTR abaixo de 2%: priorize testes de criativo, headline e segmentação antes de aumentar orçamento.",
    totalResults > 0 ? `Custo médio por resultado: ${money.format(totalSpend / totalResults)}. Compare com sua meta comercial antes de escalar.` : "Resultados não retornados para esta janela; valide o rastreamento de conversões antes de tomar decisões de orçamento.",
    active.campaigns.length > 1 ? "Compare as campanhas por volume e eficiência; evite decisões com amostras muito pequenas." : "A visão possui uma campanha com dados; aguarde mais volume para conclusões robustas.",
  ];
  function changePeriod(next: Period) { setSelectedPeriod(next); setActiveIndex(0); if (next !== "custom") setAppliedCustomRange(null); else setAppliedCustomRange(null); }
  function applyCustomPeriod() { if (!customSince || !customUntil) { toast.warning("Informe a data inicial e a data final."); return; } if (customSince > customUntil) { toast.warning("A data inicial deve ser anterior à final."); return; } setAppliedCustomRange({ since: customSince, until: customUntil }); toast.success("Período aplicado"); }

  return <div className="shared-shell"><header className="shared-header"><div className="brand-lockup"><div className="brand-mark"><BarChart3 size={18} /></div><div><p className="brand-name">command<span>center</span></p><p className="brand-subtitle">VISÃO COMPARTILHADA</p></div></div><span className="shared-readonly"><Eye size={14} /> Somente leitura</span></header><main className="shared-content"><div className="shared-hero"><div><p className="section-eyebrow">Relatório personalizado</p><h1>{link.name}</h1><p>Performance das contas selecionadas · {periodLabel(selectedPeriod ?? link.period, currentRange ?? (link.customSince && link.customUntil ? { since: link.customSince, until: link.customUntil } : null))}</p></div><span className="shared-live"><span className="pulse-dot" /> {active.connection === "live" ? "Dados live da Meta" : "Snapshot"}</span></div>
    <section className="shared-period-panel"><div><p className="section-eyebrow">Período de análise</p><h2>Escolha a janela que deseja visualizar</h2><p>O período salvo pelo gestor é apenas a visualização padrão. Você pode alterar sem sair do escopo deste link.</p></div><div className="shared-period-controls"><select value={selectedPeriod ?? link.period} onChange={event => changePeriod(event.target.value as Period)}><option value="last_7d">Últimos 7 dias</option><option value="last_30d">Últimos 30 dias</option><option value="last_90d">Últimos 90 dias</option><option value="this_month">Este mês</option><option value="custom">Personalizado</option></select>{selectedPeriod === "custom" && <><input type="date" value={customSince} onChange={event => setCustomSince(event.target.value)} /><span>até</span><input type="date" value={customUntil} onChange={event => setCustomUntil(event.target.value)} /><button className="shared-apply" disabled={!customSince || !customUntil || customSince > customUntil} onClick={applyCustomPeriod}><CheckCircle2 size={14} /> Aplicar</button></>}</div></section>
    {link.settings.allowAccountSwitch && snapshots.length > 1 && <div className="shared-account-selector"><label>Conta de anúncios</label><AccountSearchSelect accounts={[{ id: ALL_ACCOUNTS_ID, name: "Todas as contas" }, ...snapshots.map(snapshot => ({ id: snapshot.accountId, name: snapshot.accountName }))]} value={active.accountId} onChange={accountId => setActiveIndex(accountId === ALL_ACCOUNTS_ID ? -1 : Math.max(0, snapshots.findIndex(snapshot => snapshot.accountId === accountId)))} /></div>}
    {customPending ? <section className="shared-panel shared-custom-empty"><CheckCircle2 size={24} /><h2>Escolha e aplique um período</h2><p>As métricas serão atualizadas depois que você informar as duas datas e clicar em Aplicar.</p></section> : <><div className="shared-account"><span>Conta autorizada</span><strong>{active.accountName}</strong><small>Última sincronização: {active.lastSyncedAt ? new Date(active.lastSyncedAt).toLocaleString("pt-BR") : "não disponível"}{query.isFetching ? " · Atualizando período..." : ""}</small></div><section className="shared-metrics"><Metric label="Amount spent" value={money.format(totalSpend)} icon={WalletCards} /><Metric label="Impressions" value={integer.format(totalImpressions)} icon={BarChart3} /><Metric label="Clicks (all)" value={integer.format(totalClicks)} icon={MousePointer2} /><Metric label="CTR (all)" value={`${percent.format(ctr)}%`} icon={Gauge} /><Metric label="Resultados" value={totalResults ? integer.format(totalResults) : "N/A"} icon={Link2} /><Metric label="Conversas iniciadas" value={totalConversations ? integer.format(totalConversations) : "N/A"} icon={Link2} /></section><section className="shared-panel"><div className="shared-panel-heading"><div><p className="section-eyebrow">Resumo executivo</p><h2>Campanhas em foco</h2></div><span>{active.campaigns.length} campanhas · {periodLabel(selectedPeriod ?? link.period, currentRange)}</span></div><div className="shared-table-wrap"><table><thead><tr><th>Campanha</th><th>Amount spent</th><th>Impressions</th><th>Clicks (all)</th><th>CTR (all)</th><th>Resultados</th><th>Conversas iniciadas</th></tr></thead><tbody>{active.campaigns.map(item => <tr key={item.id ?? item.name}><td><strong>{item.name}</strong></td><td>{money.format(item.amountSpent)}</td><td>{integer.format(item.impressions)}</td><td>{integer.format(item.allClicks)}</td><td>{percent.format(item.ctr)}%</td><td>{item.results ? integer.format(item.results) : "N/A"}</td><td>{item.conversations ? integer.format(item.conversations) : "N/A"}</td></tr>)}</tbody></table></div>{!active.campaigns.length && <div className="share-empty">Nenhuma campanha retornou dados neste período.</div>}</section>{link.settings.showAds && <section className="shared-panel"><div className="shared-panel-heading"><div><p className="section-eyebrow">Criativos</p><h2>Anúncios disponíveis</h2></div><span>{active.ads.length} anúncios</span></div><div className="shared-ad-grid">{active.ads.slice(0, 8).map(ad => <div className="shared-ad" key={ad.id ?? ad.name}><strong>{ad.name}</strong><span>{ad.adset}</span><small>{money.format(ad.amountSpent)} · {percent.format(ad.ctr)}% CTR (all) · {ad.conversations == null ? "N/A" : integer.format(ad.conversations)} conversas</small></div>)}</div></section>}{link.settings.showRecommendations && <section className="shared-panel"><div className="shared-panel-heading"><div><p className="section-eyebrow">Leitura de performance</p><h2>Recomendações para esta visão</h2></div><span>Resumo objetivo</span></div><div className="shared-recommendations">{sharedRecommendations.map((item, index) => <div className="shared-recommendation" key={item}><span>0{index + 1}</span><p>{item}</p></div>)}</div></section>}</>}</main><footer className="shared-footer"><Link2 size={13} /> Link gerenciado pelo Meta Ads Command Center · acesso limitado às contas selecionadas</footer></div>;
}
