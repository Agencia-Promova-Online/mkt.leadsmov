// meta-oauth-start — guia, seção 4.1.
// Recebe { workspace_id } de um usuário autenticado e devolve a URL do diálogo
// de login do Facebook com o `state` assinado.
import { META_APP_ID, META_GRAPH_VERSION, META_OAUTH_REDIRECT_URI, OAUTH_SCOPES, requireEnv } from "../_shared/env.ts";
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";
import { signState } from "../_shared/state.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Use POST" }, { status: 405 });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: userData, error: userError } = await userClient(authHeader).auth.getUser();
    if (userError || !userData.user) return json({ error: "Não autenticado." }, { status: 401 });
    const userId = userData.user.id;

    const body = (await req.json().catch(() => ({}))) as { workspace_id?: string };
    const workspaceId = body.workspace_id;
    if (!workspaceId) return json({ error: "workspace_id é obrigatório." }, { status: 400 });

    const admin = adminClient();
    const { data: member } = await admin
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!member) return json({ error: "Usuário não é membro deste workspace." }, { status: 403 });

    requireEnv("META_APP_ID", "META_APP_SECRET", "META_OAUTH_REDIRECT_URI");

    const state = await signState({
      workspace_id: workspaceId,
      user_id: userId,
      exp: Math.floor(Date.now() / 1000) + 600, // 10 minutos
    });

    const url = new URL(`https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`);
    url.searchParams.set("client_id", META_APP_ID);
    url.searchParams.set("redirect_uri", META_OAUTH_REDIRECT_URI);
    url.searchParams.set("state", state);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", OAUTH_SCOPES.join(","));

    return json({ url: url.toString() });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
