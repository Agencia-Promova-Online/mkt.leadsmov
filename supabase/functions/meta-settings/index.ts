// meta-settings — token Meta Graph global (Configurações de integração).
// Porta server/metaSettings.ts: get (resumo) e saveToken (valida + cifra + upsert).
// O token é cifrado com AES-256-GCM (chave = SHA-256 de JWT_SECRET, partes em
// base64url) no mesmo formato lido por ../_shared/meta.ts.
import { json, preflight } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";

const SETTINGS_ID = 1;
const apiVersion = Deno.env.get("META_GRAPH_API_VERSION") ?? "v26.0";
const envMetaToken = Deno.env.get("META_ACCESS_TOKEN") ?? "";
const tokenSecret = Deno.env.get("JWT_SECRET") ?? "meta-ads-command-center-secret";

function toBase64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function encryptToken(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tokenSecret));
  const cryptoKey = await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, new TextEncoder().encode(value)));
  // crypto.subtle.encrypt devolve ciphertext||tag (16 bytes). O formato persistido
  // separa as partes: iv.tag.encrypted — idêntico ao backend Node.
  const data = encrypted.slice(0, encrypted.length - 16);
  const tag = encrypted.slice(encrypted.length - 16);
  return `${toBase64url(iv)}.${toBase64url(tag)}.${toBase64url(data)}`;
}

type SettingsRow = { encryptedAccessToken?: string | null; tokenLast4?: string | null; updatedAt?: string | null };

async function getMetaSettingsSummary() {
  const admin = adminClient();
  const { data } = await admin.from("meta_api_settings").select("*").eq("id", SETTINGS_ID).maybeSingle();
  const row = (data as SettingsRow | null) ?? null;
  return {
    configured: Boolean(row?.encryptedAccessToken || envMetaToken),
    tokenLast4: row?.tokenLast4 ?? (envMetaToken ? envMetaToken.slice(-4) : null),
    source: row?.encryptedAccessToken ? ("database" as const) : envMetaToken ? ("environment" as const) : ("none" as const),
    updatedAt: row?.updatedAt ?? null,
  };
}

async function saveMetaAccessToken(token: string, updatedByOpenId: string) {
  const normalized = token.trim();
  if (normalized.length < 20) throw new Error("O token Meta parece incompleto. Cole o token de acesso completo.");
  const validationUrl = new URL(`https://graph.facebook.com/${apiVersion}/me`);
  validationUrl.searchParams.set("fields", "id");
  validationUrl.searchParams.set("access_token", normalized);
  const validationResponse = await fetch(validationUrl);
  const validationBody = (await validationResponse.json()) as { id?: string; error?: { message?: string } };
  if (!validationResponse.ok || !validationBody.id) throw new Error(validationBody.error?.message ?? "A Meta não aceitou este token.");

  const admin = adminClient();
  const encryptedAccessToken = await encryptToken(normalized);
  const { error } = await admin.from("meta_api_settings").upsert(
    {
      id: SETTINGS_ID,
      encryptedAccessToken,
      tokenLast4: normalized.slice(-4),
      updatedByOpenId,
      updatedAt: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) throw new Error(error.message || "Banco de dados indisponível para salvar o token.");
  return getMetaSettingsSummary();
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
    switch (action) {
      case "get":
        return json(await getMetaSettingsSummary());
      case "saveToken":
        return json(await saveMetaAccessToken(String(body.token ?? ""), userData.user.id));
      default:
        throw new Error(`Ação desconhecida: ${action}`);
    }
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
});
