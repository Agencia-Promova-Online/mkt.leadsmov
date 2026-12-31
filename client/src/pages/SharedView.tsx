import { Fragment, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, BarChart3, CheckCircle2, ChevronDown, CircleDot, ExternalLink, Eye, Gauge, Layers3, Link2, Loader2, MousePointer2, RefreshCw, WalletCards, X, Zap } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { shareApi } from "@/lib/shareApi";
import { toast } from "sonner";
import AccountSearchSelect from "@/components/AccountSearchSelect";
import { BRAND_LOGO_URL } from "@/lib/utils";

type Period = "last_7d" | "last_30d" | "last_90d" | "this_month" | "custom";
type DateRange = { since: string; until: string };
type SharedAd = {
  id?: string;
  name: string;
  shortName: string;
  adset: string;
  campaignName?: string;
  impressions: number;
  allClicks: number;
  amountSpent: number;
  ctr: number;
  status: "active" | "paused";
  results?: number | null;
  formLeads?: number | null;
  conversations?: number | null;
  roas?: number | null;
  previewUrl?: string;
  confidence: "strong" | "medium" | "small";
};
type RollupMetric = {
  name: string;
  shortName: string;
  impressions: number;
  allClicks: number;
  amountSpent: number;
  ctr: number;
  status: "active" | "paused";
  results: number | null;
  formLeads: number | null;
  conversations: number | null;
  roas: number | null;
};
const ALL_ACCOUNTS_ID = "__all__";
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Metric({ label, value, icon: Icon }: { label: string; value: string; icon: typeof WalletCards }) {
  return <div className="shared-metric"><Icon size={16} /><small>{label}</small><strong>{value}</strong></div>;
}

function periodLabel(period: Period, range?: DateRange | null) {
  if (period === "last_7d") return "Últimos 7 dias";
  if (period === "last_90d") return "Últimos 90 dias";
  if (period === "this_month") return "Este mês";
  if (period === "custom" && range) return `${range.since.split("-").reverse().join("/")} – ${range.until.split("-").reverse().join("/")}`;
  return period === "custom" ? "Período personalizado" : "Últimos 30 dias";
}

function metricValue(value: number | null | undefined) {
  return value === null || value === undefined ? "N/A" : integer.format(value);
}

function aggregateSharedAdMetrics(name: string, items: SharedAd[]): RollupMetric {
  const amountSpent = items.reduce((sum, item) => sum + item.amountSpent, 0);
  const impressions = items.reduce((sum, item) => sum + item.impressions, 0);
  const allClicks = items.reduce((sum, item) => sum + item.allClicks, 0);
  const formValues = items.map(item => item.formLeads ?? item.results).filter((value): value is number => typeof value === "number");
  const conversationValues = items.map(item => item.conversations).filter((value): value is number => typeof value === "number");
  const roasValues = items.map(item => item.roas).filter((value): value is number => typeof value === "number");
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
    roas: roasValues.length ? roasValues.reduce((sum, value) => sum + value, 0) / roasValues.length : null,
  };
}

export default function SharedView() {
  const [, params] = useRoute("/share/:token");
  const token = params?.token ?? "";
  const [selectedPeriod, setSelectedPeriod] = useState<Period | null>(null);
  const [customSince, setCustomSince] = useState("");
  const [customUntil, setCustomUntil] = useState("");
  const [appliedCustomRange, setAppliedCustomRange] = useState<DateRange | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [expandedCampaigns, setExpandedCampaigns] = useState<Set<string>>(new Set());
  const [expandedAdsets, setExpandedAdsets] = useState<Set<string>>(new Set());
  const [previewAd, setPreviewAd] = useState<{ accountId: string; adId: string; name: string; previewUrl?: string } | null>(null);
  const customReady = selectedPeriod !== "custom" || Boolean(appliedCustomRange);
  const queryInput = useMemo(() => selectedPeriod ? { token, period: selectedPeriod, dateRange: selectedPeriod === "custom" ? appliedCustomRange : null } : { token }, [token, selectedPeriod, appliedCustomRange]);
  const query = useQuery({
    queryKey: ["share", "public", queryInput],
    queryFn: () => shareApi.publicView(queryInput),
    enabled: token.length > 0 && customReady,
    retry: false,
    refetchInterval: 300000,
  });

  useEffect(() => {
    const initial = query.data?.link;
    if (!initial || selectedPeriod !== null) return;
    const initialRange = initial.customSince && initial.customUntil ? { since: initial.customSince, until: initial.customUntil } : null;
    setSelectedPeriod(initial.period);
    setCustomSince(initial.customSince ?? "");
    setCustomUntil(initial.customUntil ?? "");
    setAppliedCustomRange(initial.period === "custom" ? initialRange : null);
  }, [query.data, selectedPeriod]);

  const activeSnapshot = query.data ? (activeIndex === -1 ? query.data.allSnapshot : query.data.snapshots[Math.min(activeIndex, query.data.snapshots.length - 1)]) : null;
  const adHierarchy = useMemo(() => {
    const campaignsMap = new Map<string, Map<string, SharedAd[]>>();
    (activeSnapshot?.ads ?? []).forEach(item => {
      const campaignName = item.campaignName ?? "Campanha não informada";
      const campaign = campaignsMap.get(campaignName) ?? new Map<string, SharedAd[]>();
      campaign.set(item.adset, [...(campaign.get(item.adset) ?? []), item]);
      campaignsMap.set(campaignName, campaign);
    });
    return Array.from(campaignsMap.entries()).map(([campaignName, adsets]) => ({
      campaignName,
      campaign: aggregateSharedAdMetrics(campaignName, Array.from(adsets.values()).flat()),
      adsets: Array.from(adsets.entries()).map(([adsetName, ads]) => ({ adsetName, adset: aggregateSharedAdMetrics(adsetName, ads), ads })),
    }));
  }, [activeSnapshot?.ads]);
  const creativePreviewQuery = useQuery({
    queryKey: ["share", "preview", token, previewAd?.accountId, previewAd?.adId],
    queryFn: () => shareApi.publicCreativePreview({ token, accountId: previewAd?.accountId ?? "", adId: previewAd?.adId ?? "", adFormat: "MOBILE_FEED_STANDARD" }),
    enabled: Boolean(previewAd?.accountId && previewAd?.adId && token),
    retry: false,
  });

  if (query.isLoading && !query.data) return <div className="shared-shell"><div className="share-empty"><RefreshCw className="animate-spin" size={18} /> Carregando visão compartilhada...</div></div>;
  if (query.isError || !query.data || !activeSnapshot) return <div className="shared-shell"><div className="shared-error"><AlertTriangle size={26} /><h1>Link indisponível</h1><p>Este link não existe, expirou ou foi revogado pelo gestor.</p></div></div>;

  const { link, snapshots } = query.data;
  const active = activeSnapshot;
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
  function changePeriod(next: Period) { setSelectedPeriod(next); setActiveIndex(0); setAppliedCustomRange(null); setExpandedCampaigns(new Set()); setExpandedAdsets(new Set()); }
  function applyCustomPeriod() { if (!customSince || !customUntil) { toast.warning("Informe a data inicial e a data final."); return; } if (customSince > customUntil) { toast.warning("A data inicial deve ser anterior à final."); return; } setAppliedCustomRange({ since: customSince, until: customUntil }); toast.success("Período aplicado"); }
  function toggleCampaign(campaignName: string) { setExpandedCampaigns(current => { const next = new Set(current); if (next.has(campaignName)) next.delete(campaignName); else next.add(campaignName); return next; }); }
  function toggleAdset(key: string) { setExpandedAdsets(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; }); }
  function expandAllHierarchy() { setExpandedCampaigns(new Set(adHierarchy.map(item => item.campaignName))); setExpandedAdsets(new Set(adHierarchy.flatMap(campaign => campaign.adsets.map(item => `${campaign.campaignName}::${item.adsetName}`)))); }
  function collapseAllHierarchy() { setExpandedCampaigns(new Set()); setExpandedAdsets(new Set()); }
  function previewAccountId(ad: SharedAd) { if (active.accountId !== ALL_ACCOUNTS_ID) return active.accountId; return snapshots.find(snapshot => snapshot.ads.some(item => item.id === ad.id))?.accountId ?? ""; }
  function openPreviewInNewTab() {
    const iframeHtml = creativePreviewQuery.data?.iframeHtml;
    if (!iframeHtml) return;
    const previewWindow = window.open("", "_blank");
    if (!previewWindow) { toast.warning("O navegador bloqueou a nova guia. Permita pop-ups para abrir o preview."); return; }
    previewWindow.opener = null;
    previewWindow.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Preview · ${previewAd?.name ?? "Criativo"}</title><style>html,body{margin:0;min-height:100%;background:#070e1a;color:#e8eef8;font-family:Arial,sans-serif}body{display:grid;place-items:center;padding:28px;box-sizing:border-box}.preview{width:min(420px,100%);min-height:420px;overflow:hidden;border-radius:14px;background:#fff;box-shadow:0 24px 70px rgba(0,0,0,.45)}</style></head><body><main class="preview">${iframeHtml}</main></body></html>`);
    previewWindow.document.close();
  }

    return <div className="shared-shell"><header className="shared-header"><div className="brand-lockup"><div className="brand-mark"><img src={BRAND_LOGO_URL} alt="Leadsmov" /></div><div><p className="brand-name">Leads<span>mov</span></p><p className="brand-subtitle">VISÃO COMPARTILHADA</p></div></div><span className="shared-readonly"><Eye size={14} /> Somente leitura</span></header><main className="shared-content"><div className="shared-hero"><div><p className="section-eyebrow">Relatório personalizado</p><h1>{link.name}</h1><p>Performance das contas selecionadas · {periodLabel(selectedPeriod ?? link.period, currentRange ?? (link.customSince && link.customUntil ? { since: link.customSince, until: link.customUntil } : null))}</p></div><span className="shared-live"><span className="pulse-dot" /> {active.connection === "live" ? "Dados live da Meta" : "Snapshot"}</span></div>
    <section className="shared-period-panel"><div><p className="section-eyebrow">Período de análise</p><h2>Escolha a janela que deseja visualizar</h2><p>O período salvo pelo gestor é apenas a visualização padrão. Você pode alterar sem sair do escopo deste link.</p></div><div className="shared-period-controls"><select value={selectedPeriod ?? link.period} onChange={event => changePeriod(event.target.value as Period)}><option value="last_7d">Últimos 7 dias</option><option value="last_30d">Últimos 30 dias</option><option value="last_90d">Últimos 90 dias</option><option value="this_month">Este mês</option><option value="custom">Personalizado</option></select>{selectedPeriod === "custom" && <><input type="date" value={customSince} onChange={event => setCustomSince(event.target.value)} /><span>até</span><input type="date" value={customUntil} onChange={event => setCustomUntil(event.target.value)} /><button className="shared-apply" disabled={!customSince || !customUntil || customSince > customUntil} onClick={applyCustomPeriod}><CheckCircle2 size={14} /> Aplicar</button></>}</div></section>
    {link.settings.allowAccountSwitch && snapshots.length > 1 && <div className="shared-account-selector"><label>Conta de anúncios</label><AccountSearchSelect accounts={[{ id: ALL_ACCOUNTS_ID, name: "Todas as contas" }, ...snapshots.map(snapshot => ({ id: snapshot.accountId, name: snapshot.accountName }))]} value={active.accountId} onChange={accountId => setActiveIndex(accountId === ALL_ACCOUNTS_ID ? -1 : Math.max(0, snapshots.findIndex(snapshot => snapshot.accountId === accountId)))} /></div>}
    {customPending ? <section className="shared-panel shared-custom-empty"><CheckCircle2 size={24} /><h2>Escolha e aplique um período</h2><p>As métricas serão atualizadas depois que você informar as duas datas e clicar em Aplicar.</p></section> : <><div className="shared-account"><span>Conta autorizada</span><strong>{active.accountName}</strong><small>Última sincronização: {active.lastSyncedAt ? new Date(active.lastSyncedAt).toLocaleString("pt-BR") : "não disponível"}{query.isFetching ? " · Atualizando período..." : ""}</small></div><section className="shared-metrics"><Metric label="Amount spent" value={money.format(totalSpend)} icon={WalletCards} /><Metric label="Impressions" value={integer.format(totalImpressions)} icon={BarChart3} /><Metric label="Clicks (all)" value={integer.format(totalClicks)} icon={MousePointer2} /><Metric label="CTR (all)" value={`${percent.format(ctr)}%`} icon={Gauge} /><Metric label="Resultados" value={totalResults ? integer.format(totalResults) : "N/A"} icon={Link2} /><Metric label="Conversas iniciadas" value={totalConversations ? integer.format(totalConversations) : "N/A"} icon={Link2} /></section><section className="shared-panel"><div className="shared-panel-heading"><div><p className="section-eyebrow">Resumo executivo</p><h2>Campanhas em foco</h2></div><span>{active.campaigns.length} campanhas · {periodLabel(selectedPeriod ?? link.period, currentRange)}</span></div><div className="shared-table-wrap"><table><thead><tr><th>Campanha</th><th>Amount spent</th><th>Impressions</th><th>Clicks (all)</th><th>CTR (all)</th><th>Resultados</th><th>Conversas iniciadas</th></tr></thead><tbody>{active.campaigns.map(item => <tr key={item.id ?? item.name}><td><strong>{item.name}</strong></td><td>{money.format(item.amountSpent)}</td><td>{integer.format(item.impressions)}</td><td>{integer.format(item.allClicks)}</td><td>{percent.format(item.ctr)}%</td><td>{metricValue(item.results)}</td><td>{metricValue(item.conversations)}</td></tr>)}</tbody></table></div>{!active.campaigns.length && <div className="share-empty">Nenhuma campanha retornou dados neste período.</div>}</section>{link.settings.showAds && <section className="shared-panel shared-hierarchy-panel"><div className="shared-panel-heading"><div><p className="section-eyebrow">Estrutura de entrega</p><h2>Campanhas em cascata</h2><p className="shared-panel-description">Navegue como no Gerenciador de Anúncios: Campanha → Conjunto → Anúncio.</p></div><span>{adHierarchy.length} campanhas · {active.ads.length} anúncios</span></div><div className="shared-hierarchy-toolbar"><div className="shared-hierarchy-path"><Layers3 size={14} /><b>Campanha</b><ChevronDown size={11} /><b>Conjunto</b><ChevronDown size={11} /><b>Anúncio</b></div><div className="shared-hierarchy-actions"><button className="shared-action-button" onClick={expandAllHierarchy}>Expandir tudo</button><button className="shared-action-button" onClick={collapseAllHierarchy}>Recolher tudo</button></div></div><div className="shared-table-wrap"><table className="shared-hierarchy-table"><thead><tr><th>Estrutura</th><th>Status</th><th>Amount spent</th><th>Impressions</th><th>Clicks (all)</th><th>CTR (all)</th><th>Resultados</th><th>Conversas iniciadas</th><th>Preview</th><th>Leitura</th></tr></thead><tbody>{adHierarchy.length === 0 && <tr><td colSpan={10} className="shared-hierarchy-empty">Nenhum anúncio retornou dados neste período.</td></tr>}{adHierarchy.map(({ campaignName, campaign, adsets }) => { const campaignOpen = expandedCampaigns.has(campaignName); return <Fragment key={campaignName}><tr className="shared-hierarchy-row shared-campaign-row"><td><button className="shared-hierarchy-toggle" onClick={() => toggleCampaign(campaignName)} aria-expanded={campaignOpen}><ChevronDown size={14} className={campaignOpen ? "shared-chevron open" : "shared-chevron"} /><span className="shared-hierarchy-icon campaign"><Layers3 size={13} /></span><span><strong>{campaignName}</strong><small>Campanha · {adsets.length} {adsets.length === 1 ? "conjunto" : "conjuntos"}</small></span></button></td><td><span className="shared-status"><span />{campaign.status === "active" ? "Ativa" : "Pausada"}</span></td><td>{money.format(campaign.amountSpent)}</td><td>{integer.format(campaign.impressions)}</td><td>{integer.format(campaign.allClicks)}</td><td>{percent.format(campaign.ctr)}%</td><td>{metricValue(campaign.results)}</td><td>{metricValue(campaign.conversations)}</td><td><span className="shared-count-badge">{adsets.reduce((sum, item) => sum + item.ads.length, 0)} ads</span></td><td><span className="shared-level-label">Nível 01</span></td></tr>{campaignOpen && adsets.map(({ adsetName, adset, ads }) => { const adsetKey = `${campaignName}::${adsetName}`; const adsetOpen = expandedAdsets.has(adsetKey); return <Fragment key={adsetKey}><tr className="shared-hierarchy-row shared-adset-row"><td><button className="shared-hierarchy-toggle shared-level-adset" onClick={() => toggleAdset(adsetKey)} aria-expanded={adsetOpen}><ChevronDown size={13} className={adsetOpen ? "shared-chevron open" : "shared-chevron"} /><span className="shared-hierarchy-icon adset"><CircleDot size={12} /></span><span><strong>{adsetName}</strong><small>Conjunto · {ads.length} {ads.length === 1 ? "anúncio" : "anúncios"}</small></span></button></td><td><span className="shared-status"><span />{adset.status === "active" ? "Ativo" : "Pausado"}</span></td><td>{money.format(adset.amountSpent)}</td><td>{integer.format(adset.impressions)}</td><td>{integer.format(adset.allClicks)}</td><td>{percent.format(adset.ctr)}%</td><td>{metricValue(adset.results)}</td><td>{metricValue(adset.conversations)}</td><td><span className="shared-count-badge">{ads.length} ads</span></td><td><span className="shared-level-label">Nível 02</span></td></tr>{adsetOpen && ads.map(ad => <tr className="shared-hierarchy-row shared-ad-row" key={`${ad.id ?? ad.name}-${ad.adset}`}><td><div className="shared-ad-name"><span className="shared-ad-indent" /><span className="shared-hierarchy-icon ad"><Zap size={12} /></span><span><strong>{ad.name}</strong><small>Anúncio · {ad.campaignName ?? "Campanha não informada"}</small></span></div></td><td><span className="shared-status"><span />{ad.status === "active" ? "Ativo" : "Pausado"}</span></td><td>{money.format(ad.amountSpent)}</td><td>{integer.format(ad.impressions)}</td><td>{integer.format(ad.allClicks)}</td><td>{percent.format(ad.ctr)}%</td><td>{metricValue(ad.results)}</td><td>{metricValue(ad.conversations)}</td><td>{ad.id && previewAccountId(ad) ? <button className="shared-preview-button" onClick={() => setPreviewAd({ accountId: previewAccountId(ad), adId: ad.id!, name: ad.name, previewUrl: ad.previewUrl })}><Eye size={13} /> Visualizar</button> : <span className="shared-muted">N/A</span>}</td><td><span className={`shared-confidence ${ad.confidence}`}>{ad.confidence === "strong" ? "Sinal forte" : ad.confidence === "medium" ? "Monitorar" : "Amostra pequena"}</span></td></tr>)}</Fragment>; })}</Fragment>; })}</tbody></table></div></section>}{link.settings.showRecommendations && <section className="shared-panel"><div className="shared-panel-heading"><div><p className="section-eyebrow">Leitura de performance</p><h2>Recomendações para esta visão</h2></div><span>Resumo objetivo</span></div><div className="shared-recommendations">{sharedRecommendations.map((item, index) => <div className="shared-recommendation" key={item}><span>0{index + 1}</span><p>{item}</p></div>)}</div></section>}</>}</main>{previewAd && <div className="preview-modal-backdrop" role="presentation" onClick={() => setPreviewAd(null)}><section className="preview-modal" role="dialog" aria-modal="true" aria-labelledby="shared-creative-preview-title" onClick={event => event.stopPropagation()}><div className="preview-modal-header"><div><p className="section-eyebrow">Preview via Meta Graph API</p><h2 id="shared-creative-preview-title">{previewAd.name}</h2><p>Player gerado pelo endpoint /previews do criativo.</p></div><div className="preview-modal-header-actions">{creativePreviewQuery.data?.iframeHtml && <button className="preview-new-tab" onClick={openPreviewInNewTab}><ExternalLink size={14} /> Abrir player em outra aba</button>}{previewAd.previewUrl && <a className="preview-new-tab" href={previewAd.previewUrl} target="_blank" rel="noreferrer"><ArrowUpRight size={14} /> Abrir no Gerenciador</a>}<button className="icon-button" aria-label="Fechar preview" onClick={() => setPreviewAd(null)}><X size={18} /></button></div></div><div className="preview-modal-body">{creativePreviewQuery.isLoading && <div className="preview-loading"><Loader2 size={22} className="animate-spin" /> Gerando player do criativo…</div>}{creativePreviewQuery.isError && <div className="preview-error"><AlertTriangle size={20} /><strong>Não foi possível carregar esta prévia</strong><span>{creativePreviewQuery.error?.message}</span><button className="button-secondary" onClick={() => creativePreviewQuery.refetch()}>Tentar novamente</button></div>}{creativePreviewQuery.data?.iframeHtml && <div className="meta-iframe-shell" dangerouslySetInnerHTML={{ __html: creativePreviewQuery.data.iframeHtml }} />}</div></section></div>}<footer className="shared-footer"><Link2 size={13} /> Link gerenciado pelo Leadsmov · acesso limitado às contas selecionadas</footer></div>;
}
