import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Facebook, Loader2, Plus, RefreshCw, Search, Settings2, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";

type LeadsTab = "base" | "campos" | "pages";

type PageRow = {
  id: string;
  page_id: string;
  name: string | null;
  token_status: string;
  subscribed: boolean;
  active: boolean;
  last_error: string | null;
  discovery_status: string;
  updated_at: string;
};

type FormQuestion = { key?: string | null; label?: string | null; type?: string | null };

type FormRow = {
  id: string;
  page_id: string;
  form_id: string;
  name: string | null;
  status: string | null;
  questions: FormQuestion[];
  last_synced_at: string | null;
};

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

type MappingRow = { form_id: string; meta_field_key: string; target_field: string };

type CustomFieldRow = { id: string; label: string; field_key: string; field_type: string };

const PAGE_SIZE = 25;
const TARGET_SUGGESTIONS = ["name", "email", "phone", "city", "company", "message"];
const CUSTOM_FIELD_TYPES = ["text", "email", "phone", "date", "number"] as const;

/** Gera a chave do campo a partir do rótulo (minúscula, sem acento, com _). */
function slugifyFieldKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

const tabs: Array<{ id: LeadsTab; label: string }> = [
  { id: "base", label: "Base de leads" },
  { id: "campos", label: "Campos personalizados" },
  { id: "pages", label: "Páginas conectadas" },
];

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const webhookEndpoint = supabaseUrl ? `${supabaseUrl.replace(/\/$/, "")}/functions/v1/meta-webhook` : "—";

/** Chama uma Edge Function e devolve a mensagem de erro do corpo, quando houver. */
async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let detail = error.message;
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === "function") {
      const payload = (await context.json().catch(() => null)) as { error?: string } | null;
      if (payload?.error) detail = String(payload.error);
    }
    throw new Error(detail);
  }
  return data as T;
}

function questionKey(question: FormQuestion): string {
  return question.key ?? question.label ?? "unknown";
}

export default function MetaLeadsView() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [tab, setTab] = useState<LeadsTab>("base");
  const [search, setSearch] = useState("");
  const [pageIndex, setPageIndex] = useState(1);
  const [expandedLeadId, setExpandedLeadId] = useState<string | null>(null);
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [leadTotal, setLeadTotal] = useState(0);
  const [conversions, setConversions] = useState<ConversionRow[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [pages, setPages] = useState<PageRow[]>([]);
  const [forms, setForms] = useState<FormRow[]>([]);
  const [mappings, setMappings] = useState<MappingRow[]>([]);
  const [customFields, setCustomFields] = useState<CustomFieldRow[]>([]);
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState<string>("text");
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);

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

  const loadStructure = useCallback(async (ws: string) => {
    const [pageResult, formResult, mappingResult, fieldResult] = await Promise.all([
      supabase
        .from("pages")
        .select("id,page_id,name,token_status,subscribed,active,last_error,discovery_status,updated_at")
        .eq("workspace_id", ws)
        .order("name", { ascending: true }),
      supabase
        .from("forms")
        .select("id,page_id,form_id,name,status,questions,last_synced_at")
        .eq("workspace_id", ws),
      supabase.from("field_mappings").select("form_id,meta_field_key,target_field").eq("workspace_id", ws),
      supabase.from("custom_fields").select("id,label,field_key,field_type").eq("workspace_id", ws).order("label", { ascending: true }),
    ]);
    if (pageResult.error) toast.error("Falha ao carregar páginas", { description: pageResult.error.message });
    if (fieldResult.error) toast.error("Falha ao carregar campos personalizados", { description: fieldResult.error.message });
    setPages((pageResult.data ?? []) as PageRow[]);
    setForms((formResult.data ?? []) as FormRow[]);
    setMappings((mappingResult.data ?? []) as MappingRow[]);
    setCustomFields((fieldResult.data ?? []) as CustomFieldRow[]);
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
    void loadStructure(workspaceId);
  }, [workspaceId, loadStructure]);

  useEffect(() => {
    if (!workspaceId) return;
    void loadLeads(workspaceId, pageIndex);
  }, [workspaceId, pageIndex, loadLeads]);

  const connectPage = useCallback(async () => {
    if (!workspaceId) return;
    setBusy("oauth");
    try {
      const result = await invokeFunction<{ url?: string }>("meta-oauth-start", { workspace_id: workspaceId });
      if (!result.url) throw new Error("URL de autorização não retornada.");
      window.location.assign(result.url);
    } catch (error) {
      toast.error("Não foi possível iniciar a conexão", { description: error instanceof Error ? error.message : String(error) });
      setBusy(null);
    }
  }, [workspaceId]);

  const runSync = useCallback(async () => {
    if (!workspaceId) return;
    setBusy("sync");
    try {
      const result = await invokeFunction<{ counts?: Record<string, number>; warnings?: string[] }>("meta-sync", { workspace_id: workspaceId });
      const counts = result.counts ?? {};
      toast.success("Descoberta concluída", {
        description: `${counts.pages_found ?? 0} páginas · ${counts.forms_synced ?? 0} formulários · ${counts.pages_without_token ?? 0} sem token`,
      });
      await loadStructure(workspaceId);
    } catch (error) {
      toast.error("Falha ao sincronizar", { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(null);
    }
  }, [workspaceId, loadStructure]);

  // Retorno do OAuth (redirect do meta-oauth-callback).
  const [oauthHandled, setOauthHandled] = useState(false);
  useEffect(() => {
    if (!workspaceId || oauthHandled) return;
    const params = new URLSearchParams(window.location.search);
    const status = params.get("meta_oauth");
    if (!status) return;
    setOauthHandled(true);
    window.history.replaceState({}, "", window.location.pathname);
    if (status === "success") {
      void runSync();
    } else if (status === "error") {
      toast.error("Falha na conexão com a Meta", { description: params.get("reason") ?? undefined });
    }
  }, [workspaceId, oauthHandled, runSync]);

  const configurePage = useCallback(
    async (page: PageRow, active: boolean) => {
      if (!workspaceId) return;
      setBusy(`page:${page.id}`);
      try {
        await invokeFunction("meta-page-configure", { workspace_id: workspaceId, page_id: page.page_id, active });
        toast.success(active ? "Captura ativada" : "Captura desativada", { description: page.name ?? page.page_id });
        await loadStructure(workspaceId);
      } catch (error) {
        toast.error("Não foi possível alterar a captura", { description: error instanceof Error ? error.message : String(error) });
      } finally {
        setBusy(null);
      }
    },
    [workspaceId, loadStructure]
  );

  const saveMapping = useCallback(
    async (formId: string, metaFieldKey: string, targetField: string) => {
      if (!workspaceId) return;
      const value = targetField.trim();
      if (!value) {
        const { error } = await supabase.from("field_mappings").delete().eq("workspace_id", workspaceId).eq("form_id", formId).eq("meta_field_key", metaFieldKey);
        if (error) {
          toast.error("Não foi possível remover o mapeamento", { description: error.message });
          return;
        }
        setMappings(prev => prev.filter(mapping => !(mapping.form_id === formId && mapping.meta_field_key === metaFieldKey)));
        return;
      }
      const { error } = await supabase
        .from("field_mappings")
        .upsert({ workspace_id: workspaceId, form_id: formId, meta_field_key: metaFieldKey, target_field: value }, { onConflict: "workspace_id,form_id,meta_field_key" });
      if (error) {
        toast.error("Não foi possível salvar o mapeamento", { description: error.message });
        return;
      }
      setMappings(prev => [
        ...prev.filter(mapping => !(mapping.form_id === formId && mapping.meta_field_key === metaFieldKey)),
        { form_id: formId, meta_field_key: metaFieldKey, target_field: value },
      ]);
      toast.success("Mapeamento salvo");
    },
    [workspaceId]
  );

  const createCustomField = useCallback(async () => {
    if (!workspaceId) return;
    const label = newFieldLabel.trim();
    const fieldKey = slugifyFieldKey(label);
    if (!label || !fieldKey) {
      toast.error("Informe o nome do campo");
      return;
    }
    setBusy("field:new");
    const { data, error } = await supabase
      .from("custom_fields")
      .insert({ workspace_id: workspaceId, label, field_key: fieldKey, field_type: newFieldType })
      .select("id,label,field_key,field_type")
      .single();
    setBusy(null);
    if (error) {
      toast.error("Não foi possível criar o campo", {
        description: error.code === "23505" ? "Já existe um campo com essa chave." : error.message,
      });
      return;
    }
    const created = data as CustomFieldRow;
    setCustomFields(prev => [...prev, created].sort((a, b) => a.label.localeCompare(b.label, "pt-BR")));
    setNewFieldLabel("");
    toast.success("Campo criado", { description: `${created.label} · ${created.field_key}` });
  }, [workspaceId, newFieldLabel, newFieldType]);

  const updateCustomField = useCallback(
    async (field: CustomFieldRow, patch: Partial<Pick<CustomFieldRow, "label" | "field_type">>) => {
      if (!workspaceId) return;
      const { error } = await supabase.from("custom_fields").update(patch).eq("id", field.id);
      if (error) {
        toast.error("Não foi possível atualizar o campo", { description: error.message });
        return;
      }
      setCustomFields(prev => prev.map(item => (item.id === field.id ? { ...item, ...patch } : item)));
      toast.success("Campo atualizado", { description: patch.label ?? field.label });
    },
    [workspaceId]
  );

  const removeCustomField = useCallback(
    async (field: CustomFieldRow) => {
      if (!workspaceId) return;
      setBusy(`field:${field.id}`);
      const { error } = await supabase.from("custom_fields").delete().eq("id", field.id);
      if (!error) {
        // Remove também os mapeamentos que apontavam para este campo.
        await supabase.from("field_mappings").delete().eq("workspace_id", workspaceId).eq("target_field", field.field_key);
        setCustomFields(prev => prev.filter(item => item.id !== field.id));
        setMappings(prev => prev.filter(mapping => mapping.target_field !== field.field_key));
      }
      setBusy(null);
      if (error) {
        toast.error("Não foi possível remover o campo", { description: error.message });
        return;
      }
      toast.success("Campo removido", { description: field.label });
    },
    [workspaceId]
  );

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
  const selectedPage = pages.find(page => page.id === selectedPageId) ?? null;
  const pageForms = selectedPage ? forms.filter(form => form.page_id === selectedPage.page_id) : [];

  if (authLoading) {
    return <section className="settings-page"><div className="settings-loading"><RefreshCw className="animate-spin" size={18} /> Validando acesso...</div></section>;
  }
  if (!isAuthenticated) {
    return <section className="settings-page"><div className="settings-login"><Users size={30} /><h2>Central de leads protegida</h2><p>Entre para conectar Páginas, sincronizar formulários e acompanhar os leads recebidos.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para continuar</button></div></section>;
  }

  return <section className="settings-page" id="meta-leads">
    <div className="page-heading">
      <div>
        <p className="section-eyebrow">Meta Leads Ads</p>
        <h2 className="page-title">Central de leads</h2>
        <p className="section-detail">Conecte Páginas, sincronize formulários e acompanhe os contatos recebidos — tudo processado por Edge Functions e Supabase.</p>
      </div>
      <button className="button-primary" onClick={connectPage} disabled={!workspaceId || busy === "oauth"}>
        <Facebook size={15} /> {busy === "oauth" ? "Conectando..." : "Conectar Página"}
      </button>
    </div>

    <div className="share-tabs" role="tablist" aria-label="Seções de leads">
      {tabs.map(item => <button key={item.id} role="tab" aria-selected={tab === item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}>{item.label}</button>)}
    </div>

    {!workspaceId ? <div className="panel settings-card"><div className="share-empty"><Loader2 size={22} className="animate-spin" /><p>Preparando workspace...</p></div></div> : null}

    {workspaceId && tab === "base" && <div className="panel settings-card">
      <div className="share-list-header">
        <Users size={18} />
        <div><h3>Base de leads</h3><p>{leadTotal} leads no total · página de {PAGE_SIZE} registros.</p></div>
        <button className="button-secondary small" onClick={() => loadLeads(workspaceId, pageIndex)} disabled={leadsLoading}><RefreshCw size={14} /> Atualizar</button>
      </div>
      <label className="share-label"><span>Buscar lead</span><div className="search-wrap"><Search size={15} /><input className="share-input" value={search} onChange={event => setSearch(event.target.value)} placeholder="Nome, e-mail ou telefone (na página atual)" /></div></label>
      {leadsLoading ? <p className="share-empty">Carregando base de leads…</p> : filteredLeads.length ? <>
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
      </> : <div className="share-empty"><Users size={25} /><p>{search ? "Nenhum lead corresponde à busca nesta página." : pages.length ? "Nenhum lead recebido ainda. Aguarde novos envios ou rode a reconciliação." : "Conecte uma Página para começar a receber leads."}</p></div>}
    </div>}

    {workspaceId && tab === "campos" && <div className="panel settings-card">
      <div className="share-list-header">
        <Settings2 size={18} />
        <div><h3>Campos personalizados</h3><p>{customFields.length} campos cadastrados · use-os para mapear as perguntas dos formulários.</p></div>
      </div>

      <div className="mapping-stack">
        <label className="share-label"><span>Nome do campo</span>
          <input
            className="share-input"
            value={newFieldLabel}
            onChange={event => setNewFieldLabel(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter") void createCustomField(); }}
            placeholder="ex.: Cidade, Empresa, Renda mensal"
          />
        </label>
        <label className="share-label"><span>Tipo</span>
          <select className="share-input" value={newFieldType} onChange={event => setNewFieldType(event.target.value)}>
            {CUSTOM_FIELD_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
          </select>
        </label>
        <div className="share-card-actions">
          <small className="settings-help">Chave: <code>{slugifyFieldKey(newFieldLabel) || "—"}</code></small>
          <button className="button-primary small" onClick={() => void createCustomField()} disabled={!newFieldLabel.trim() || busy === "field:new"}>
            <Plus size={14} /> {busy === "field:new" ? "Criando..." : "Criar campo"}
          </button>
        </div>
      </div>

      {customFields.length ? <div className="custom-field-list">
        {customFields.map(field => <article className="share-link-card" key={field.id}>
          <div className="share-card-top">
            <div className="grow">
              <input
                className="share-input"
                defaultValue={field.label}
                placeholder="Nome do campo"
                onBlur={event => { const label = event.target.value.trim(); if (label && label !== field.label) void updateCustomField(field, { label }); }}
              />
              <p><code>{field.field_key}</code></p>
            </div>
            <select className="share-input" value={field.field_type} onChange={event => void updateCustomField(field, { field_type: event.target.value })}>
              {CUSTOM_FIELD_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
            </select>
          </div>
          <div className="share-card-actions">
            <button className="button-danger small" disabled={busy === `field:${field.id}`} onClick={() => void removeCustomField(field)}>Excluir</button>
          </div>
        </article>)}
      </div> : <div className="share-empty"><Settings2 size={24} /><p>Nenhum campo cadastrado. Crie o primeiro acima para poder mapear as perguntas dos formulários.</p></div>}
    </div>}

    {workspaceId && tab === "pages" && <div className="panel settings-card">
      <div className="share-list-header">
        <Facebook size={18} />
        <div><h3>Páginas conectadas</h3><p>{pages.length} páginas armazenadas · selecione uma para ver formulários e mapeamentos.</p></div>
        <button className="button-secondary small" onClick={runSync} disabled={busy === "sync"}><RefreshCw size={14} /> {busy === "sync" ? "Sincronizando..." : "Sincronizar"}</button>
      </div>

      <div className="share-preview webhook-setup">
        <div>
          <strong>Webhook Meta (Edge Function)</strong>
          <p>Cadastre a URL abaixo em Meta for Developers → Webhooks, objeto <code>page</code>, campo <code>leadgen</code>:</p>
          <code>{webhookEndpoint}</code>
          <p>O token de verificação (<code>META_VERIFY_TOKEN</code>), o <code>App ID</code> e o <code>App Secret</code> ficam nos segredos do Supabase — não são editados por aqui.</p>
          <small>A Edge Function valida <code>X-Hub-Signature-256</code> antes de enfileirar cada lead.</small>
        </div>
      </div>

      {pages.length ? <div className="custom-field-list">
        {pages.map(page => <article className="share-link-card" key={page.id}>
          <div className="share-card-top">
            <button className="lead-page-title" onClick={() => { setSelectedPageId(page.id); setSelectedFormId(null); }}>
              <h4>{page.name ?? page.page_id}</h4>
              <p>ID {page.page_id} · atualizada {new Date(page.updated_at).toLocaleDateString("pt-BR")}</p>
            </button>
            <span className={`share-status ${page.subscribed && page.active ? "configured" : "not-configured"}`}>
              {page.subscribed && page.active ? "Captura ativa" : page.token_status !== "ok" ? "Sem token" : "Captura inativa"}
            </span>
          </div>
          {page.last_error && <p className="settings-help">{page.last_error}</p>}
          <div className="share-card-actions">
            <button className="button-secondary small" onClick={() => { setSelectedPageId(page.id); setSelectedFormId(null); }}>Formulários e mapeamento</button>
            {page.subscribed && page.active
              ? <button className="button-danger small" disabled={busy === `page:${page.id}`} onClick={() => configurePage(page, false)}>Desativar captura</button>
              : <button className="button-primary small" disabled={busy === `page:${page.id}` || page.token_status !== "ok"} onClick={() => configurePage(page, true)}><CheckCircle2 size={14} /> Ativar captura</button>}
          </div>
        </article>)}
      </div> : <div className="share-empty"><Facebook size={24} /><p>Nenhuma Página armazenada. Use “Conectar Página” e escolha os ativos no diálogo da Meta.</p><button className="button-primary" onClick={connectPage} disabled={busy === "oauth"}>Conectar Página</button></div>}
    </div>}

    {selectedPage && <div className="lead-mapping-backdrop" onClick={() => { setSelectedPageId(null); setSelectedFormId(null); }}>
      <aside className="lead-mapping-drawer" aria-label="Formulários e mapeamento da Página" onClick={event => event.stopPropagation()}>
        <div className="lead-mapping-drawer-header">
          <div>
            <p className="section-eyebrow">Página conectada</p>
            <h3>{selectedPage.name ?? selectedPage.page_id}</h3>
            <p>{pageForms.length} formulários</p>
          </div>
          <button className="button-secondary small" onClick={() => { setSelectedPageId(null); setSelectedFormId(null); }}>Fechar</button>
        </div>
        {pageForms.length ? <div className="lead-form-list">
          {pageForms.map(form => {
            const questions = form.questions ?? [];
            const configured = questions.length > 0 && questions.every(question => Boolean(mappings.find(mapping => mapping.form_id === form.form_id && mapping.meta_field_key === questionKey(question))?.target_field));
            const open = selectedFormId === form.form_id;
            return <article className="share-link-card" key={form.id}>
              <div className="share-card-top">
                <div><h4>{form.name ?? form.form_id}</h4><p>{form.status ?? "Status não informado"} · {questions.length} campos</p></div>
                <span className={`share-status ${configured ? "configured" : "not-configured"}`}>{configured ? "Mapeado" : "Não mapeado"}</span>
              </div>
              <div className="share-card-actions">
                <button className="button-primary small" onClick={() => setSelectedFormId(open ? null : form.form_id)}>{open ? "Fechar mapeamento" : "Combinar campos"}</button>
              </div>
              {open && <div className="lead-form-mapping-fields">
                {questions.length ? questions.map(question => {
                  const key = questionKey(question);
                  const existing = mappings.find(mapping => mapping.form_id === form.form_id && mapping.meta_field_key === key);
                  return <div className="mapping-row" key={`${form.form_id}-${key}`}>
                    <div><strong>{question.label ?? key}</strong><small>{key}</small></div>
                    {customFields.length ? <select
                      className="share-input"
                      value={existing?.target_field ?? ""}
                      onChange={event => void saveMapping(form.form_id, key, event.target.value)}
                    >
                      <option value="">— não mapeado —</option>
                      {customFields.map(field => <option key={field.id} value={field.field_key}>{field.label}</option>)}
                      {existing?.target_field && !customFields.some(field => field.field_key === existing.target_field)
                        ? <option value={existing.target_field}>{existing.target_field} (não cadastrado)</option>
                        : null}
                    </select> : <input
                      className="share-input"
                      list={`target-${form.form_id}-${key}`}
                      defaultValue={existing?.target_field ?? ""}
                      placeholder="ex.: name, email, phone"
                      onBlur={event => { if (event.target.value.trim() !== (existing?.target_field ?? "")) void saveMapping(form.form_id, key, event.target.value); }}
                      onKeyDown={event => { if (event.key === "Enter") (event.target as HTMLInputElement).blur(); }}
                    />}
                    {customFields.length ? null : <datalist id={`target-${form.form_id}-${key}`}>{TARGET_SUGGESTIONS.map(suggestion => <option key={suggestion} value={suggestion} />)}</datalist>}
                  </div>;
                }) : <p className="settings-help">A Meta não retornou perguntas para este formulário. Rode “Sincronizar” e confira o acesso do app à Página.</p>}
              </div>}
            </article>;
          })}
        </div> : <div className="share-empty"><Settings2 size={24} /><p>Nenhum formulário encontrado para esta Página. Rode “Sincronizar” e confira o acesso do app à Página.</p></div>}
      </aside>
    </div>}
  </section>;
}
