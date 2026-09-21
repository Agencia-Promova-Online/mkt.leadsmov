from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/client/src/pages/Home.tsx')
s=p.read_text()
s=s.replace('{statusQuery.data?.lastSyncedAt ? `Última sincronização · ${new Date(statusQuery.data.lastSyncedAt).toLocaleString("pt-BR")}` : "Aguardando primeira sincronização"}', '{statusQuery.data?.lastSyncedAt ? `Última sincronização · ${new Date(statusQuery.data.lastSyncedAt).toLocaleString("pt-BR")}` : "Aguardando primeira sincronização"}{statusQuery.data?.lastWebhookAt ? ` · Webhook ${new Date(statusQuery.data.lastWebhookAt).toLocaleString("pt-BR")}` : ""}')
p.write_text(s)
