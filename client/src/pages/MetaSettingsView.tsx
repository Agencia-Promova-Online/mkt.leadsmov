import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, LockKeyhole, RefreshCw, Server, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { settingsApi } from "@/lib/settingsApi";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";

const LEAD_SECRETS = [
  { name: "META_APP_ID", detail: "App ID do aplicativo Meta usado no OAuth." },
  { name: "META_APP_SECRET", detail: "App Secret; assina o state e valida a assinatura do webhook." },
  { name: "META_VERIFY_TOKEN", detail: "Token de verificação do webhook leadgen." },
  { name: "META_OAUTH_REDIRECT_URI", detail: "URI de retorno cadastrada em Facebook Login." },
  { name: "APP_URL", detail: "URL do painel para onde o OAuth redireciona de volta." },
  { name: "CRON_SECRET", detail: "Segredo compartilhado com os agendamentos do pg_cron." },
];

export default function MetaSettingsView() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [token, setToken] = useState("");
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({ queryKey: ["meta", "settings"], queryFn: settingsApi.get, enabled: isAuthenticated, retry: false });
  const saveMutation = useMutation({
    mutationFn: (value: string) => settingsApi.saveToken(value),
    onSuccess: () => {
      setToken("");
      queryClient.invalidateQueries({ queryKey: ["meta", "settings"] });
      queryClient.invalidateQueries({ queryKey: ["meta", "status"] });
      toast.success("Token Meta atualizado", { description: "As próximas consultas usarão o token salvo no banco." });
    },
    onError: error => toast.error("Não foi possível salvar o token", { description: (error as Error).message }),
  });

  if (authLoading) return <section className="settings-page"><div className="settings-loading"><RefreshCw className="animate-spin" size={18} /> Validando acesso...</div></section>;
  if (!isAuthenticated) return <section className="settings-page"><div className="settings-login"><ShieldCheck size={30} /><h2>Configuração protegida</h2><p>Entre como gestor para consultar o status da integração Meta e atualizar o token da Graph API do dashboard.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para continuar</button></div></section>;

  const summary = settingsQuery.data;
  const ready = Boolean(summary?.configured);
  return <section className="settings-page">
    <div className="page-heading"><div><p className="section-eyebrow">Workspace settings</p><h2 className="page-title">Configurações de integração Meta</h2><p className="section-detail">Credenciais do aplicativo Meta (Leads Ads) e token da Graph API usados pelo dashboard de relatórios.</p></div><div className={`settings-status ${ready ? "connected" : "pending"}`}><span className="pulse-dot" /> {ready ? "Token Graph API ativo" : "Token Graph API pendente"}</div></div>
    <div className="settings-grid">
      <div className="panel settings-card">
        <div className="settings-card-heading"><div className="method-icon"><Server size={18} /></div><div><h3>Aplicativo Meta · segredos do Supabase</h3><p>O pipeline de Leads Ads roda em Edge Functions e lê as credenciais do app diretamente dos segredos do projeto.</p></div></div>
        <div className="custom-field-list">{LEAD_SECRETS.map(secret => <div className="account-option" key={secret.name}><span className="account-check" /><div className="grow"><strong>{secret.name}</strong><small>{secret.detail}</small></div></div>)}</div>
        <div className="settings-security-note"><LockKeyhole size={16} /><span>Os valores ficam apenas nos segredos do Supabase (<code>supabase secrets set</code>) e nunca são exibidos ou editáveis pelo painel.</span></div>
        <p className="settings-help">Para trocar o App ID, o App Secret ou o token de verificação, atualize os segredos no projeto Supabase e republique as Edge Functions.</p>
      </div>
      <div className="panel settings-card">
        <div className="settings-card-heading"><div className="method-icon"><KeyRound size={18} /></div><div><h3>Token Meta Graph API</h3><p>Token usado pelo backend do dashboard em consultas de contas, campanhas, anúncios e insights.</p></div></div>
        <label className="settings-label">Novo token Meta Graph<input className="settings-token-input" type="password" autoComplete="new-password" value={token} onChange={event => setToken(event.target.value)} placeholder={summary?.tokenLast4 ? `Token salvo · termina em ••••${summary.tokenLast4}` : "Cole aqui o token de acesso da Meta"} /></label>
        <div className="settings-security-note"><LockKeyhole size={16} /><span>Armazenamento seguro: o token é criptografado no servidor e apenas os últimos 4 caracteres ficam visíveis.</span></div>
        <button className="button-primary settings-save" disabled={token.trim().length < 20 || saveMutation.isPending} onClick={() => saveMutation.mutate(token)}><CheckCircle2 size={15} /> {saveMutation.isPending ? "Validando e salvando..." : "Salvar novo token"}</button>
      </div>
      <div className="panel settings-card settings-info-card"><p className="section-eyebrow">Status do token Graph API</p><h3>{summary?.configured ? "Conexão pronta para sincronizar" : "Configure a primeira credencial"}</h3><div className="settings-detail-row"><span>Origem atual</span><strong>{summary?.source === "database" ? "Banco de dados" : summary?.source === "environment" ? "Variável de ambiente" : "Não configurado"}</strong></div><div className="settings-detail-row"><span>Identificação</span><strong>{summary?.tokenLast4 ? `••••${summary.tokenLast4}` : "—"}</strong></div><div className="settings-detail-row"><span>Última alteração</span><strong>{summary?.updatedAt ? new Date(summary.updatedAt).toLocaleString("pt-BR") : "Ainda não configurado"}</strong></div><p className="settings-help">Quando o token expirar ou apresentar erro de autenticação, cadastre o novo valor acima. O backend passa a utilizá-lo automaticamente nas próximas chamadas.</p></div>
    </div>
  </section>;
}
