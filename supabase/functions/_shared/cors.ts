// Utilitários HTTP compartilhados pelas Edge Functions.

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { "Content-Type": "application/json", ...corsHeaders, ...(init.headers ?? {}) },
  });
}

export function text(body: string, init: ResponseInit = {}): Response {
  return new Response(body, { ...init, headers: { ...corsHeaders, ...(init.headers ?? {}) } });
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: corsHeaders });
}

// Extrai a mensagem de um erro desconhecido. Erros do PostgREST (`.from()`/`.rpc()`)
// não são instâncias de Error — sem isto, `String(err)` devolve "[object Object]".
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object") {
    const detail = err as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown };
    const parts = [detail.message, detail.details, detail.hint, detail.code]
      .filter((part): part is string => typeof part === "string" && part.length > 0);
    if (parts.length) return parts.join(" · ");
    return JSON.stringify(err);
  }
  return String(err);
}
