// Cliente da Graph API da Meta (guia, seções 4–6, 11).
import { META_APP_ID, META_APP_SECRET, META_GRAPH_VERSION } from "./env.ts";

const GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

export type GraphList<T> = { data?: T[]; paging?: { next?: string }; error?: GraphError };
export type GraphError = { message?: string; code?: number; error_subcode?: number; type?: string };

// HMAC-SHA256 em hexadecimal (usado no appsecret_proof e na validação do webhook).
export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// appsecret_proof = HMAC-SHA256(token, app_secret) quando exigido pelo app.
export async function appsecretProof(token: string): Promise<string> {
  return hmacSha256Hex(META_APP_SECRET, token);
}

export class GraphApiError extends Error {
  code?: number;
  subcode?: number;
  constructor(message: string, code?: number, subcode?: number) {
    super(message);
    this.name = "GraphApiError";
    this.code = code;
    this.subcode = subcode;
  }
}

// Códigos de limite de requisições da Graph API (cota do app/usuário).
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80004]);
const RETRY_DELAYS_MS = [1500, 4000, 10000, 20000, 30000];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// GET com retry exponencial: o sync faz centenas de chamadas em rajada e a Meta
// responde "(#4) Application request limit reached"; sem retry os ativos sumiriam
// silenciosamente (as listagens devolvem lista vazia).
async function fetchGraphJson<T>(url: string): Promise<T & { error?: GraphError }> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url);
    const body = (await res.json()) as T & { error?: GraphError };
    const code = body?.error?.code;
    const isRateLimit = typeof code === "number" && RATE_LIMIT_CODES.has(code);
    if (isRateLimit && attempt < RETRY_DELAYS_MS.length) {
      await sleep(RETRY_DELAYS_MS[attempt]);
      continue;
    }
    return body;
  }
}

// GET único na Graph API. `path` é relativo (ex.: "me/accounts" ou "{id}").
export async function graphGet<T>(
  path: string,
  params: Record<string, string>,
  token: string,
): Promise<T> {
  const url = new URL(`${GRAPH_BASE}/${path.replace(/^\//, "")}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("access_token", token);
  if (META_APP_SECRET) url.searchParams.set("appsecret_proof", await appsecretProof(token));

  const body = await fetchGraphJson<T>(url.toString());
  if (body && typeof body === "object" && "error" in body && body.error) {
    throw new GraphApiError(body.error.message ?? "Erro da Graph API", body.error.code, body.error.error_subcode);
  }
  return body;
}

// Percorre a paginação (`paging.next`) e devolve a lista completa.
export async function listGraphPages<T>(
  path: string,
  params: Record<string, string>,
  token: string,
): Promise<T[]> {
  const out: T[] = [];
  let nextUrl: string | null = `${GRAPH_BASE}/${path.replace(/^\//, "")}`;
  const first = new URL(nextUrl);
  for (const [key, value] of Object.entries({ ...params, limit: params.limit ?? "100" })) {
    first.searchParams.set(key, value);
  }
  nextUrl = first.toString();

  while (nextUrl) {
    const url = new URL(nextUrl);
    if (!url.searchParams.has("access_token")) url.searchParams.set("access_token", token);
    if (META_APP_SECRET && !url.searchParams.has("appsecret_proof")) {
      url.searchParams.set("appsecret_proof", await appsecretProof(token));
    }
    const body = await fetchGraphJson<GraphList<T>>(url.toString());
    if (body.error) throw new GraphApiError(body.error.message ?? "Erro da Graph API", body.error.code, body.error.error_subcode);
    if (body.data) out.push(...body.data);
    nextUrl = body.paging?.next ?? null;
  }
  return out;
}

// listGraphPages que nunca aborta o fluxo: devolve erro no lugar de lançar.
export async function listGraphPagesSafe<T>(
  path: string,
  params: Record<string, string>,
  token: string,
): Promise<{ data: T[]; error?: string }> {
  try {
    return { data: await listGraphPages<T>(path, params, token) };
  } catch (err) {
    return { data: [], error: err instanceof Error ? err.message : String(err) };
  }
}

export type DebugTokenResult = {
  data?: {
    app_id?: string;
    type?: string;
    application?: string;
    is_valid?: boolean;
    expires_at?: number;
    data_access_expires_at?: number;
    scopes?: string[];
    granular_scopes?: Array<{ scope?: string; target_ids?: string[] }>;
    user_id?: string;
  };
  error?: GraphError;
};

// debug_token (guia, seção 5): o que foi realmente concedido.
export async function debugToken(inputToken: string): Promise<DebugTokenResult["data"]> {
  const url = new URL(`${GRAPH_BASE}/debug_token`);
  url.searchParams.set("input_token", inputToken);
  url.searchParams.set("access_token", `${META_APP_ID}|${META_APP_SECRET}`);
  const res = await fetch(url.toString());
  const body = (await res.json()) as DebugTokenResult;
  if (body.error) throw new GraphApiError(body.error.message ?? "Erro no debug_token", body.error.code, body.error.error_subcode);
  return body.data;
}

// Troca o código curto por token de longa duração (guia, seção 4.3).
export async function exchangeCodeForToken(
  code: string,
  redirectUri: string,
): Promise<{ access_token: string; token_type?: string; expires_in?: number }> {
  const url = new URL(`${GRAPH_BASE}/oauth/access_token`);
  url.searchParams.set("client_id", META_APP_ID);
  url.searchParams.set("client_secret", META_APP_SECRET);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("code", code);
  const shortRes = await fetch(url.toString());
  const shortBody = (await shortRes.json()) as { access_token?: string; error?: GraphError };
  if (shortBody.error || !shortBody.access_token) {
    throw new GraphApiError(shortBody.error?.message ?? "Falha ao trocar o código por token.", shortBody.error?.code);
  }

  const longUrl = new URL(`${GRAPH_BASE}/oauth/access_token`);
  longUrl.searchParams.set("grant_type", "fb_exchange_token");
  longUrl.searchParams.set("client_id", META_APP_ID);
  longUrl.searchParams.set("client_secret", META_APP_SECRET);
  longUrl.searchParams.set("fb_exchange_token", shortBody.access_token);
  const longRes = await fetch(longUrl.toString());
  const longBody = (await longRes.json()) as { access_token?: string; token_type?: string; expires_in?: number; error?: GraphError };
  if (longBody.error || !longBody.access_token) {
    throw new GraphApiError(longBody.error?.message ?? "Falha ao obter o token de longa duração.", longBody.error?.code);
  }
  return { access_token: longBody.access_token, token_type: longBody.token_type, expires_in: longBody.expires_in };
}
