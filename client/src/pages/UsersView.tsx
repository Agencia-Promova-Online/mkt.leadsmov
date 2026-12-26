import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { invokeFunction } from "@/lib/invokeFunction";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";

type AccessUser = {
  user_id: string;
  role: string;
  created_at: string;
  email: string | null;
  name: string | null;
  is_self: boolean;
};

const ROLES = ["member", "admin", "owner"] as const;

const roleLabel: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Membro" };

export default function UsersView() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [users, setUsers] = useState<AccessUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<string>("member");

  const load = useCallback(async (ws: string) => {
    setLoading(true);
    try {
      const result = await invokeFunction<{ users: AccessUser[] }>("manage-users", { action: "list", workspace_id: ws });
      setUsers(result.users ?? []);
    } catch (error) {
      toast.error("Falha ao carregar usuários", { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setLoading(false);
    }
  }, []);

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

  const createUser = useCallback(async () => {
    if (!workspaceId) return;
    if (!email.includes("@") || password.length < 6) {
      toast.error("Informe um e-mail válido e senha com ao menos 6 caracteres.");
      return;
    }
    setBusy("create");
    try {
      await invokeFunction("manage-users", { action: "create", workspace_id: workspaceId, email: email.trim(), name: name.trim(), password, role });
      toast.success("Usuário adicionado", { description: email.trim() });
      setEmail("");
      setName("");
      setPassword("");
      setRole("member");
      await load(workspaceId);
    } catch (error) {
      toast.error("Não foi possível adicionar o usuário", { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(null);
    }
  }, [workspaceId, email, name, password, role, load]);

  const removeUser = useCallback(
    async (user: AccessUser) => {
      if (!workspaceId) return;
      const confirmMessage = `Remover o acesso de ${user.email ?? user.user_id}? A conta também será excluída.`;
      if (!window.confirm(confirmMessage)) return;
      setBusy(`del:${user.user_id}`);
      try {
        await invokeFunction("manage-users", { action: "delete", workspace_id: workspaceId, user_id: user.user_id });
        toast.success("Acesso removido", { description: user.email ?? user.user_id });
        await load(workspaceId);
      } catch (error) {
        toast.error("Não foi possível remover", { description: error instanceof Error ? error.message : String(error) });
      } finally {
        setBusy(null);
      }
    },
    [workspaceId, load]
  );

  if (authLoading) {
    return <section className="settings-page"><div className="settings-loading"><RefreshCw className="animate-spin" size={18} /> Validando acesso...</div></section>;
  }
  if (!isAuthenticated) {
    return <section className="settings-page"><div className="settings-login"><ShieldCheck size={30} /><h2>Área de acesso protegida</h2><p>Entre para gerenciar quem pode acessar o painel.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para continuar</button></div></section>;
  }

  return <section className="settings-page" id="users">
    <div className="page-heading">
      <div>
        <p className="section-eyebrow">Acesso ao sistema</p>
        <h2 className="page-title">Usuários</h2>
        <p className="section-detail">Adicione contas com acesso ao painel e remova quem não deve mais entrar.</p>
      </div>
    </div>

    <div className="panel settings-card">
      <div className="share-list-header">
        <UserPlus size={18} />
        <div><h3>Novo usuário</h3><p>Defina o e-mail, a senha inicial e o nível de acesso.</p></div>
      </div>
      <div className="mapping-stack">
        <div className="user-form-grid">
          <label className="share-label"><span>Nome</span>
            <input className="share-input" value={name} onChange={event => setName(event.target.value)} placeholder="ex.: Maria Souza" />
          </label>
          <label className="share-label"><span>E-mail</span>
            <input className="share-input" type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="pessoa@empresa.com" />
          </label>
          <label className="share-label"><span>Senha inicial</span>
            <input className="share-input" type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder="mín. 6 caracteres" />
          </label>
          <label className="share-label"><span>Permissão</span>
            <select className="share-input" value={role} onChange={event => setRole(event.target.value)}>
              {ROLES.map(item => <option key={item} value={item}>{roleLabel[item]}</option>)}
            </select>
          </label>
        </div>
        <div className="share-card-actions">
          <small className="settings-help">A pessoa entra em /login com este e-mail e senha.</small>
          <button className="button-primary small" onClick={() => void createUser()} disabled={!workspaceId || busy === "create"}>
            <UserPlus size={14} /> {busy === "create" ? "Adicionando..." : "Adicionar usuário"}
          </button>
        </div>
      </div>
    </div>

    <div className="panel settings-card">
      <div className="share-list-header">
        <ShieldCheck size={18} />
        <div><h3>Com acesso</h3><p>{users.length} usuário(s) no workspace.</p></div>
        {workspaceId && <button className="button-secondary small" onClick={() => load(workspaceId)} disabled={loading}><RefreshCw size={14} /> Atualizar</button>}
      </div>

      {!workspaceId ? <div className="share-empty"><Loader2 size={22} className="animate-spin" /><p>Preparando workspace...</p></div> : loading ? <p className="share-empty">Carregando usuários…</p> : users.length ? <div className="shared-table-wrap">
        <table>
          <thead><tr><th>Usuário</th><th>Permissão</th><th>Adicionado em</th><th>Ações</th></tr></thead>
          <tbody>
            {users.map(user => <tr key={user.user_id}>
              <td>
                <strong>{user.name || user.email || user.user_id}</strong>
                <small>{user.email ?? "sem e-mail"}{user.is_self ? " · você" : ""}</small>
              </td>
              <td>{roleLabel[user.role] ?? user.role}</td>
              <td>{new Date(user.created_at).toLocaleString("pt-BR")}</td>
              <td>
                {user.is_self
                  ? <span className="settings-help">—</span>
                  : <button className="button-danger small" disabled={busy === `del:${user.user_id}`} onClick={() => void removeUser(user)}>
                    <Trash2 size={13} /> {busy === `del:${user.user_id}` ? "Removendo..." : "Remover"}
                  </button>}
              </td>
            </tr>)}
          </tbody>
        </table>
      </div> : <div className="share-empty"><ShieldCheck size={24} /><p>Nenhum usuário adicional. Adicione o primeiro acima.</p></div>}
    </div>
  </section>;
}
