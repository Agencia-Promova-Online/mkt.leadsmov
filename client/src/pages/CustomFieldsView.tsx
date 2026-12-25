import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";

type CustomFieldRow = { id: string; label: string; field_key: string; field_type: string };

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

export default function CustomFieldsView() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [customFields, setCustomFields] = useState<CustomFieldRow[]>([]);
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState<string>("text");
  const [busy, setBusy] = useState<string | null>(null);

  const loadFields = useCallback(async (ws: string) => {
    const { data, error } = await supabase
      .from("custom_fields")
      .select("id,label,field_key,field_type")
      .eq("workspace_id", ws)
      .order("label", { ascending: true });
    if (error) {
      toast.error("Falha ao carregar campos personalizados", { description: error.message });
      return;
    }
    setCustomFields((data ?? []) as CustomFieldRow[]);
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
    void loadFields(workspaceId);
  }, [workspaceId, loadFields]);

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

  if (authLoading) {
    return <section className="settings-page"><div className="settings-loading"><RefreshCw className="animate-spin" size={18} /> Validando acesso...</div></section>;
  }
  if (!isAuthenticated) {
    return <section className="settings-page"><div className="settings-login"><Settings2 size={30} /><h2>Campos personalizados protegidos</h2><p>Entre para criar os campos que serão usados no mapeamento dos formulários.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para continuar</button></div></section>;
  }

  return <section className="settings-page" id="custom-fields">
    <div className="page-heading">
      <div>
        <p className="section-eyebrow">Meta Leads Ads</p>
        <h2 className="page-title">Campos personalizados</h2>
        <p className="section-detail">Crie os campos do seu negócio para mapear as perguntas dos formulários Meta.</p>
      </div>
    </div>

    <div className="panel settings-card">
      <div className="share-list-header">
        <Settings2 size={18} />
        <div><h3>Campos cadastrados</h3><p>{customFields.length} campos · use-os para mapear as perguntas dos formulários.</p></div>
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
    </div>
  </section>;
}
