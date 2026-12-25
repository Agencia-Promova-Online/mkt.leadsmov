import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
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
  campaign_name: string | null;
  source: string;
  created_at: string;
};

const PAGE_SIZE = 25;

export default function LeadsBaseView() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [pageIndex, setPageIndex] = useState(1);
  const [expandedLeadId, setExpandedLeadId] = useState<string | null>(null);
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [leadTotal, setLeadTotal] = useState(0);
  const [conversions, setConversions] = useState<ConversionRow[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);

  const loadLeads = useCallback(async (ws: string, page: number) => {
    setLeadsLoading(true);
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, error, count } = await supabase
      .from("leads")
      .select("id,name,email,phone,conversions_count,created_at", { count: "exact" })
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false })
      .range(from, to);
    if (error) {
      toast.error("Falha ao carregar leads", { description: error.message });
      setLeadsLoading(false);
      return;
    }
    const rows = (data ?? []) as LeadRow[];
    setLeads(rows);
    setLeadTotal(count ?? 0);
    const ids = rows.map(row => row.id);
    if (ids.length) {
      const { data: convData } = await supabase
        .from("conversions")
        .select("id,lead_id,form_id,page_id,ad_name,campaign_name,source,created_at")
        .in("lead_id", ids)
        .order("created_at", { ascending: false });
      setConversions((convData ?? []) as ConversionRow[]);
    } else {
      setConversions([]);
    }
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

  useEffect(() => {
    if (!workspaceId) return;
    void loadLeads(workspaceId, pageIndex);
  }, [workspaceId, pageIndex, loadLeads]);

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

  const filteredLeads = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    if (!query) return leads;
    return leads.filter(lead => `${lead.name ?? ""} ${lead.email ?? ""} ${lead.phone ?? ""}`.toLocaleLowerCase("pt-BR").includes(query));
  }, [leads, search]);

  const totalPages = Math.max(1, Math.ceil(leadTotal / PAGE_SIZE));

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
        <div><h3>Contatos recebidos</h3><p>{leadTotal} leads no total · página de {PAGE_SIZE} registros.</p></div>
        {workspaceId && <button className="button-secondary small" onClick={() => loadLeads(workspaceId, pageIndex)} disabled={leadsLoading}><RefreshCw size={14} /> Atualizar</button>}
      </div>

      <label className="share-label"><span>Buscar lead</span><div className="search-wrap"><Search size={15} /><input className="share-input" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nome, e-mail ou telefone (na página atual)" /></div></label>

      {!workspaceId ? <div className="share-empty"><RefreshCw className="animate-spin" size={22} /><p>Preparando workspace...</p></div> : leadsLoading ? <p className="share-empty">Carregando base de leads…</p> : filteredLeads.length ? <>
        <div className="shared-table-wrap">
          <table>
            <thead><tr><th>Lead</th><th>Conversões</th><th>Última conversão</th><th>Detalhes</th></tr></thead>
            <tbody>
              {filteredLeads.map(lead => {
                const leadConversions = conversionsByLead.get(lead.id) ?? [];
                const last = leadConversions[0];
                const expanded = expandedLeadId === lead.id;
                return <tr key={lead.id}>
                  <td>
                    <button className="lead-name" onClick={() => setExpandedLeadId(expanded ? null : lead.id)}>
                      <strong>{lead.name || lead.email || lead.phone || "Lead"}</strong>
                      <small>{lead.email || lead.phone || "Sem contato"}</small>
                    </button>
                  </td>
                  <td>{lead.conversions_count}</td>
                  <td>{last ? new Date(last.created_at).toLocaleString("pt-BR") : "—"}<small>{last?.campaign_name ?? last?.form_id ?? ""}</small></td>
                  <td>
                    <button className="button-secondary small" onClick={() => setExpandedLeadId(expanded ? null : lead.id)}>{expanded ? "Ocultar" : "Ver histórico"}</button>
                    {expanded && <div className="lead-details">
                      <p><b>Recebido:</b> {new Date(lead.created_at).toLocaleString("pt-BR")}</p>
                      {leadConversions.length ? <><h4>Histórico de conversões</h4><ol>{leadConversions.map(conversion => <li key={conversion.id}>
                        <b>{conversion.campaign_name ?? conversion.ad_name ?? "Conversão"}</b> — {conversion.form_id ?? "formulário não informado"} · {conversion.source} · {new Date(conversion.created_at).toLocaleString("pt-BR")}
                      </li>)}</ol></> : <p>Nenhuma conversão registrada.</p>}
                    </div>}
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <div className="leads-pagination">
          <span>Página {pageIndex} de {totalPages} · {leadTotal} leads</span>
          <div>
            <button className="button-secondary small" disabled={pageIndex <= 1} onClick={() => setPageIndex(value => Math.max(1, value - 1))}>Anterior</button>
            <button className="button-secondary small" disabled={pageIndex >= totalPages} onClick={() => setPageIndex(value => value + 1)}>Próxima</button>
          </div>
        </div>
      </> : <div className="share-empty"><Users size={25} /><p>{search ? "Nenhum lead corresponde à busca nesta página." : "Nenhum lead recebido ainda. Aguarde novos envios ou rode a reconciliação em Páginas conectadas."}</p></div>}
    </div>
  </section>;
}
