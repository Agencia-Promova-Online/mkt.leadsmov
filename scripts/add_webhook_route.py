from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/server/_core/index.ts')
s=p.read_text()
s=s.replace('import { serveStatic, setupVite } from "./vite";', 'import { serveStatic, setupVite } from "./vite";\nimport { registerMetaWebhook } from "../metaWebhook";')
s=s.replace('  registerOAuthRoutes(app);\n  // tRPC API', '  registerOAuthRoutes(app);\n  registerMetaWebhook(app);\n  // tRPC API')
p.write_text(s)
