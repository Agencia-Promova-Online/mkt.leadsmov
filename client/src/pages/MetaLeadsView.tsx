import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, Facebook, Loader2, RefreshCw, Search, Settings2, Trash2, Users, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";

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

type MappingRow = { form_id: string; meta_field_key: string; target_field: string };

type CustomFieldRow = { id: string; label: string; field_key: string; field_type: string };

const TARGET_SUGGESTIONS = ["name", "email", "phone", "city", "company", "message"];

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
  const [pages, setPages] = useState<PageRow[]>([]);
  const [forms, setForms] = useState<FormRow[]>([]);
  const [mappings, setMappings] = useState<MappingRow[]>([]);
  const [customFields, setCustomFields] = useState<CustomFieldRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [pageSearch, setPageSearch] = useState("");
  const [formSearch, setFormSearch] = useState("");
  const [formFilter, setFormFilter] = useState<"all" | "mapped" | "unmapped">("all");

  const loadStructure = useCallback(async (ws: string) => {
    const [pageResult, formResult, mappingResult, fieldResult] = await Promise.all([
      supabase
        .from("pages")
        .select("id,page_id,name,token_status,subscribed,active,last_error,discovery_status,updated_at")
        .eq("workspace_id", ws)
        .eq("discovery_status", "present")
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
        description: `${counts.pages_found ?? 0} páginas · ${counts.pages_activated ?? 0} com captura ativa · ${counts.forms_synced ?? 0} formulários`,
      });
      await loadStructure(workspaceId);
    } catch (error) {
      toast.error("Falha ao sincronizar", { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(null);
    }
  }, [workspaceId, loadStructure]);

  // Reaplica o mapeamento atual aos leads já recebidos (solução C).
  const runBackfill = useCallback(async () => {
    if (!workspaceId) return;
    setBusy("backfill");
    try {
      const result = await invokeFunction<{ scanned?: number; leads?: number; updated?: number; skipped?: number; merged?: number; removed?: number }>("backfill-leads", { workspace_id: workspaceId });
      toast.success("Leads atualizados", {
        description: `${result.updated ?? 0} leads atualizados · ${result.scanned ?? 0} conversões analisadas${result.merged ? ` · ${result.merged} grupos fundidos (${result.removed ?? 0} duplicados removidos)` : ""}${result.skipped ? ` · ${result.skipped} ignorados` : ""}`,
      });
      await loadStructure(workspaceId);
    } catch (error) {
      toast.error("Falha ao reaplicar o mapeamento", { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(null);
    }
  }, [workspaceId, loadStructure]);

  // Busca todos os leads antigos dos formulários da página e funde duplicatas.
  const importPageLeads = useCallback(
    async (page: PageRow) => {
      if (!workspaceId) return;
      setBusy(`import:${page.id}`);
      try {
        const result = await invokeFunction<{ found?: number; processed?: number; skipped?: number; warnings?: string[] }>("import-page-leads", { workspace_id: workspaceId, page_id: page.page_id });
        const merged = await invokeFunction<{ merged?: number; removed?: number }>("backfill-leads", { workspace_id: workspaceId });
        const mergeNote = merged.merged ? ` · ${merged.merged} grupos fundidos (${merged.removed ?? 0} duplicados removidos)` : "";
        toast.success("Leads antigos importados", {
          description: `${result.processed ?? 0} de ${result.found ?? 0} conversões da página${mergeNote}${result.skipped ? ` · ${result.skipped} ignoradas` : ""}`,
        });
        if (result.warnings?.length) toast.warning("Avisos da importação", { description: result.warnings.slice(0, 3).join(" · ") });
        await loadStructure(workspaceId);
      } catch (error) {
        toast.error("Falha ao importar os leads antigos", { description: error instanceof Error ? error.message : String(error) });
      } finally {
        setBusy(null);
      }
    },
    [workspaceId, loadStructure]
  );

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

  const removePage = useCallback(
    async (page: PageRow) => {
      if (!workspaceId) return;
      const label = page.name ?? page.page_id;
      const confirmed = window.confirm(
        `Remover a página "${label}"?\n\nA página será desinscrita do webhook da Meta e ocultada do sistema. Os leads já capturados não são apagados.`
      );
      if (!confirmed) return;
      setBusy(`remove:${page.id}`);
      try {
        await invokeFunction("meta-page-remove", { workspace_id: workspaceId, page_id: page.page_id });
        toast.success("Página removida", { description: label });
        if (selectedPageId === page.id) {
          setSelectedPageId(null);
          setSelectedFormId(null);
        }
        await loadStructure(workspaceId);
      } catch (error) {
        toast.error("Não foi possível remover a página", { description: error instanceof Error ? error.message : String(error) });
      } finally {
        setBusy(null);
      }
    },
    [workspaceId, loadStructure, selectedPageId]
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

  const selectedPage = pages.find(page => page.id === selectedPageId) ?? null;
  const pageForms = selectedPage ? forms.filter(form => form.page_id === selectedPage.page_id) : [];

  // Um formulário é "mapeado" quando todas as perguntas têm um alvo definido.
  const isFormMapped = (form: FormRow): boolean => {
    const questions = form.questions ?? [];
    return questions.length > 0 && questions.every(question => Boolean(mappings.find(mapping => mapping.form_id === form.form_id && mapping.meta_field_key === questionKey(question))?.target_field));
  };

  const pageQuery = pageSearch.trim().toLocaleLowerCase("pt-BR");
  const filteredPages = pageQuery ? pages.filter(page => `${page.name ?? ""} ${page.page_id}`.toLocaleLowerCase("pt-BR").includes(pageQuery)) : pages;

  const formQuery = formSearch.trim().toLocaleLowerCase("pt-BR");
  const filteredForms = pageForms.filter(form => {
    const mapped = isFormMapped(form);
    if (formFilter === "mapped" && !mapped) return false;
    if (formFilter === "unmapped" && mapped) return false;
    if (formQuery && !`${form.name ?? ""} ${form.form_id}`.toLocaleLowerCase("pt-BR").includes(formQuery)) return false;
    return true;
  });

  if (authLoading) {
    return <section className="settings-page"><div className="settings-loading"><RefreshCw className="animate-spin" size={18} /> Validando acesso...</div></section>;
  }
  if (!isAuthenticated) {
    return <section className="settings-page"><div className="settings-login"><Users size={30} /><h2>Páginas protegidas</h2><p>Entre para conectar Páginas e configurar a captura de leads.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para continuar</button></div></section>;
  }

  return <section className="settings-page" id="meta-leads">
    <div className="page-heading">
      <div>
        <p className="section-eyebrow">Meta Leads Ads</p>
        <h2 className="page-title">Páginas conectadas</h2>
        <p className="section-detail">Conecte Páginas da Meta, sincronize formulários e configure a captura dos leads — processado por Edge Functions e Supabase.</p>
      </div>
      <button className="button-primary" onClick={connectPage} disabled={!workspaceId || busy === "oauth"}>
        <Facebook size={15} /> {busy === "oauth" ? "Conectando..." : "Conectar Página"}
      </button>
    </div>

    {!workspaceId ? <div className="panel settings-card"><div className="share-empty"><Loader2 size={22} className="animate-spin" /><p>Preparando workspace...</p></div></div> : null}

    {workspaceId && <div className="panel settings-card">
      <div className="share-list-header">
        <Facebook size={18} />
        <div><h3>Páginas conectadas</h3><p>{pages.length} páginas armazenadas · selecione uma para ver formulários e mapeamentos.</p></div>
        <button className="button-secondary small" onClick={runBackfill} disabled={busy === "backfill"} title="Reaplica o mapeamento atual a todos os leads já recebidos"><Wand2 size={14} /> {busy === "backfill" ? "Reaplicando..." : "Reaplicar aos leads"}</button>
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

      {pages.length ? <div className="list-search-bar"><div className="search-wrap"><Search size={15} /><input className="share-input" value={pageSearch} onChange={event => setPageSearch(event.target.value)} placeholder="Buscar página por nome ou ID" /></div></div> : null}

      {pages.length ? <div className="custom-field-list">
        {filteredPages.length ? filteredPages.map(page => <article className="share-link-card" key={page.id}>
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
            <button
              className="button-secondary small"
              title="Buscar e importar todos os leads antigos dos formulários desta página (leads já existentes são fundidos, mantendo a conversão no histórico)"
              disabled={busy === `import:${page.id}` || page.token_status !== "ok"}
              onClick={() => void importPageLeads(page)}
            >
              {busy === `import:${page.id}` ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Importar leads antigos
            </button>
            {page.subscribed && page.active
              ? <button className="button-danger small" disabled={busy === `page:${page.id}`} onClick={() => configurePage(page, false)}>Desativar captura</button>
              : <button className="button-primary small" disabled={busy === `page:${page.id}` || page.token_status !== "ok"} onClick={() => configurePage(page, true)}><CheckCircle2 size={14} /> Ativar captura</button>}
            <button
              className="button-danger small"
              style={{ marginLeft: "auto" }}
              title="Remover página"
              aria-label="Remover página"
              disabled={busy === `remove:${page.id}`}
              onClick={() => void removePage(page)}
            >
              {busy === `remove:${page.id}` ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            </button>
          </div>
        </article>) : <div className="share-empty"><Facebook size={24} /><p>Nenhuma página corresponde à busca.</p></div>}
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
        <div className="drawer-tools">
          <div className="search-wrap"><Search size={15} /><input className="share-input" value={formSearch} onChange={event => setFormSearch(event.target.value)} placeholder="Buscar formulário por nome" /></div>
          <div className="filter-chips">
            {([["all", "Todos"], ["mapped", "Mapeados"], ["unmapped", "Não mapeados"]] as const).map(([value, label]) => <button key={value} type="button" className={`filter-chip ${formFilter === value ? "active" : ""}`} onClick={() => setFormFilter(value)}>{label}</button>)}
          </div>
        </div>
        {pageForms.length ? <div className="lead-form-list">
          {filteredForms.length ? filteredForms.map(form => {
            const questions = form.questions ?? [];
            const configured = isFormMapped(form);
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
          }) : <div className="share-empty"><Settings2 size={22} /><p>Nenhum formulário corresponde à busca ou ao filtro selecionado.</p></div>}
        </div> : <div className="share-empty"><Settings2 size={24} /><p>Nenhum formulário encontrado para esta Página. Rode “Sincronizar” e confira o acesso do app à Página.</p></div>}
      </aside>
    </div>}
  </section>;
}
