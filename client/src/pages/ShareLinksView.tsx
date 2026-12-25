import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Link2, Plus, Search, ShieldCheck, Trash2, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { metaApi } from "@/lib/metaApi";
import { shareApi, type CreateShareLinkInput } from "@/lib/shareApi";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";

type Period = "last_7d" | "last_30d" | "last_90d" | "this_month" | "custom";
type Account = { id: string; name: string; business?: string; hasData: boolean; status: "active" | "paused" | "attention" };

export default function ShareLinksView() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  if (!authLoading && !isAuthenticated) return <section className="share-page"><div className="shared-error share-login-card"><ShieldCheck size={30} /><h2>Área do gestor</h2><p>Faça login para criar e revogar links de clientes. Os links já compartilhados continuam públicos e somente leitura.</p><button className="button-primary" onClick={() => startLogin()}>Entrar para gerenciar</button></div></section>;
  const accountsQuery = useQuery({ queryKey: ["meta", "accounts"], queryFn: metaApi.accounts, refetchInterval: 300000 });
  const linksQuery = useQuery({ queryKey: ["share", "links"], queryFn: shareApi.list });
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [period, setPeriod] = useState<Period>("last_30d");
  const [customSince, setCustomSince] = useState("");
  const [customUntil, setCustomUntil] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [accountSearch, setAccountSearch] = useState("");
  const [showAds, setShowAds] = useState(true);
  const [showRecommendations, setShowRecommendations] = useState(false);
  const [allowAccountSwitch, setAllowAccountSwitch] = useState(true);
  const [expires, setExpires] = useState("never");
  const accounts = (accountsQuery.data ?? []) as Account[];
  const createMutation = useMutation({
    mutationFn: (input: CreateShareLinkInput) => shareApi.create(input),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["share", "links"] }); setName(""); setSelectedIds([]); toast.success("Link criado com escopo controlado."); },
    onError: error => toast.error((error as Error).message),
  });
  const revokeMutation = useMutation({
    mutationFn: (token: string) => shareApi.revoke(token),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["share", "links"] }); toast.success("Link revogado."); },
    onError: error => toast.error((error as Error).message),
  });
  const canCreate = name.trim().length >= 2 && selectedIds.length > 0 && (period !== "custom" || (Boolean(customSince) && Boolean(customUntil) && customSince <= customUntil));
  const selectedNames = useMemo(() => accounts.filter(account => selectedIds.includes(account.id)).map(account => account.name), [accounts, selectedIds]);
  const filteredAccounts = useMemo(() => { const query = accountSearch.trim().toLocaleLowerCase("pt-BR"); return query ? accounts.filter(account => `${account.name} ${account.business ?? ""} ${account.id}`.toLocaleLowerCase("pt-BR").includes(query)) : accounts; }, [accounts, accountSearch]);

  function toggleAccount(id: string) { setSelectedIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]); }
  function create() {
    if (!canCreate) return;
    const expiresAt = expires === "never" ? null : new Date(Date.now() + Number(expires) * 86400000).toISOString();
    createMutation.mutate({ name: name.trim(), accountIds: selectedIds, period, dateRange: period === "custom" ? { since: customSince, until: customUntil } : null, expiresAt, settings: { showAds, showRecommendations, allowAccountSwitch } });
  }
  function shareUrl(token: string) { return `${window.location.origin}/share/${token}`; }
  async function copy(token: string) { await navigator.clipboard.writeText(shareUrl(token)); toast.success("Link copiado."); }

  return <section className="share-page">
    <div className="page-heading"><div><p className="section-eyebrow">Client access</p><h2 className="page-title">Links de visualização</h2><p className="section-detail">Crie uma visão somente leitura com contas e permissões escolhidas por você.</p></div><div className="share-security"><ShieldCheck size={17} /> Sem acesso ao Ads Manager</div></div>
    <div className="share-layout">
      <div className="panel share-builder"><div className="share-builder-title"><div className="method-icon"><Plus size={18} /></div><div><h3>Novo link para cliente</h3><p>O cliente só verá as contas selecionadas abaixo.</p></div></div>
        <label className="share-label">Nome do cliente ou projeto<input className="share-input" value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Cliente Ezequias" /></label>
        <div className="share-form-row"><label className="share-label">Visualização padrão<select className="share-input" value={period} onChange={event => setPeriod(event.target.value as Period)}><option value="last_7d">Últimos 7 dias</option><option value="last_30d">Últimos 30 dias</option><option value="last_90d">Últimos 90 dias</option><option value="this_month">Este mês</option><option value="custom">Personalizado</option></select></label><label className="share-label">Expiração<select className="share-input" value={expires} onChange={event => setExpires(event.target.value)}><option value="never">Sem expiração</option><option value="7">7 dias</option><option value="30">30 dias</option><option value="90">90 dias</option></select></label></div>{period === "custom" && <div className="share-form-row custom-share-dates"><label className="share-label">Data inicial<input className="share-input" type="date" value={customSince} onChange={event => setCustomSince(event.target.value)} /></label><label className="share-label">Data final<input className="share-input" type="date" value={customUntil} onChange={event => setCustomUntil(event.target.value)} /></label></div>}
        <p className="share-label">Contas autorizadas <span>{selectedIds.length} selecionada(s)</span></p><div className="account-picker-search"><Search size={14} /><input value={accountSearch} onChange={event => setAccountSearch(event.target.value)} placeholder="Pesquisar pelo nome da conta..." aria-label="Pesquisar contas autorizadas" /><small>{filteredAccounts.length} de {accounts.length}</small></div><div className="account-picker">{filteredAccounts.map(account => <label className={`account-option ${selectedIds.includes(account.id) ? "selected" : ""}`} key={account.id}><input type="checkbox" checked={selectedIds.includes(account.id)} onChange={() => toggleAccount(account.id)} /><span className="account-check" /><span><strong>{account.name}</strong><small>{account.business ?? "Conta Meta Ads"}</small></span></label>)}{!filteredAccounts.length && <div className="account-picker-empty">Nenhuma conta encontrada.</div>}</div>
        <div className="share-options"><label><input type="checkbox" checked={showAds} onChange={event => setShowAds(event.target.checked)} /> Permitir aba de anúncios</label><label><input type="checkbox" checked={showRecommendations} onChange={event => setShowRecommendations(event.target.checked)} /> Permitir recomendações</label><label><input type="checkbox" checked={allowAccountSwitch} onChange={event => setAllowAccountSwitch(event.target.checked)} /> Permitir alternar entre contas selecionadas</label></div>
        <div className="share-preview"><UsersRound size={15} /><span><strong>{name || "Cliente"}</strong> verá {selectedNames.length ? selectedNames.join(", ") : "as contas escolhidas"}.</span></div><button className="button-primary share-create" disabled={!canCreate || createMutation.isPending} onClick={create}><Link2 size={15} /> {createMutation.isPending ? "Criando..." : "Criar link seguro"}</button>
      </div>
      <div className="share-list"><div className="share-list-header"><div><p className="section-eyebrow">Links ativos e históricos</p><h3>Compartilhamentos</h3></div><span className="share-count">{linksQuery.data?.length ?? 0}</span></div>{linksQuery.isLoading ? <div className="share-empty">Carregando seus links...</div> : !linksQuery.data?.length ? <div className="share-empty"><Link2 size={24} /><p>Nenhum link criado ainda.</p><small>Escolha as contas ao lado para gerar o primeiro acesso do cliente.</small></div> : <div className="share-link-stack">{linksQuery.data.map(link => <article className={`share-link-card ${link.revokedAt ? "revoked" : ""}`} key={link.token}><div className="share-card-top"><div><h4>{link.name}</h4><p>{link.accountIds.length} conta(s) · {link.period === "last_7d" ? "7 dias" : link.period === "last_90d" ? "90 dias" : link.period === "this_month" ? "este mês" : link.period === "custom" ? `${link.customSince ?? ""} – ${link.customUntil ?? ""}` : "30 dias"}</p></div><span className={link.revokedAt ? "share-status revoked" : "share-status"}>{link.revokedAt ? "Revogado" : "Ativo"}</span></div><div className="share-url">{shareUrl(link.token)}</div><div className="share-card-actions">{!link.revokedAt && <button className="button-secondary small" onClick={() => copy(link.token)}><Copy size={14} /> Copiar</button>}{!link.revokedAt && <button className="button-danger small" onClick={() => revokeMutation.mutate(link.token)}><Trash2 size={14} /> Revogar</button>}</div></article>)}</div>}</div>
    </div>
  </section>;
}
