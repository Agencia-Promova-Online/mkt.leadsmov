// Estado assinado do OAuth (guia, seção 4.1): leva workspace_id, user_id e
// validade curta, protegido por HMAC-SHA256 com STATE_SECRET.
import { STATE_SECRET } from "./env.ts";
import { hmacSha256Hex } from "./graph.ts";

export type OAuthState = {
  workspace_id: string;
  user_id: string;
  exp: number; // timestamp em segundos
};

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return atob(padded);
}

export async function signState(state: OAuthState): Promise<string> {
  const payload = base64url(new TextEncoder().encode(JSON.stringify(state)));
  const signature = await hmacSha256Hex(STATE_SECRET, payload);
  return `${payload}.${signature}`;
}

export async function verifyState(value: string): Promise<OAuthState | null> {
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;
  const expected = await hmacSha256Hex(STATE_SECRET, payload);
  if (expected !== signature) return null;
  try {
    const state = JSON.parse(fromBase64url(payload)) as OAuthState;
    if (!state.exp || state.exp * 1000 < Date.now()) return null;
    return state;
  } catch {
    return null;
  }
}
