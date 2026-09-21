from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/client/src/pages/Home.tsx')
s=p.read_text()
s=s.replace('onChange={event => setPeriod(event.target.value)}><option value="last_7d">', 'onChange={event => setPeriod(event.target.value as "last_7d" | "last_30d" | "last_90d" | "this_month")}><option value="last_7d">')
p.write_text(s)
