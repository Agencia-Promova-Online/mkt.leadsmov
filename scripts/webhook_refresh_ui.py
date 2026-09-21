from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/client/src/pages/Home.tsx')
s=p.read_text()
s=s.replace('import { useMemo, useState } from "react";', 'import { useEffect, useMemo, useState } from "react";')
s=s.replace('const statusQuery = trpc.meta.status.useQuery(undefined, { refetchInterval: 300000 });', 'const statusQuery = trpc.meta.status.useQuery(undefined, { refetchInterval: 30000 });')
needle='  const syncMutation = trpc.meta.sync.useMutation({ onSuccess: () => { dashboardQuery.refetch(); accountQuery.refetch(); statusQuery.refetch(); aiSummaryQuery.refetch(); toast.success("Sincronização concluída", { description: `${selectedAccount.name} · ${periodLabel}` }); }, onError: () => toast.error("Não foi possível sincronizar esta conta agora.") });\n'
replacement=needle+'  useEffect(() => { if (statusQuery.data?.lastWebhookAt) { dashboardQuery.refetch(); } }, [statusQuery.data?.lastWebhookAt]);\n'
if needle not in s: raise SystemExit('sync marker not found')
s=s.replace(needle,replacement)
p.write_text(s)
