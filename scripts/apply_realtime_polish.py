from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/client/src/pages/Home.tsx')
s=p.read_text()
s=s.replace('python-placeholder-do-not-use', 'python-placeholder-do-not-use')
s=s.replace('Dados validados via Meta Marketing API', '{snapshot?.source === "meta_graph_api" ? "Dados atualizados via Meta Graph API" : "Dados exibidos via snapshot local"}')
p.write_text(s)
