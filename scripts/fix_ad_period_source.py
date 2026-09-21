from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/client/src/pages/Home.tsx')
s=p.read_text().replace('const activeAds = snapshot?.ads?.length ? snapshot.ads : adMetrics;', 'const activeAds = snapshot?.ads ?? (snapshot ? [] : adMetrics);')
p.write_text(s)
