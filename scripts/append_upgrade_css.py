from pathlib import Path

p = Path('/home/ubuntu/meta-ads-command-center/client/src/index.css')
s = p.read_text()
css = r'''
@layer components {
  .metric-grid { grid-template-columns: repeat(7, minmax(0, 1fr)); }
  .metric-grid .metric-card { min-width: 0; }
  .metric-grid .metric-value { font-size: 22px; }
  .logo-upload { position: relative; overflow: hidden; white-space: nowrap; }
  .logo-upload input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .ai-summary-panel { padding: 20px; border: 1px solid #3a3e65; border-radius: 13px; background: linear-gradient(145deg, rgba(35,29,73,.30), rgba(12,19,33,.86)); margin-bottom: 18px; }
  .ai-summary-header { display: flex; align-items: center; gap: 11px; }
  .ai-summary-header h3 { color: #f8fbff; font-family: "Space Grotesk", sans-serif; font-size: 18px; margin-top: 4px; }
  .ai-badge { margin-left: auto; color: #c4b5fd; border: 1px solid #514d83; border-radius: 999px; padding: 5px 9px; font-size: 9px; text-transform: uppercase; letter-spacing: .1em; }
  .ai-summary-text { white-space: pre-line; color: #cbd5e1; font-size: 12px; line-height: 1.75; margin-top: 16px; max-width: 900px; }
  .ai-disclaimer { color: #6f7e95; font-size: 9px; margin-top: 13px; }
  @media (max-width: 1350px) { .metric-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
  @media (max-width: 820px) { .metric-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 500px) { .metric-grid { grid-template-columns: 1fr; } .ai-badge { display: none; } }
}
'''
if 'ai-summary-panel' not in s:
    p.write_text(s + css)
