import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { metaApiSettings } from "../drizzle/schema";
import { getDb } from "./db";
import { ENV } from "./_core/env";

const SETTINGS_ID = 1;
const algorithm = "aes-256-gcm";
function key() { return createHash("sha256").update(ENV.cookieSecret || "meta-ads-command-center-secret").digest(); }

function encrypt(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(algorithm, key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
}
function decrypt(value: string) {
  const [ivText, tagText, encryptedText] = value.split(".");
  if (!ivText || !tagText || !encryptedText) throw new Error("Token Meta armazenado em formato inválido.");
  const decipher = createDecipheriv(algorithm, key(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64url")), decipher.final()]).toString("utf8");
}

export async function getStoredMetaAccessToken() {
  const db = await getDb();
  if (!db) return ENV.metaAccessToken;
  const rows = await db.select().from(metaApiSettings).where(eq(metaApiSettings.id, SETTINGS_ID)).limit(1);
  const stored = rows[0]?.encryptedAccessToken;
  if (!stored) return ENV.metaAccessToken;
  try { return decrypt(stored); } catch (error) { console.error("[Meta settings] Não foi possível descriptografar o token persistido:", error); return ""; }
}

export async function getMetaSettingsSummary() {
  const db = await getDb();
  const rows = db ? await db.select().from(metaApiSettings).where(eq(metaApiSettings.id, SETTINGS_ID)).limit(1) : [];
  const row = rows[0];
  return { configured: Boolean(row?.encryptedAccessToken || ENV.metaAccessToken), tokenLast4: row?.tokenLast4 ?? (ENV.metaAccessToken ? ENV.metaAccessToken.slice(-4) : null), source: row?.encryptedAccessToken ? "database" as const : ENV.metaAccessToken ? "environment" as const : "none" as const, updatedAt: row?.updatedAt?.toISOString() ?? null };
}

export async function saveMetaAccessToken(token: string, updatedByOpenId: string) {
  const normalized = token.trim();
  if (normalized.length < 20) throw new Error("O token Meta parece incompleto. Cole o token de acesso completo.");
  const version = ENV.metaGraphApiVersion || "v26.0";
  const validationUrl = new URL(`https://graph.facebook.com/${version}/me`);
  validationUrl.searchParams.set("fields", "id");
  validationUrl.searchParams.set("access_token", normalized);
  const validationResponse = await fetch(validationUrl);
  const validationBody = await validationResponse.json() as { id?: string; error?: { message?: string } };
  if (!validationResponse.ok || !validationBody.id) throw new Error(validationBody.error?.message ?? "A Meta não aceitou este token.");
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível para salvar o token.");
  const encryptedAccessToken = encrypt(normalized);
  await db.insert(metaApiSettings).values({ id: SETTINGS_ID, encryptedAccessToken, tokenLast4: normalized.slice(-4), updatedByOpenId }).onConflictDoUpdate({ target: metaApiSettings.id, set: { encryptedAccessToken, tokenLast4: normalized.slice(-4), updatedByOpenId, updatedAt: new Date() } });
  return getMetaSettingsSummary();
}
