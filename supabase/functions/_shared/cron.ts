// Autorização das funções chamadas pelo pg_cron.
// Quando CRON_SECRET está configurado, exige o cabeçalho `x-cron-secret`.
// Sem CRON_SECRET (ambiente local) a chamada é liberada.
import { CRON_SECRET } from "./env.ts";

export function isAuthorizedCron(req: Request): boolean {
  if (!CRON_SECRET) return true;
  return req.headers.get("x-cron-secret") === CRON_SECRET;
}
