from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/server/metaAds.ts')
s=p.read_text()
s=s.replace('const list = (response.data ?? []).map(account => ({ id: accountPath(account.id), name: account.name ?? account.id, business: account.business_name, currency: account.currency ?? "BRL", status: account.account_status === 1 ? "active" : account.account_status ? "attention" : "paused", hasData: true, source: "meta_graph_api" as const }));', 'const list: MetaAccount[] = (response.data ?? []).map(account => ({ id: accountPath(account.id), name: account.name ?? account.id, business: account.business_name, currency: account.currency ?? "BRL", status: (account.account_status === 1 ? "active" : account.account_status ? "attention" : "paused") as MetaAccount["status"], hasData: true, source: "meta_graph_api" as const }));')
p.write_text(s)
