from pathlib import Path
p=Path('/home/ubuntu/meta-ads-command-center/server/metaAds.ts')
s=p.read_text().replace('campaign_id,campaign_name,ad_id,ad_name,adset_id,adset_name,effective_status,campaign_effective_status,impressions', 'campaign_id,campaign_name,ad_id,ad_name,adset_id,adset_name,impressions')
p.write_text(s)
