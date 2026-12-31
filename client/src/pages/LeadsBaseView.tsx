import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, Send, Users } from "lucide-react";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { supabase } from "@/lib/supabase";
import { invokeFunction } from "@/lib/invokeFunction";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";

type LeadRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  conversions_count: number;
  created_at: string;
};

type ConversionRow = {
  id: string;
  lead_id: string | null;
  form_id: string | null;
  page_id: string | null;
  ad_name: string | null;
  adset_name: string | null;
  campaign_name: string | null;
  source: string;
  raw_payload: Record<string, unknown> | null;
  mapped_data: Record<string, unknown> | null;
  converted_at: string | null;
  created_at: string;
};

/** Par (página, formulário) derivado das conversões — base dos filtros dinâmicos. */
type FilterPair = { page_id: string | null; form_id: string | null; count: number };

/** Webhook de destino configurado na área de webhooks. */
type IntegrationRow = { id: string; name: string; url: string; active: boolean; page_ids: string[] };

const PAGE_SIZE = 25;

/** Itens da paginação numerada: páginas clicáveis e marcadores de reticências. */
function buildPageItems(current: number, total: number): Array<number | "gap"> {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages = new Set<number>([1, 2, 3, total - 2, total - 1, total, current - 1, current, current + 1]);
  const sorted = Array.from(pages).filter(page => page >= 1 && page <= total).sort((a, b) => a - b);
  const items: Array<number | "gap"> = [];
  let previous = 0;
  for (const page of sorted) {
    if (previous && page - previous > 1) items.push("gap");
    items.push(page);
    previous = page;
  }
  return items;
}

/** Início do dia (00:00:00.000) no fuso local. */
function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Fim do dia (23:59:59.999) no fuso local. */
function endOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

/**
 * Converte o preset do filtro de período em um intervalo ISO [from, to].
 * Datas "YYYY-MM-DD" do modo personalizado usam o fuso local do navegador.
 */
function resolveDateRange(preset: string, from: string, to: string): { from: string | null; to: string | null } {
  if (!preset) return { from: null, to: null };
  if (preset === "custom") {
    const start = from ? startOfDay(new Date(`${from}T00:00:00`)) : null;
    const end = to ? endOfDay(new Date(`${to}T00:00:00`)) : null;
    return { from: start ? start.toISOString() : null, to: end ? end.toISOString() : null };
  }
  const today = startOfDay(new Date());
  const end = endOfDay(new Date());
  switch (preset) {
    case "today":
      return { from: today.toISOString(), to: end.toISOString() };
    case "yesterday": {
      const day = new Date(today);
      day.setDate(day.getDate() - 1);
      return { from: day.toISOString(), to: endOfDay(day).toISOString() };
    }
    case "week": {
      // Semana começando no domingo (convenção do calendário pt-BR).
      const day = new Date(today);
      day.setDate(day.getDate() - day.getDay());
      return { from: day.toISOString(), to: end.toISOString() };
    }
    case "month": {
      const day = new Date(today.getFullYear(), today.getMonth(), 1);
      return { from: day.toISOString(), to: end.toISOString() };
    }
    case "7d": {
      const day = new Date(today);
      day.setDate(day.getDate() - 6);
      return { from: day.toISOString(), to: end.toISOString() };
    }
    case "30d": {
      const day = new Date(today);
      day.setDate(day.getDate() - 29);
      return { from: day.toISOString(), to: end.toISOString() };
    }
    default:
      return { from: null, to: null };
  }
}

/** Limite de linhas por requisição do PostgREST (supabase/config.toml → max_rows). */
const FETCH_PAGE = 1000;

type QueryPage<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/**
 * Percorre uma consulta em blocos de 1000 linhas. Sem isto, agregações locais
 * (contagens das opções de filtro) são truncadas no limite do PostgREST e os
 * números deixam de fechar com o total de leads.
 */
async function fetchAllRows<T>(query: (from: number, to: number) => QueryPage<T>): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += FETCH_PAGE) {
    const { data, error } = await query(from, from + FETCH_PAGE - 1);
    if (error) return { data: rows, error };
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < FETCH_PAGE) break;
  }
  return { data: rows, error: null };
}

/** Estado da listagem preservado ao sair (ex.: abrir o histórico) e voltar. */
type LeadsBaseState = {
  search: string;
  pageIndex: number;
  filterPageId: string;
  filterFormId: string;
  filterConversions: string;
  filterDatePreset: string;
  filterDateFrom: string;
  filterDateTo: string;
};

const STATE_KEY = "leads-base:state";

function readPersistedState(): LeadsBaseState {
  const fallback: LeadsBaseState = { search: "", pageIndex: 1, filterPageId: "", filterFormId: "", filterConversions: "", filterDatePreset: "", filterDateFrom: "", filterDateTo: "" };
  try {
    const raw = window.sessionStorage.getItem(STATE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LeadsBaseState>;
    const page = Number(parsed.pageIndex);
    return {
      search: typeof parsed.search === "string" ? parsed.search : "",
      pageIndex: Number.isInteger(page) && page > 0 ? page : 1,
      filterPageId: typeof parsed.filterPageId === "string" ? parsed.filterPageId : "",
      filterFormId: typeof parsed.filterFormId === "string" ? parsed.filterFormId : "",
      filterConversions: typeof parsed.filterConversions === "string" ? parsed.filterConversions : "",
      filterDatePreset: typeof parsed.filterDatePreset === "string" ? parsed.filterDatePreset : "",
      filterDateFrom: typeof parsed.filterDateFrom === "string" ? parsed.filterDateFrom : "",
      filterDateTo: typeof parsed.filterDateTo === "string" ? parsed.filterDateTo : "",
    };
  } catch {
    return fallback;
  }
}

export default function LeadsBaseView() {
  const [, navigate] = useLocation();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [persisted] = useState(readPersistedState);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [search, setSearch] = useState(persisted.search);
  const [pageIndex, setPageIndex] = useState(persisted.pageIndex);
  const [filterPageId, setFilterPageId] = useState(persisted.filterPageId);
  const [filterFormId, setFilterFormId] = useState(persisted.filterFormId);
  const [filterConversions, setFilterConversions] = useState(persisted.filterConversions);
  const [filterDatePreset, setFilterDatePreset] = useState(persisted.filterDatePreset);
  const [filterDateFrom, setFilterDateFrom] = useState(persisted.filterDateFrom);
  const [filterDateTo, setFilterDateTo] = useState(persisted.filterDateTo);
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [leadTotal, setLeadTotal] = useState(0);
  const [conversions, setConversions] = useState<ConversionRow[]>([]);
  const [pageNames, setPageNames] = useState<Record<string, string>>({});
  const [formNames, setFormNames] = useState<Record<string, string>>({});
  const [pairs, setPairs] = useState<FilterPair[]>([]);
  const [conversionOptions, setConversionOptions] = useState<{ count: number; leads: number }[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [resending, setResending] = useState<string | null>(null);
  const [leadsLoading, setLeadsLoading] = useState(false);

  const loadLeads = useCallback(async (ws: string, page: number, pageFilter: string, formFilter: string, conversionsFilter: string, dateFrom: string | null, dateTo: string | null) => {
    setLeadsLoading(true);
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    // O join embutido em `conversions` filtra os leads que possuem conversão na
    // página/form selecionados. As colunas embutidas precisam estar no select.
    let leadQuery = supabase
      .from("leads")
      .select("id,name,email,phone,conversions_count,created_at,conversions!inner(page_id,form_id)", { count: "exact" })
      .eq("workspace_id", ws);
    if (pageFilter) leadQuery = leadQuery.eq("conversions.page_id", pageFilter);
    if (formFilter) leadQuery = leadQuery.eq("conversions.form_id", formFilter);
    if (conversionsFilter) leadQuery = leadQuery.eq("conversions_count", Number(conversionsFilter));
    if (dateFrom) leadQuery = leadQuery.gte("last_conversion_at", dateFrom);
    if (dateTo) leadQuery = leadQuery.lte("last_conversion_at", dateTo);
    const [leadResult, pageResult, formResult, pairResult, integrationResult, countResult] = await Promise.all([
      // Ordena pela última conversão (created_at é só o cadastro do lead, que na
      // importação em lote fica igual para todo mundo).
      leadQuery.order("last_conversion_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).range(from, to),
      supabase.from("pages").select("page_id,name").eq("workspace_id", ws),
      supabase.from("forms").select("form_id,name").eq("workspace_id", ws),
      // Opções de página/formulário: precisa da base inteira, e não só das
      // primeiras 1000 linhas do PostgREST.
      fetchAllRows<{ page_id: string | null; form_id: string | null }>((page_, to_) =>
        supabase.from("conversions").select("page_id,form_id").eq("workspace_id", ws).range(page_, to_)),
      supabase.from("integrations").select("id,name,url,active,page_ids").eq("workspace_id", ws),
      // Opções do filtro de conversões: todas as quantidades existentes na base.
      fetchAllRows<{ conversions_count: number | null }>((page_, to_) =>
        supabase.from("leads").select("conversions_count").eq("workspace_id", ws).range(page_, to_)),
    ]);
    if (leadResult.error) {
      toast.error("Falha ao carregar leads", { description: leadResult.error.message });
      setLeadsLoading(false);
      return;
    }
    const rows = (leadResult.data ?? []) as LeadRow[];
    const ids = rows.map(row => row.id);
    // Conversões apenas dos leads desta página (a lista completa estouraria o
    // limite de linhas e deixaria leads sem "última conversão").
    const convResult = ids.length
      ? await supabase
        .from("conversions")
        .select("id,lead_id,form_id,page_id,ad_name,adset_name,campaign_name,source,raw_payload,mapped_data,converted_at,created_at")
        .eq("workspace_id", ws)
        .in("lead_id", ids)
        .order("converted_at", { ascending: false })
      : { data: [] as ConversionRow[] };
    setLeads(rows);
    setLeadTotal(leadResult.count ?? 0);
    setPageNames(Object.fromEntries((pageResult.data ?? []).map(row => [row.page_id, row.name ?? row.page_id])));
    setFormNames(Object.fromEntries((formResult.data ?? []).map(row => [row.form_id, row.name ?? row.form_id])));
    setConversions((convResult.data ?? []) as ConversionRow[]);
    setIntegrations((integrationResult.data ?? []) as IntegrationRow[]);
    const grouped = new Map<string, FilterPair>();
    for (const row of pairResult.data) {
      const key = `${row.page_id ?? ""}::${row.form_id ?? ""}`;
      const entry = grouped.get(key) ?? { page_id: row.page_id, form_id: row.form_id, count: 0 };
      entry.count += 1;
      grouped.set(key, entry);
    }
    setPairs(Array.from(grouped.values()));
    // Opções do filtro de conversões: apenas as quantidades existentes na base
    // (ex.: se o lead com mais conversões tem 2, o seletor vai até 2x).
    const conversionCounts = new Map<number, number>();
    for (const row of countResult.data) {
      const value = row.conversions_count ?? 0;
      conversionCounts.set(value, (conversionCounts.get(value) ?? 0) + 1);
    }
    setConversionOptions(
      Array.from(conversionCounts.entries())
        .map(([count, leads]) => ({ count, leads }))
        .sort((a, b) => a.count - b.count),
    );
    setLeadsLoading(false);
  }, []);

  // Garante um workspace para o usuário autenticado (as Edge Functions exigem vínculo).
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.rpc("ensure_workspace");
      if (cancelled) return;
      if (error) {
        toast.error("Não foi possível preparar o workspace", { description: error.message });
        return;
      }
      setWorkspaceId(data as string);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const dateRange = useMemo(() => resolveDateRange(filterDatePreset, filterDateFrom, filterDateTo), [filterDatePreset, filterDateFrom, filterDateTo]);

  useEffect(() => {
    if (!workspaceId) return;
    void loadLeads(workspaceId, pageIndex, filterPageId, filterFormId, filterConversions, dateRange.from, dateRange.to);
  }, [workspaceId, pageIndex, filterPageId, filterFormId, filterConversions, dateRange, loadLeads]);

  // Mantém filtros, busca e página ao sair da tela (ex.: abrir um histórico).
  useEffect(() => {
    try {
      window.sessionStorage.setItem(STATE_KEY, JSON.stringify({ search, pageIndex, filterPageId, filterFormId, filterConversions, filterDatePreset, filterDateFrom, filterDateTo }));
    } catch {
      /* sessionStorage indisponível: segue sem persistir */
    }
  }, [search, pageIndex, filterPageId, filterFormId, filterConversions, filterDatePreset, filterDateFrom, filterDateTo]);

  // Opções do filtro de páginas: apenas páginas que têm leads; se um formulário
  // estiver selecionado, restringe às páginas que contêm esse formulário.
  const pageOptions = useMemo(() => {
    const allowedForms = filterFormId ? new Set([filterFormId]) : null;
    const counts = new Map<string, number>();
    for (const pair of pairs) {
      if (!pair.page_id) continue;
      if (allowedForms && !(pair.form_id && allowedForms.has(pair.form_id))) continue;
      counts.set(pair.page_id, (counts.get(pair.page_id) ?? 0) + pair.count);
    }
    return Array.from(counts.entries())
      .map(([id, count]) => ({ id, name: pageNames[id] ?? id, count }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [pairs, filterFormId, pageNames]);

  // Opções do filtro de formulários: apenas formulários que têm leads; se uma
  // página estiver selecionada, restringe aos formulários dessa página.
  const formOptions = useMemo(() => {
    const allowedPage = filterPageId || null;
    const counts = new Map<string, number>();
    for (const pair of pairs) {
      if (!pair.form_id) continue;
      if (allowedPage && pair.page_id !== allowedPage) continue;
      counts.set(pair.form_id, (counts.get(pair.form_id) ?? 0) + pair.count);
    }
    return Array.from(counts.entries())
      .map(([id, count]) => ({ id, name: formNames[id] ?? id, count }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [pairs, filterPageId, formNames]);

  const handlePageChange = (value: string) => {
    setFilterPageId(value);
    setPageIndex(1);
    // Ao escolher a página, descarta o formulário se ele não pertencer a ela.
    if (value && filterFormId && !pairs.some(pair => pair.page_id === value && pair.form_id === filterFormId)) {
      setFilterFormId("");
    }
  };

  const handleFormChange = (value: string) => {
    setFilterFormId(value);
    setPageIndex(1);
    // Ao escolher o formulário, descarta a página se ela não contiver o formulário.
    if (value && filterPageId && !pairs.some(pair => pair.page_id === filterPageId && pair.form_id === value)) {
      setFilterPageId("");
    }
  };

  const handleConversionsChange = (value: string) => {
    setFilterConversions(value);
    setPageIndex(1);
  };

  const handleDatePresetChange = (value: string) => {
    setFilterDatePreset(value);
    setPageIndex(1);
    // Presets já resolvem o intervalo; as datas só valem no modo personalizado.
    if (value !== "custom") {
      setFilterDateFrom("");
      setFilterDateTo("");
    }
  };

  const resetFilters = () => {
    setFilterPageId("");
    setFilterFormId("");
    setFilterConversions("");
    setFilterDatePreset("");
    setFilterDateFrom("");
    setFilterDateTo("");
    setPageIndex(1);
  };

  const openHistory = (leadId: string) => navigate(`/lead/${leadId}?from=leads-base`);

  const conversionsByLead = useMemo(() => {
    const map = new Map<string, ConversionRow[]>();
    for (const conversion of conversions) {
      if (!conversion.lead_id) continue;
      const list = map.get(conversion.lead_id) ?? [];
      list.push(conversion);
      map.set(conversion.lead_id, list);
    }
    return map;
  }, [conversions]);

  // Webhooks ativos que cobrem as páginas do lead (lista vazia de páginas = todas).
  const webhooksForLead = useCallback((leadId: string) => {
    const pages = new Set((conversionsByLead.get(leadId) ?? []).map(row => row.page_id).filter((value): value is string => Boolean(value)));
    return integrations.filter(item => item.active && (item.page_ids.length === 0 || item.page_ids.some(pageId => pages.has(pageId))));
  }, [conversionsByLead, integrations]);

  // Reenvia o lead para todos os webhooks ativos que cobrem as páginas dele.
  const resendLead = useCallback(async (lead: LeadRow) => {
    if (!workspaceId) return;
    const targets = webhooksForLead(lead.id);
    if (!targets.length) {
      toast.error("Sem webhook para este lead", { description: "Nenhum webhook ativo cobre a página deste lead." });
      return;
    }
    const label = lead.name ?? lead.email ?? lead.phone ?? lead.id;
    setResending(lead.id);
    try {
      const results = await Promise.all(targets.map(target => invokeFunction<{ ok: boolean; status: number; response: string }>("webhook-test", {
        workspace_id: workspaceId,
        integration_id: target.id,
        lead_id: lead.id,
      })));
      const delivered = results.filter(result => result.ok).length;
      if (delivered === results.length) {
        toast.success("Lead reenviado", { description: `${delivered} webhook(s) entregaram · ${label}` });
      } else {
        toast.error("Alguns envios falharam", { description: `${delivered}/${results.length} entregues · ${label}` });
      }
    } catch (error) {
      toast.error("Falha ao reenviar o lead", { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setResending(null);
    }
  }, [workspaceId, webhooksForLead]);

  const filteredLeads = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    if (!query) return leads;
    return leads.filter(lead => `${lead.name ?? ""} ${lead.email ?? ""} ${lead.phone ?? ""}`.toLocaleLowerCase("pt-BR").includes(query));
  }, [leads, search]);

  const totalPages = Math.max(1, Math.ceil(leadTotal / PAGE_SIZE));
  const filtersActive = Boolean(filterPageId || filterFormId || filterConversions || filterDatePreset);

  if (authLoading) {
    return <section className="settings-page"><div className="settings-loading"><RefreshCw className="animate-spin" size={18} /> Validando acesso...</div></section>;
  }
  if (!isAuthenticated) {
    return <section className="settings-page"><div className="settings-login"><Users size={30} /><h2>Base de leads protegida</h2><p>Entre para acompanhar os contatos recebidos pelas suas Páginas.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para continuar</button></div></section>;
  }

  return <section className="settings-page" id="leads-base">
    <div className="page-heading">
      <div>
        <p className="section-eyebrow">Meta Leads Ads</p>
        <h2 className="page-title">Base de leads</h2>
        <p className="section-detail">Todo contato recebido pelas Páginas conectadas, com o histórico de conversões de cada lead.</p>
      </div>
    </div>

    <div className="panel settings-card">
      <div className="share-list-header">
        <Users size={18} />
        <div><h3>Contatos recebidos</h3><p>{leadTotal} leads {filtersActive ? "no filtro" : "no total"} · página de {PAGE_SIZE} registros.</p></div>
        {workspaceId && <button className="button-secondary small" onClick={() => loadLeads(workspaceId, pageIndex, filterPageId, filterFormId, filterConversions, dateRange.from, dateRange.to)} disabled={leadsLoading}><RefreshCw size={14} /> Atualizar</button>}
      </div>

      <label className="share-label"><span>Buscar lead</span><div className="search-wrap"><Search size={15} /><input className="share-input" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nome, e-mail ou telefone (na página atual)" /></div></label>

      <div className="lead-filters">
        <label className="share-label"><span>Página</span>
          <select className="filter-select" value={filterPageId} onChange={event => handlePageChange(event.target.value)}>
            <option value="">Todas as páginas com leads</option>
            {pageOptions.map(option => <option key={option.id} value={option.id}>{option.name} ({option.count})</option>)}
          </select>
        </label>
        <label className="share-label"><span>Formulário</span>
          <select className="filter-select" value={filterFormId} onChange={event => handleFormChange(event.target.value)}>
            <option value="">Todos os formulários</option>
            {formOptions.map(option => <option key={option.id} value={option.id}>{option.name} ({option.count})</option>)}
          </select>
        </label>
        <label className="share-label"><span>Conversões</span>
          <select className="filter-select" value={filterConversions} onChange={event => handleConversionsChange(event.target.value)}>
            <option value="">Qualquer quantidade</option>
            {conversionOptions.map(option => <option key={option.count} value={option.count}>{option.count}x ({option.leads})</option>)}
          </select>
        </label>
        <label className="share-label"><span>Período</span>
          <select className="filter-select" value={filterDatePreset} onChange={event => handleDatePresetChange(event.target.value)}>
            <option value="">Qualquer data</option>
            <option value="today">Hoje</option>
            <option value="yesterday">Ontem</option>
            <option value="week">Esta semana</option>
            <option value="month">Este mês</option>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
            <option value="custom">Intervalo personalizado</option>
          </select>
        </label>
        {filterDatePreset === "custom" && <>
          <label className="share-label"><span>De</span>
            <input type="date" className="filter-select" value={filterDateFrom} onChange={event => { setFilterDateFrom(event.target.value); setPageIndex(1); }} />
          </label>
          <label className="share-label"><span>Até</span>
            <input type="date" className="filter-select" value={filterDateTo} onChange={event => { setFilterDateTo(event.target.value); setPageIndex(1); }} />
          </label>
        </>}
        <div className="filter-reset">
          <button className="button-secondary small" onClick={resetFilters} disabled={!filtersActive}>Limpar filtros</button>
        </div>
      </div>

      {!workspaceId ? <div className="share-empty"><RefreshCw className="animate-spin" size={22} /><p>Preparando workspace...</p></div> : leadsLoading ? <p className="share-empty">Carregando base de leads…</p> : filteredLeads.length ? <>
        <div className="shared-table-wrap pt-4">
          <table>
            <thead ><tr><th>Lead</th><th>Conversões</th><th>Última conversão</th><th>Detalhes</th></tr></thead>
            <tbody>
              {filteredLeads.map(lead => {
                const leadConversions = conversionsByLead.get(lead.id) ?? [];
                const last = leadConversions[0];
                const lastPageName = last?.page_id ? pageNames[last.page_id] ?? last.page_id : "";
                const lastFormName = last?.form_id ? formNames[last.form_id] ?? last.form_id : "";
                const lastLabel = [lastPageName, lastFormName].filter(Boolean).join(" - ");
                const webhookCount = webhooksForLead(lead.id).length;
                return <tr key={lead.id}>
                  <td>
                    <button className="lead-name" onClick={() => openHistory(lead.id)} title="Ver histórico do lead">
                      <strong>{lead.name || lead.email || lead.phone || "Lead"}</strong>
                      <small>{lead.email || lead.phone || "Sem contato"}</small>
                    </button>
                  </td>
                  <td>{lead.conversions_count}</td>
                  <td>{last ? new Date(last.converted_at ?? last.created_at).toLocaleString("pt-BR") : "—"} <small>{lastLabel || last?.campaign_name || ""}</small></td>
                  <td>
                    <div className="lead-actions">
                      <button className="button-secondary small" onClick={() => openHistory(lead.id)}>Ver histórico</button>
                      <button
                        className="button-primary small"
                        disabled={!webhookCount || resending === lead.id}
                        onClick={() => void resendLead(lead)}
                        title={webhookCount ? `Reenviar para ${webhookCount} webhook(s) ativo(s) desta página` : "Nenhum webhook ativo configurado para a página deste lead"}
                      >
                        <Send size={12} /> {resending === lead.id ? "Enviando..." : "Reenviar"}
                      </button>
                    </div>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <div className="leads-pagination">
          <span>Página {pageIndex} de {totalPages} · {leadTotal} leads</span>
          <nav className="pagination-nav" aria-label="Paginação da base de leads">
            <button className="pagination-cell" aria-label="Primeira página" disabled={pageIndex <= 1} onClick={() => setPageIndex(1)}>«</button>
            {buildPageItems(pageIndex, totalPages).map((item, index) => item === "gap"
              ? <span key={`gap-${index}`} className="pagination-cell is-gap">…</span>
              : <button key={item} className={`pagination-cell${item === pageIndex ? " is-active" : ""}`} aria-current={item === pageIndex ? "page" : undefined} onClick={() => setPageIndex(item)}>{item}</button>)}
            <button className="pagination-cell" aria-label="Última página" disabled={pageIndex >= totalPages} onClick={() => setPageIndex(totalPages)}>»</button>
          </nav>
        </div>
      </> : <div className="share-empty"><Users size={25} /><p>{search ? "Nenhum lead corresponde à busca nesta página." : filtersActive ? "Nenhum lead encontrado para os filtros selecionados." : "Nenhum lead recebido ainda. Aguarde novos envios ou rode a reconciliação em Páginas conectadas."}</p></div>}
    </div>
  </section>;
}
