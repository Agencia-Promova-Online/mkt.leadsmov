from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/client/src/pages/Home.tsx')
s=p.read_text()
s=s.replace('const aiSummaryQuery = trpc.meta.aiSummary.useQuery({ accountId: selectedAccount.id, period }, { enabled: Boolean(dashboardQuery.data?.hasData) });', 'const aiSummaryQuery = trpc.meta.aiSummary.useQuery({ accountId: selectedAccount.id, period }, { enabled: activeView === "recommendations" && Boolean(dashboardQuery.data?.hasData) });')
s=s.replace('CPA médio mais alto', 'Custo por Resultado médio mais alto')
p.write_text(s)
