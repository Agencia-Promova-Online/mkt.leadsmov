import { useState } from "react";
import { CheckCircle2, KeyRound, LockKeyhole, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";

export default function MetaSettingsView() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [token, setToken] = useState("");
  const settingsQuery = trpc.meta.settings.get.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  const utils = trpc.useUtils();
  const saveMutation = trpc.meta.settings.saveToken.useMutation({
    onSuccess: () => { setToken(""); utils.meta.settings.get.invalidate(); utils.meta.status.invalidate(); toast.success("Token Meta atualizado", { description: "As próximas consultas usarão o token salvo no banco." }); },
    onError: error => toast.error("Não foi possível salvar o token", { description: error.message }),
  });

  if (authLoading) return <section className="settings-page"><div className="settings-loading"><RefreshCw className="animate-spin" size={18} /> Validando acesso...</div></section>;
  if (!isAuthenticated) return <section className="settings-page"><div className="settings-login"><ShieldCheck size={30} /><h2>Configuração protegida</h2><p>Entre como gestor para cadastrar ou substituir o token da Meta Graph API. O token nunca é exibido na tela.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para continuar</button></div></section>;

  const summary = settingsQuery.data;
  return <section className="settings-page">
    <div className="page-heading"><div><p className="section-eyebrow">Workspace settings</p><h2 className="page-title">Conexão Meta Graph API</h2><p className="section-detail">Troque o token quando ele expirar sem alterar o código ou reiniciar a configuração do projeto.</p></div><div className={`settings-status ${summary?.configured ? "connected" : "pending"}`}><span className="pulse-dot" /> {summary?.configured ? "Token configurado" : "Token pendente"}</div></div>
    <div className="settings-grid">
      <div className="panel settings-card">
        <div className="settings-card-heading"><div className="method-icon"><KeyRound size={18} /></div><div><h3>Token de acesso</h3><p>Token usado pelo backend em todas as consultas de contas, campanhas, anúncios e insights.</p></div></div>
        <label className="settings-label">Novo token Meta Graph<input className="settings-token-input" type="password" autoComplete="new-password" value={token} onChange={event => setToken(event.target.value)} placeholder={summary?.tokenLast4 ? `Token salvo · termina em ••••${summary.tokenLast4}` : "Cole aqui o token de acesso da Meta"} /></label>
        <div className="settings-security-note"><LockKeyhole size={16} /><span>Armazenamento seguro: o token é criptografado no servidor e apenas os últimos 4 caracteres ficam visíveis.</span></div>
        <button className="button-primary settings-save" disabled={token.trim().length < 20 || saveMutation.isPending} onClick={() => saveMutation.mutate({ token })}><CheckCircle2 size={15} /> {saveMutation.isPending ? "Validando e salvando..." : "Salvar novo token"}</button>
      </div>
      <div className="panel settings-card settings-info-card"><p className="section-eyebrow">Status da credencial</p><h3>{summary?.configured ? "Conexão pronta para sincronizar" : "Configure a primeira credencial"}</h3><div className="settings-detail-row"><span>Origem atual</span><strong>{summary?.source === "database" ? "Banco de dados" : summary?.source === "environment" ? "Variável de ambiente" : "Não configurado"}</strong></div><div className="settings-detail-row"><span>Identificação</span><strong>{summary?.tokenLast4 ? `••••${summary.tokenLast4}` : "—"}</strong></div><div className="settings-detail-row"><span>Última alteração</span><strong>{summary?.updatedAt ? new Date(summary.updatedAt).toLocaleString("pt-BR") : "Ainda não configurado"}</strong></div><p className="settings-help">Quando o token completar seis meses ou apresentar erro de autenticação, basta colar o novo valor acima. O backend passa a utilizá-lo automaticamente nas próximas chamadas.</p></div>
    </div>
  </section>;
}
