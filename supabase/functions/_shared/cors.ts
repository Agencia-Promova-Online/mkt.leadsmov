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
