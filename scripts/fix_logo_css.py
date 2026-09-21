from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/client/src/index.css')
s=p.read_text().replace('.logo-upload input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }', '.logo-upload input { display: none; }')
p.write_text(s)
