import { supabase } from "@/lib/supabase";

// Chama uma Edge Function e normaliza o erro no mesmo padrão em todo o painel.
export async function invokeFunction<T>(name: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let detail = error.message;
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === "function") {
      const parsed = (await context.json().catch(() => null)) as { error?: string } | null;
      if (parsed?.error) detail = String(parsed.error);
    }
    throw new Error(detail);
  }
  if (data && typeof data === "object" && "error" in data) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as T;
}
