import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, WalletCards } from "lucide-react";

type SearchAccount = { id: string; name: string; hasData?: boolean };

export default function AccountSearchSelect({ accounts, value, onChange, className = "" }: { accounts: SearchAccount[]; value: string; onChange: (value: string) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = accounts.find(account => account.id === value);
  const realAccounts = useMemo(() => accounts.filter(account => account.id !== "__all__"), [accounts]);
  const filtered = useMemo(() => { const normalized = search.trim().toLocaleLowerCase("pt-BR"); return normalized ? accounts.filter(account => `${account.name} ${account.id}`.toLocaleLowerCase("pt-BR").includes(normalized)) : accounts; }, [accounts, search]);

  useEffect(() => { const close = (event: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false); }; document.addEventListener("mousedown", close); return () => document.removeEventListener("mousedown", close); }, []);
  function choose(account: SearchAccount) { onChange(account.id); setSearch(""); setOpen(false); }

  return <div className={`account-search-select ${open ? "open" : ""} ${className}`} ref={rootRef}>
    <button type="button" className="account-search-trigger" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(current => !current)}><WalletCards size={15} /><span className="account-search-selected">{selected?.name ?? "Selecione uma conta"}{selected?.hasData !== undefined && <small> · {selected.hasData ? "com dados" : "sem dados"}</small>}</span><ChevronDown size={15} /></button>
    {open && <div className="account-search-menu"><div className="account-search-input"><Search size={14} /><input autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="Pesquisar conta..." aria-label="Pesquisar conta de anúncios" /></div><div className="account-search-results" role="listbox">{filtered.length ? filtered.map(account => <button type="button" role="option" aria-selected={account.id === value} className="account-search-option" key={account.id} onClick={() => choose(account)}><span><strong>{account.name}</strong>{account.hasData !== undefined && <small>{account.hasData ? "Com dados" : "Sem dados"}</small>}</span>{account.id === value && <Check size={15} />}</button>) : <div className="account-search-empty">Nenhuma conta encontrada</div>}</div><div className="account-search-count">{filtered.filter(account => account.id !== "__all__").length} de {realAccounts.length} contas</div></div>}
  </div>;
}
