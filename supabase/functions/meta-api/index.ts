// meta-api — porta do backend Node (server/metaAds.ts) para Edge Function.
// Ações: accounts | status | dashboard | sync | creativePreview | aiSummary.
// A lógica Meta Graph vive em ../_shared/meta.ts (compartilhada com share-links).
import { json, preflight } from "../_shared/cors.ts";
import { userClient } from "../_shared/supabase.ts";
import {
  getAllDashboards,
  generateAiSummary,
  getConnectionStatus,
  getCreativePreview,
  getCreativePreviewByAdId,
  getDashboard,
  listAccounts,
  type DateRange,
  type Period,
} from "../_shared/meta.ts";

async function handle(action: string, body: Record<string, unknown>) {
  const period = (body.period as Period) ?? "last_30d";
  const dateRange = (body.dateRange as DateRange | undefined) ?? undefined;
  const accountId = body.accountId as string | undefined;

  switch (action) {
    case "accounts":
      return { accounts: await listAccounts() };
    case "status":
      return getConnectionStatus();
    case "dashboard":
      if (!accountId) throw new Error("accountId é obrigatório.");
      return accountId === "__all__" ? getAllDashboards(period, dateRange) : getDashboard(accountId, period, dateRange);
    case "sync":
      if (!accountId) throw new Error("accountId é obrigatório.");
      return accountId === "__all__" ? getAllDashboards(period, dateRange) : getDashboard(accountId, period, dateRange);
    case "creativePreview": {
      const adId = body.adId as string | undefined;
      if (!accountId || !adId) throw new Error("accountId e adId são obrigatórios.");
      return getCreativePreview(accountId, adId, (body.adFormat as string) ?? "MOBILE_FEED_STANDARD");
    }
    case "creativePreviewByAd": {
      const adId = body.adId as string | undefined;
      if (!adId) throw new Error("adId é obrigatório.");
      return getCreativePreviewByAdId(adId, (body.adFormat as string) ?? "MOBILE_FEED_STANDARD");
    }
    case "aiSummary": {
      const snapshot = accountId === "__all__"
        ? await getAllDashboards(period, dateRange)
        : await getDashboard(accountId ?? "", period, dateRange);
      return { text: generateAiSummary(snapshot), generatedAt: new Date().toISOString(), source: "built-in-summary" as const };
    }
    default:
      throw new Error(`Ação desconhecida: ${action}`);
  }
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: userData, error: userError } = await userClient(authHeader).auth.getUser();
    if (userError || !userData.user) return json({ error: "Não autenticado." }, { status: 401 });

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? "");
    if (!action) return json({ error: "action é obrigatório." }, { status: 400 });

    const result = await handle(action, body);
    return json(result);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
});
