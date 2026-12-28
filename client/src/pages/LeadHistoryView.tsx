import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, ChevronDown, ExternalLink, Loader2, Mail, Phone, Play, RefreshCw, Tag, Trash2, Trophy, User, Users, X, Zap } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useLocation, useRoute } from "wouter";
import { supabase } from "@/lib/supabase";
import { metaApi } from "@/lib/metaApi";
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
  ad_id: string | null;
  ad_name: string | null;
  adset_name: string | null;
  campaign_name: string | null;
  source: string;
  raw_payload: Record<string, unknown> | null;
  mapped_data: Record<string, unknown> | null;
  converted_at: string | null;
  created_at: string;
};

/** Converte um valor de resposta do formulário em texto legível. */
function formatAnswer(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map(item => formatAnswer(item)).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** Extrai pares (chave raw, valor) do payload bruto do formulário Meta. */
function rawEntries(raw: Record<string, unknown> | null): Array<[string, unknown]> {
  const fieldData = (raw as { field_data?: Array<{ name?: string; values?: unknown[] }> } | null)?.field_data;
  if (!Array.isArray(fieldData)) return [];
  const entries: Array<[string, unknown]> = [];
  for (const field of fieldData) {
    if (!field || typeof field.name !== "string") continue;
    const value = Array.isArray(field.values)
      ? field.values.length === 1 ? field.values[0] : field.values.join(", ")
      : field.values;
    entries.push([field.name, value]);
  }
  return entries;
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function initialsOf(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "?";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return cleaned.slice(0, 2).toUpperCase();
}

export default function LeadHistoryView() {
  const [, params] = useRoute("/lead/:id");
  const [, navigate] = useLocation();
  const leadId = params?.id ?? "";
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [lead, setLead] = useState<LeadRow | null>(null);
  const [conversions, setConversions] = useState<ConversionRow[]>([]);
  const [pageNames, setPageNames] = useState<Record<string, string>>({});
  const [formNames, setFormNames] = useState<Record<string, string>>({});
  const [fieldMappings, setFieldMappings] = useState<Record<string, Record<string, string>>>({});
  const [fieldLabels, setFieldLabels] = useState<Record<string, string>>({});
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [previewConversion, setPreviewConversion] = useState<ConversionRow | null>(null);

  const goBack = () => {
    const from = new URLSearchParams(window.location.search).get("from");
    navigate(from === "leads-base" ? "/?view=leads-base" : "/");
  };

  // Remove o lead e todo o seu histórico via Edge Function (service role).
  const handleDelete = async () => {
    if (!workspaceId) return;
    setDeleting(true);
    try {
      const { error } = await supabase.functions.invoke("delete-lead", {
        body: { workspace_id: workspaceId, lead_id: leadId },
      });
      if (error) throw error;
      toast.success("Lead deletado", { description: "O lead e todo o seu histórico de conversões foram removidos." });
      navigate("/?view=leads-base");
    } catch (err) {
      toast.error("Não foi possível deletar o lead", { description: err instanceof Error ? err.message : String(err) });
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  const loadLead = useCallback(async (ws: string, id: string) => {
    setLoading(true);
    const [leadResult, convResult, pageResult, formResult, mappingResult, customResult] = await Promise.all([
      supabase.from("leads").select("id,name,email,phone,conversions_count,created_at").eq("workspace_id", ws).eq("id", id).maybeSingle(),
      supabase
        .from("conversions")
        .select("id,lead_id,form_id,page_id,ad_id,ad_name,adset_name,campaign_name,source,raw_payload,mapped_data,converted_at,created_at")
        .eq("workspace_id", ws)
        .eq("lead_id", id)
        .order("converted_at", { ascending: false }),
      supabase.from("pages").select("page_id,name").eq("workspace_id", ws),
      supabase.from("forms").select("form_id,name").eq("workspace_id", ws),
      supabase.from("field_mappings").select("form_id,meta_field_key,target_field").eq("workspace_id", ws),
      supabase.from("custom_fields").select("field_key,label").eq("workspace_id", ws),
    ]);
    if (leadResult.error) {
      toast.error("Não foi possível carregar este lead", { description: leadResult.error.message });
      setLoading(false);
      return;
    }
    if (!leadResult.data) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setLead(leadResult.data as LeadRow);
    setConversions((convResult.data ?? []) as ConversionRow[]);
    setPageNames(Object.fromEntries((pageResult.data ?? []).map(row => [row.page_id, row.name ?? row.page_id])));
    setFormNames(Object.fromEntries((formResult.data ?? []).map(row => [row.form_id, row.name ?? row.form_id])));
    setFieldMappings((mappingResult.data ?? []).reduce<Record<string, Record<string, string>>>((acc, row) => {
      const form = (acc[row.form_id] ??= {});
      form[row.meta_field_key] = row.target_field;
      return acc;
    }, {}));
    setFieldLabels(Object.fromEntries((customResult.data ?? []).map(row => [row.field_key, row.label])));
    setNotFound(false);
    setLoading(false);
  }, []);

  // Garante um workspace para o usuário autenticado (as consultas usam RLS por membro).
  useEffect(() => {
    if (!isAuthenticated || !leadId) return;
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
  }, [isAuthenticated, leadId]);

  useEffect(() => {
    if (!workspaceId || !leadId) return;
    void loadLead(workspaceId, leadId);
  }, [workspaceId, leadId, loadLead]);

  // Nome de exibição: usa o nome do lead e, na ausência, tenta o full_name do formulário.
  const displayName = useMemo(() => {
    if (lead?.name?.trim()) return lead.name.trim();
    for (const conversion of conversions) {
      const mapped = conversion.mapped_data as Record<string, unknown> | null;
      if (!mapped) continue;
      for (const key of ["full_name", "name", "nome"]) {
        const value = mapped[key];
        if (typeof value === "string" && value.trim()) return value.trim();
      }
    }
    return lead?.email || lead?.phone || "Lead sem nome";
  }, [lead, conversions]);

  const answerRows = useCallback((conversion: ConversionRow): Array<[string, unknown]> => {
    const mapping = conversion.form_id ? fieldMappings[conversion.form_id] ?? {} : {};
    const raw = rawEntries(conversion.raw_payload);
    if (raw.length) {
      // Aplica o mapeamento atual: chave mapeada -> rótulo do campo; sem mapeamento -> chave raw.
      return raw.map(([key, value]) => {
        const target = mapping[key];
        return [target ? fieldLabels[target] ?? target : key, value] as [string, unknown];
      });
    }
    return Object.entries(conversion.mapped_data ?? {}).map(([key, value]) => [fieldLabels[key] ?? key, value] as [string, unknown]);
  }, [fieldMappings, fieldLabels]);

  const toggleConversion = (id: string) => setCollapsed(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // Prévia do criativo do anúncio que gerou a conversão (via Meta Graph API).
  const previewQuery = useQuery({
    queryKey: ["lead-creative-preview", previewConversion?.ad_id],
    queryFn: () => metaApi.creativePreviewByAd({ adId: previewConversion?.ad_id ?? "", adFormat: "MOBILE_FEED_STANDARD" }),
    enabled: Boolean(previewConversion?.ad_id),
    retry: false,
  });

  const openPreviewInNewTab = () => {
    const iframeHtml = previewQuery.data?.iframeHtml;
    if (!iframeHtml) return;
    const previewWindow = window.open("", "_blank");
    if (!previewWindow) {
      toast.warning("O navegador bloqueou a nova guia. Permita pop-ups para abrir o preview.");
      return;
    }
    previewWindow.opener = null;
    previewWindow.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Preview · ${previewConversion?.ad_name ?? "Criativo"}</title><style>html,body{margin:0;min-height:100%;background:#070e1a;color:#e8eef8;font-family:Arial,sans-serif}body{display:grid;place-items:center;padding:28px;box-sizing:border-box}.preview{width:min(420px,100%);min-height:420px;overflow:hidden;border-radius:14px;background:#fff;box-shadow:0 24px 70px rgba(0,0,0,.45)}</style></head><body><main class="preview">${iframeHtml}</main></body></html>`);
    previewWindow.document.close();
  };

  if (authLoading) {
    return <div className="lead-history-shell"><div className="lead-history-content"><div className="lead-history-empty"><Loader2 className="animate-spin" size={22} /><p>Carregando histórico do lead…</p></div></div></div>;
  }
  if (!isAuthenticated) {
    return <div className="lead-history-shell"><div className="lead-history-content"><div className="lead-history-empty"><Users size={30} /><h3>Histórico protegido</h3><p>Entre para visualizar o histórico deste lead.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para continuar</button></div></div></div>;
  }
  if (loading) {
    return <div className="lead-history-shell"><div className="lead-history-content"><div className="lead-history-empty"><Loader2 className="animate-spin" size={22} /><p>Carregando histórico do lead…</p></div></div></div>;
  }
  if (notFound || !lead) {
    return <div className="lead-history-shell">
      <header className="lead-history-topbar"><button className="lead-history-back" onClick={goBack}><ArrowLeft size={15} /> Voltar</button><span className="lead-history-brand"><Zap size={15} fill="currentColor" /> command<span>center</span></span></header>
      <div className="lead-history-content"><div className="lead-history-empty"><User size={30} /><h3>Lead não encontrado</h3><p>Este lead não existe ou não pertence ao seu workspace.</p><button className="button-secondary" onClick={goBack}><ArrowLeft size={14} /> Voltar para a base</button></div></div>
    </div>;
  }

  const firstConversion = conversions.length ? conversions[conversions.length - 1] : null;
  const lastConversion = conversions[0] ?? null;

  return <div className="lead-history-shell">
    <header className="lead-history-topbar">
      <button className="lead-history-back" onClick={goBack}><ArrowLeft size={15} /> Voltar</button>
      <span className="lead-history-brand"><Zap size={15} fill="currentColor" /> command<span>center</span></span>
    </header>

    <main className="lead-history-content">
      <section className="lead-history-hero">
        <div className="lead-history-hero-head">
          <div className="lead-history-identity">
            <div className="lead-history-avatar" aria-hidden>{initialsOf(displayName)}</div>
            <div>
              <h1 className="lead-history-name">{displayName}</h1>
              <div className="lead-history-contacts">
                <span className="lead-history-contact">
                  <Mail size={15} />
                  {lead.email ? <a href={`mailto:${lead.email}`}>{lead.email}</a> : <em style={{ color: "#71829c" }}>E-mail não informado</em>}
                </span>
                <span className="lead-history-contact">
                  <Phone size={15} />
                  {lead.phone ? <a href={`tel:${lead.phone}`}>{lead.phone}</a> : <em style={{ color: "#71829c" }}>Telefone não informado</em>}
                </span>
              </div>
            </div>
          </div>
          <button className="button-danger lead-history-delete" onClick={() => setConfirmOpen(true)}><Trash2 size={14} /> Deletar lead</button>
        </div>

        <div className="lead-history-stats">
          <div className="lead-history-stat"><small>Conversões</small><strong>{lead.conversions_count}</strong></div>
          <div className="lead-history-stat"><small>Primeira conversão</small><strong>{formatDateTime(firstConversion?.converted_at ?? firstConversion?.created_at ?? lead.created_at)}</strong></div>
          <div className="lead-history-stat"><small>Última conversão</small><strong>{formatDateTime(lastConversion?.converted_at ?? lastConversion?.created_at ?? lead.created_at)}</strong></div>
          <div className="lead-history-stat"><small>Lead criado em</small><strong>{formatDateTime(lead.created_at)}</strong></div>
        </div>
      </section>

      <div className="lead-history-section">
        <Trophy size={18} />
        <h2>Histórico de conversões</h2>
        <span>{conversions.length} {conversions.length === 1 ? "evento" : "eventos"}</span>
      </div>

      {conversions.length ? <div className="lead-history-timeline">
        {conversions.map(conversion => {
          const when = conversion.converted_at ?? conversion.created_at;
          const pageName = conversion.page_id ? pageNames[conversion.page_id] ?? conversion.page_id : null;
          const formName = conversion.form_id ? formNames[conversion.form_id] ?? conversion.form_id : null;
          const answers = answerRows(conversion);
          const isCollapsed = collapsed.has(conversion.id);
          const tags: Array<[string, string | null]> = [
            ["Formulário", formName],
            ["Página", pageName],
            ["Campanha", conversion.campaign_name],
            ["Conjunto", conversion.adset_name],
            ["Anúncio", conversion.ad_name],
          ];
          return <article className="lead-history-item" key={conversion.id}>
            <span className="lead-history-dot" aria-hidden><Trophy size={11} /></span>
            <div className="lead-history-card">
              <div className="lead-history-card-head">
                <div>
                  <div className="lead-history-event"><Trophy size={16} /> Convertou no evento: <strong>{formName ?? "Formulário não informado"}</strong></div>
                  <p className="lead-history-event-sub">Origem: {conversion.campaign_name ?? pageName ?? "Origem não informada"} · {conversion.source === "webhook" ? "Webhook em tempo real" : conversion.source === "polling" ? "Sincronização" : "Backfill"}</p>
                  <div className="lead-history-tags">
                    {tags.filter(([, value]) => Boolean(value)).map(([label, value]) => <span className="lead-history-tag" key={label}><Tag size={11} />{label}: <b>{value}</b></span>)}
                  </div>
                </div>
                <time className="lead-history-time">{formatDateTime(when)}</time>
              </div>
              <div className="lead-history-toggle">
                {conversion.ad_id && <button onClick={() => setPreviewConversion(conversion)}><Play size={12} /> Ver criativo</button>}
                <button onClick={() => toggleConversion(conversion.id)} aria-expanded={!isCollapsed}>
                  <ChevronDown size={13} className={isCollapsed ? "" : "open"} /> {isCollapsed ? "Exibir detalhes" : "Recolher"}
                </button>
              </div>
              {!isCollapsed && (answers.length
                ? <div className="lead-history-answers">{answers.map(([key, value], index) => <div className="lead-history-answer" key={`${key}-${index}`}><span>{key}</span><strong>{formatAnswer(value)}</strong></div>)}</div>
                : <div className="lead-history-answers"><p className="lead-history-event-sub" style={{ margin: "2px 0 12px" }}>Sem respostas gravadas para esta conversão.</p></div>)}
            </div>
          </article>;
        })}
      </div> : <div className="lead-history-empty"><Trophy size={26} /><h3>Sem conversões registradas</h3><p>Este lead ainda não possui eventos de conversão.</p></div>}

      <div style={{ display: "flex", justifyContent: "center", marginTop: 28 }}>
        <button className="button-secondary" onClick={() => workspaceId && loadLead(workspaceId, leadId)}><RefreshCw size={14} /> Atualizar histórico</button>
      </div>
    </main>

    {confirmOpen && <div className="lead-history-modal-backdrop" onClick={() => !deleting && setConfirmOpen(false)}>
      <div className="lead-history-modal" role="dialog" aria-modal="true" aria-labelledby="delete-lead-title" onClick={event => event.stopPropagation()}>
        <h3 id="delete-lead-title">Deletar este lead?</h3>
        <p>O lead <strong style={{ color: "#f4f7fd" }}>{displayName}</strong> e todo o seu histórico de conversões ({conversions.length} {conversions.length === 1 ? "evento" : "eventos"}) serão removidos permanentemente. Esta ação não pode ser desfeita.</p>
        <div className="lead-history-modal-actions">
          <button className="button-secondary" onClick={() => setConfirmOpen(false)} disabled={deleting}>Cancelar</button>
          <button className="button-danger" onClick={handleDelete} disabled={deleting}>{deleting ? <><Loader2 size={14} className="animate-spin" /> Deletando…</> : <><Trash2 size={14} /> Deletar</>}</button>
        </div>
      </div>
    </div>}
    {previewConversion && <div className="preview-modal-backdrop" role="presentation" onClick={() => setPreviewConversion(null)}>
      <section className="preview-modal" role="dialog" aria-modal="true" aria-labelledby="lead-creative-preview-title" onClick={event => event.stopPropagation()}>
        <div className="preview-modal-header">
          <div>
            <p className="section-eyebrow">Preview via Meta Graph API</p>
            <h2 id="lead-creative-preview-title">{previewConversion.ad_name ?? previewQuery.data?.creativeName ?? "Criativo do anúncio"}</h2>
            <p>Player gerado pelo endpoint /previews do criativo.</p>
          </div>
          <div className="preview-modal-header-actions">
            {previewQuery.data?.iframeHtml && <button className="preview-new-tab" onClick={openPreviewInNewTab}><ExternalLink size={14} /> Abrir player em outra aba</button>}
            <button className="icon-button" aria-label="Fechar preview" onClick={() => setPreviewConversion(null)}><X size={18} /></button>
          </div>
        </div>
        <div className="preview-modal-body">
          {previewQuery.isLoading && <div className="preview-loading"><Loader2 size={22} className="animate-spin" /> Gerando player do criativo…</div>}
          {previewQuery.isError && <div className="preview-error"><AlertTriangle size={20} /><strong>Não foi possível carregar esta prévia</strong><span>{previewQuery.error.message}</span><button className="button-secondary" onClick={() => previewQuery.refetch()}>Tentar novamente</button></div>}
          {previewQuery.data?.iframeHtml && <div className="meta-iframe-shell" dangerouslySetInnerHTML={{ __html: previewQuery.data.iframeHtml }} />}
        </div>
      </section>
    </div>}
  </div>;
}
