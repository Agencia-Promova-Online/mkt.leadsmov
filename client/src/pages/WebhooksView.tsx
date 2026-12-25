import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw, Search, Send, ShieldCheck, Trash2, Webhook } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { invokeFunction } from "@/lib/invokeFunction";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";

type PageRow = { page_id: string; name: string | null; discovery_status: string };

type IntegrationRow = {
  id: string;
  name: string;
  url: string;
  active: boolean;
  page_ids: string[];
  created_at: string;
};

type LeadRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  conversions_count: number;
  updated_at: string;
};

/** Remove caracteres que quebrariam o filtro `or` do PostgREST. */
function sanitizeSearch(value: string): string {
  return value.replace(/[,()*%\\]/g, " ").replace(/\s+/g, " ").trim();
}

export default function WebhooksView() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [pages, setPages] = useState<PageRow[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Formulário de criação.
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [selectedPages, setSelectedPages] = useState<string[]>([]);

  // Área de teste e reenvio.
  const [selectedIntegrationId, setSelectedIntegrationId] = useState<string>("");
  const [leadQuery, setLeadQuery] = useState("");
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const load = useCallback(async (ws: string) => {
    setLoading(true);
    const [pageResult, integrationResult] = await Promise.all([
      supabase
        .from("pages")
        .select("page_id,name,discovery_status")
        .eq("workspace_id", ws)
        .eq("discovery_status", "present")
        .order("name", { ascending: true }),
      supabase
        .from("integrations")
        .select("id,name,url,active,page_ids,created_at")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false }),
    ]);
    if (pageResult.error) toast.error("Falha ao carregar páginas", { description: pageResult.error.message });
    if (integrationResult.error) toast.error("Falha ao carregar webhooks", { description: integrationResult.error.message });
    setPages((pageResult.data ?? []) as PageRow[]);
    setIntegrations((integrationResult.data ?? []) as IntegrationRow[]);
    setLoading(false);
  }, []);

  // Garante um workspace para o usuário autenticado (padrão do Meta Leads).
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
    void load(workspaceId);
  }, [workspaceId, load]);

  const togglePage = (pageId: string) =>
    setSelectedPages(current => (current.includes(pageId) ? current.filter(item => item !== pageId) : [...current, pageId]));

  const createWebhook = useCallback(async () => {
    if (!workspaceId) return;
    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    if (!trimmedName || !trimmedUrl) {
      toast.error("Informe nome e URL do webhook");
      return;
    }
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      toast.error("A URL deve começar com http:// ou https://");
      return;
    }
    setBusy("create");
    const { data, error } = await supabase
      .from("integrations")
      .insert({ workspace_id: workspaceId, name: trimmedName, url: trimmedUrl, active: true, page_ids: selectedPages })
      .select("id,name,url,active,page_ids,created_at")
      .single();
    setBusy(null);
    if (error) {
      toast.error("Não foi possível criar o webhook", { description: error.message });
      return;
    }
    setIntegrations(prev => [data as IntegrationRow, ...prev]);
    setName("");
    setUrl("");
    setSelectedPages([]);
    toast.success("Webhook criado", { description: trimmedName });
  }, [workspaceId, name, url, selectedPages]);

  const toggleActive = useCallback(async (integration: IntegrationRow) => {
    setBusy(`active:${integration.id}`);
    const { error } = await supabase.from("integrations").update({ active: !integration.active }).eq("id", integration.id);
    setBusy(null);
    if (error) {
      toast.error("Não foi possível alterar o webhook", { description: error.message });
      return;
    }
    setIntegrations(prev => prev.map(item => (item.id === integration.id ? { ...item, active: !item.active } : item)));
  }, []);

  const removeWebhook = useCallback(async (integration: IntegrationRow) => {
    setBusy(`delete:${integration.id}`);
    const { error } = await supabase.from("integrations").delete().eq("id", integration.id);
    setBusy(null);
    if (error) {
      toast.error("Não foi possível remover o webhook", { description: error.message });
      return;
    }
    setIntegrations(prev => prev.filter(item => item.id !== integration.id));
    if (selectedIntegrationId === integration.id) setSelectedIntegrationId("");
    toast.success("Webhook removido", { description: integration.name });
  }, [selectedIntegrationId]);

  const searchLeads = useCallback(async () => {
    if (!workspaceId) return;
    const term = sanitizeSearch(leadQuery);
    if (term.length < 2) {
      toast.error("Digite ao menos 2 caracteres para buscar");
      return;
    }
    setLeadsLoading(true);
    setSearched(true);
    const pattern = `%${term}%`;
    const { data, error } = await supabase
      .from("leads")
      .select("id,name,email,phone,conversions_count,updated_at")
      .eq("workspace_id", workspaceId)
      .or(`name.ilike.${pattern},email.ilike.${pattern},phone.ilike.${pattern}`)
      .order("updated_at", { ascending: false })
      .limit(20);
    setLeadsLoading(false);
    if (error) {
      toast.error("Falha ao buscar leads", { description: error.message });
      return;
    }
    setLeads((data ?? []) as LeadRow[]);
  }, [workspaceId, leadQuery]);

  const resendLead = useCallback(
    async (lead: LeadRow) => {
      if (!workspaceId || !selectedIntegrationId) return;
      setBusy(`send:${lead.id}`);
      try {
        const result = await invokeFunction<{ ok: boolean; status: number; response: string }>("webhook-test", {
          workspace_id: workspaceId,
          integration_id: selectedIntegrationId,
          lead_id: lead.id,
        });
        if (result.ok) {
          toast.success("Lead reenviado", { description: `HTTP ${result.status} · ${lead.name ?? lead.email ?? lead.phone ?? lead.id}` });
        } else {
          toast.error("O destino recusou o envio", { description: `HTTP ${result.status} · ${result.response}`.slice(0, 180) });
        }
      } catch (error) {
        toast.error("Falha ao reenviar", { description: error instanceof Error ? error.message : String(error) });
      } finally {
        setBusy(null);
      }
    },
    [workspaceId, selectedIntegrationId]
  );

  if (authLoading) {
    return <section className="settings-page"><div className="settings-loading"><RefreshCw className="animate-spin" size={18} /> Validando acesso...</div></section>;
  }
  if (!isAuthenticated) {
    return <section className="share-page"><div className="shared-error share-login-card"><ShieldCheck size={30} /><h2>Área de webhooks protegida</h2><p>Entre para configurar os destinos de entrega e reenviar leads.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para continuar</button></div></section>;
  }

  const selectedPageNames = pages.filter(page => selectedPages.includes(page.page_id)).map(page => page.name ?? page.page_id);
  const canCreate = name.trim().length >= 2 && /^https?:\/\//i.test(url.trim());

  return <section className="share-page">
    <div className="page-heading">
      <div>
        <p className="section-eyebrow">Integrações de saída</p>
        <h2 className="page-title">Webhooks</h2>
        <p className="section-detail">Envie cada nova conversão para a sua URL com os campos já mapeados e o histórico completo do lead.</p>
      </div>
      <div className="share-security"><Webhook size={17} /> Entrega por POST JSON</div>
    </div>

    <div className="share-layout">
      <div className="panel share-builder">
        <div className="share-builder-title">
          <div className="method-icon"><Plus size={18} /></div>
          <div><h3>Novo webhook</h3><p>Escolha a URL de destino e as páginas que devem disparar.</p></div>
        </div>
        <label className="share-label">Nome do webhook<input className="share-input" value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: CRM comercial" /></label>
        <label className="share-label">URL de destino<input className="share-input" value={url} onChange={event => setUrl(event.target.value)} placeholder="https://seu-sistema.com/webhook/leads" /></label>
        <p className="share-label">Páginas que disparam <span>{selectedPages.length ? `${selectedPages.length} selecionada(s)` : "todas as páginas"}</span></p>
        <div className="account-picker">
          {pages.length ? pages.map(page => <label className={`account-option ${selectedPages.includes(page.page_id) ? "selected" : ""}`} key={page.page_id}>
            <input type="checkbox" checked={selectedPages.includes(page.page_id)} onChange={() => togglePage(page.page_id)} />
            <span className="account-check" />
            <span><strong>{page.name ?? page.page_id}</strong><small>ID {page.page_id}</small></span>
          </label>) : <div className="account-picker-empty">Nenhuma página conectada. Conecte uma Página em Leads Ads.</div>}
        </div>
        <div className="share-preview"><Webhook size={15} /><span>Quando nada é selecionado, <strong>todas as páginas</strong> disparam. Selecionadas: {selectedPageNames.length ? selectedPageNames.join(", ") : "todas"}.</span></div>
        <button className="button-primary share-create" disabled={!canCreate || busy === "create"} onClick={() => void createWebhook()}>
          <Plus size={15} /> {busy === "create" ? "Criando..." : "Criar webhook"}
        </button>
      </div>

      <div className="share-list">
        <div className="share-list-header"><div><p className="section-eyebrow">Destinos configurados</p><h3>Webhooks ativos</h3></div><span className="share-count">{integrations.length}</span></div>
        {loading ? <div className="share-empty"><Loader2 size={22} className="animate-spin" /><p>Carregando webhooks...</p></div> : !integrations.length ? <div className="share-empty"><Webhook size={24} /><p>Nenhum webhook configurado.</p><small>Crie um destino ao lado para começar a receber as conversões.</small></div> : <div className="share-link-stack">
          {integrations.map(integration => <article className={`share-link-card ${integration.active ? "" : "revoked"}`} key={integration.id}>
            <div className="share-card-top">
              <div><h4>{integration.name}</h4><p>{integration.page_ids.length ? `${integration.page_ids.length} página(s)` : "todas as páginas"}</p></div>
              <span className={integration.active ? "share-status" : "share-status revoked"}>{integration.active ? "Ativo" : "Pausado"}</span>
            </div>
            <div className="share-url">{integration.url}</div>
            <div className="share-card-actions">
              <button className="button-secondary small" disabled={busy === `active:${integration.id}`} onClick={() => void toggleActive(integration)}>{integration.active ? "Pausar" : "Ativar"}</button>
              <button className="button-danger small" disabled={busy === `delete:${integration.id}`} onClick={() => void removeWebhook(integration)}><Trash2 size={14} /> Remover</button>
            </div>
          </article>)}
        </div>}
      </div>
    </div>

    <div className="panel settings-card" style={{ marginTop: 18 }}>
      <div className="share-list-header">
        <div className="method-icon"><Send size={18} /></div>
        <div><h3>Teste e reenvio</h3><p>Busque um lead por nome, e-mail ou telefone e reenvie pela URL configurada.</p></div>
      </div>

      <label className="share-label">Webhook de destino
        <select className="share-input" value={selectedIntegrationId} onChange={event => setSelectedIntegrationId(event.target.value)}>
          <option value="">— selecione um webhook —</option>
          {integrations.map(integration => <option key={integration.id} value={integration.id}>{integration.name}</option>)}
        </select>
      </label>

      <label className="share-label">Buscar lead
        <div className="search-wrap">
          <Search size={15} />
          <input
            className="share-input"
            value={leadQuery}
            onChange={event => setLeadQuery(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter") void searchLeads(); }}
            placeholder="Nome, e-mail ou telefone"
          />
        </div>
      </label>
      <div className="share-card-actions">
        <button className="button-primary small" disabled={leadsLoading} onClick={() => void searchLeads()}>
          <Search size={14} /> {leadsLoading ? "Buscando..." : "Buscar"}
        </button>
      </div>

      {leadsLoading ? <p className="share-empty">Buscando leads…</p> : leads.length ? <div className="custom-field-list">
        {leads.map(lead => <div className="mapping-row" key={lead.id}>
          <div><strong>{lead.name ?? lead.email ?? lead.phone ?? "Lead"}</strong><small>{lead.email ?? lead.phone ?? "sem contato"} · {lead.conversions_count} conversão(ões)</small></div>
          <span />
          <button className="button-primary small" disabled={!selectedIntegrationId || busy === `send:${lead.id}`} onClick={() => void resendLead(lead)}>
            <Send size={14} /> {busy === `send:${lead.id}` ? "Enviando..." : "Reenviar"}
          </button>
        </div>)}
      </div> : searched ? <div className="share-empty"><Search size={24} /><p>Nenhum lead encontrado para essa busca.</p></div> : <div className="share-empty"><Search size={24} /><p>Busque um lead para reenviar o payload.</p><small>{selectedIntegrationId ? "Selecione um resultado e clique em Reenviar." : "Escolha o webhook de destino acima."}</small></div>}
    </div>
  </section>;
}
