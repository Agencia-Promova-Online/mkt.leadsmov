from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/client/src/pages/Home.tsx')
s=p.read_text()
needle='  useEffect(() => { if (statusQuery.data?.lastWebhookAt) { dashboardQuery.refetch(); } }, [statusQuery.data?.lastWebhookAt]);\n'
replacement='  useEffect(() => { if (statusQuery.data?.lastWebhookAt) { dashboardQuery.refetch(); } }, [statusQuery.data?.lastWebhookAt]);\n  useEffect(() => { if (accountQuery.data?.length && !accountQuery.data.some(account => account.id === selectedAccountId)) setSelectedAccountId(accountQuery.data[0].id); }, [accountQuery.data, selectedAccountId]);\n'
if needle not in s: raise SystemExit('effect marker not found')
s=s.replace(needle,replacement)
p.write_text(s)
