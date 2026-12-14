import { useState } from "react";
import { CheckCircle2, KeyRound, LockKeyhole, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";

export default function MetaSettingsView() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [token, setToken] = useState("");
  const [appId, setAppId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const settingsQuery = trpc.meta.settings.get.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  const appCredentialsQuery = trpc.metaLeads.credentialsStatus.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  const utils = trpc.useUtils();
  const saveAppCredentialsMutation = trpc.metaLeads.saveCredentials.useMutation({ onSuccess: async () => { setAppSecret(""); setEditPassword(""); await appCredentialsQuery.refetch(); toast.success("Credenciais do aplicativo atualizadas", { description: "O servidor passa a usar as credenciais cifradas salvas." }); }, onError: error => toast.error("Não foi possível atualizar as credenciais", { description: error.message }) });
  const saveMutation = trpc.meta.settings.saveToken.useMutation({
    onSuccess: () => { setToken(""); utils.meta.settings.get.invalidate(); utils.meta.status.invalidate(); toast.success("Token Meta atualizado", { description: "As próximas consultas usarão o token salvo no banco." }); },
    onError: error => toast.error("Não foi possível salvar o token", { description: error.message }),
  });

  if (authLoading) return <section className="settings-page"><div className="settings-loading"><RefreshCw className="animate-spin" size={18} /> Validando acesso...</div></section>;
  if (!isAuthenticated) return <section className="settings-page"><div className="settings-login"><ShieldCheck size={30} /><h2>Configuração protegida</h2><p>Entre como gestor para cadastrar ou substituir as credenciais Meta. O segredo do aplicativo nunca é exibido na tela.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para continuar</button></div></section>;

  const summary = settingsQuery.data;
  const app = appCredentialsQuery.data;
  const appReady = Boolean(app?.appIdConfigured && app?.appSecretConfigured);
  return <section className="settings-page">
    <div className="page-heading"><div><p className="section-eyebrow">Workspace settings</p><h2 className="page-title">Configurações de integração Meta</h2><p className="section-detail">Gerencie a conexão da Graph API e as credenciais do aplicativo usadas no OAuth e nos webhooks de Leads Ads.</p></div><div className={`settings-status ${appReady ? "connected" : "pending"}`}><span className="pulse-dot" /> {appReady ? "App Meta configurado" : "App Meta pendente"}</div></div>
    <div className="settings-grid">
      <div className="panel settings-card">
        <div className="settings-card-heading"><div className="method-icon"><KeyRound size={18} /></div><div><h3>Aplicativo Meta · OAuth e Leads Ads</h3><p>Credenciais usadas para conectar Páginas do Facebook, recuperar leads e validar assinaturas de webhook.</p></div></div>
        <label className="settings-label">App ID<input className="settings-token-input" type="text" inputMode="numeric" autoComplete="off" value={appId || app?.appId || ""} onChange={event => setAppId(event.target.value)} placeholder="Informe o App ID Meta" aria-label="App ID da Meta" /></label>
        <label className="settings-label">Novo App Secret<input className="settings-token-input" type="password" autoComplete="new-password" value={appSecret} onChange={event => setAppSecret(event.target.value)} placeholder={app?.appSecretConfigured ? "Informe para substituir; valor atual oculto" : "Informe o App Secret Meta"} aria-label="Novo App Secret Meta" /></label>
        <label className="settings-label">Senha de autorização<input className="settings-token-input" type="password" autoComplete="current-password" value={editPassword} onChange={event => setEditPassword(event.target.value)} placeholder="Senha administrativa" aria-label="Senha de autorização para alterar credenciais" /></label>
        <div className="settings-security-note"><LockKeyhole size={16} /><span>O App Secret e a senha são enviados apenas ao servidor por conexão protegida. O segredo é cifrado no banco e nunca é devolvido ou exibido.</span></div>
        <div className="settings-detail-row"><span>App ID ativo</span><strong>{app?.appIdConfigured ? app.appId : "Pendente"}</strong></div>
        <div className="settings-detail-row"><span>App Secret</span><strong>{app?.appSecretConfigured ? "Configurado · valor oculto" : "Pendente"}</strong></div>
        <button className="button-primary settings-save" disabled={!/^\d{5,64}$/.test(appId || app?.appId || "") || appSecret.trim().length < 20 || editPassword.trim().length < 12 || saveAppCredentialsMutation.isPending} onClick={() => saveAppCredentialsMutation.mutate({ appId: appId || app?.appId || "", appSecret, editPassword })}><CheckCircle2 size={15} /> {saveAppCredentialsMutation.isPending ? "Validando e salvando…" : "Atualizar credenciais do app"}</button>
        <p className="settings-help">Toda alteração exige a senha de autorização do servidor. O App Secret existente nunca aparece nos campos; para mantê-lo, não use este formulário.</p>
      </div>
      <div className="panel settings-card">
        <div className="settings-card-heading"><div className="method-icon"><KeyRound size={18} /></div><div><h3>Token Meta Graph API</h3><p>Token usado pelo backend em consultas de contas, campanhas, anúncios e insights.</p></div></div>
        <label className="settings-label">Novo token Meta Graph<input className="settings-token-input" type="password" autoComplete="new-password" value={token} onChange={event => setToken(event.target.value)} placeholder={summary?.tokenLast4 ? `Token salvo · termina em ••••${summary.tokenLast4}` : "Cole aqui o token de acesso da Meta"} /></label>
        <div className="settings-security-note"><LockKeyhole size={16} /><span>Armazenamento seguro: o token é criptografado no servidor e apenas os últimos 4 caracteres ficam visíveis.</span></div>
        <button className="button-primary settings-save" disabled={token.trim().length < 20 || saveMutation.isPending} onClick={() => saveMutation.mutate({ token })}><CheckCircle2 size={15} /> {saveMutation.isPending ? "Validando e salvando..." : "Salvar novo token"}</button>
      </div>
      <div className="panel settings-card settings-info-card"><p className="section-eyebrow">Status do token Graph API</p><h3>{summary?.configured ? "Conexão pronta para sincronizar" : "Configure a primeira credencial"}</h3><div className="settings-detail-row"><span>Origem atual</span><strong>{summary?.source === "database" ? "Banco de dados" : summary?.source === "environment" ? "Variável de ambiente" : "Não configurado"}</strong></div><div className="settings-detail-row"><span>Identificação</span><strong>{summary?.tokenLast4 ? `••••${summary.tokenLast4}` : "—"}</strong></div><div className="settings-detail-row"><span>Última alteração</span><strong>{summary?.updatedAt ? new Date(summary.updatedAt).toLocaleString("pt-BR") : "Ainda não configurado"}</strong></div><p className="settings-help">Quando o token expirar ou apresentar erro de autenticação, basta cadastrar o novo valor acima. O backend passa a utilizá-lo automaticamente nas próximas chamadas.</p></div>
    </div>
  </section>;
}
