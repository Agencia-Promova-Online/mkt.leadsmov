import { and, desc, eq, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "./db";
import { shareLinks, type InsertShareLink } from "../drizzle/schema";

export type ShareSettings = { showAds: boolean; showRecommendations: boolean; allowAccountSwitch: boolean };
export type ShareLinkView = { token: string; name: string; accountIds: string[]; period: "last_7d" | "last_30d" | "last_90d" | "this_month" | "custom"; customSince: string | null; customUntil: string | null; settings: ShareSettings; expiresAt: Date | null; revokedAt: Date | null; createdAt: Date; lastViewedAt: Date | null };

function parseRow(row: typeof shareLinks.$inferSelect): ShareLinkView {
  let accountIds: string[] = []; let settings: ShareSettings = { showAds: true, showRecommendations: false, allowAccountSwitch: true };
  try { accountIds = JSON.parse(row.accountIds) as string[]; } catch { accountIds = []; }
  try { settings = { ...settings, ...(JSON.parse(row.settings) as Partial<ShareSettings>) }; } catch { /* keep defaults */ }
  return { token: row.token, name: row.name, accountIds, period: row.period, customSince: row.customSince, customUntil: row.customUntil, settings, expiresAt: row.expiresAt, revokedAt: row.revokedAt, createdAt: row.createdAt, lastViewedAt: row.lastViewedAt };
}

export async function createShareLink(input: { name: string; accountIds: string[]; period: ShareLinkView["period"]; customSince: string | null; customUntil: string | null; settings: ShareSettings; expiresAt: Date | null; createdByOpenId: string }) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível para criar o link.");
  const values: InsertShareLink = { token: nanoid(32), name: input.name, accountIds: JSON.stringify(input.accountIds), period: input.period, customSince: input.customSince, customUntil: input.customUntil, settings: JSON.stringify(input.settings), expiresAt: input.expiresAt, createdByOpenId: input.createdByOpenId };
  await db.insert(shareLinks).values(values);
  const rows = await db.select().from(shareLinks).where(eq(shareLinks.token, values.token)).limit(1);
  return rows[0] ? parseRow(rows[0]) : null;
}

export async function listShareLinks(createdByOpenId: string) {
  const db = await getDb();
  if (!db) return [];
  const rows = await db.select().from(shareLinks).where(eq(shareLinks.createdByOpenId, createdByOpenId)).orderBy(desc(shareLinks.createdAt));
  return rows.map(parseRow);
}

export async function revokeShareLink(token: string, createdByOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível para revogar o link.");
  await db.update(shareLinks).set({ revokedAt: new Date() }).where(and(eq(shareLinks.token, token), eq(shareLinks.createdByOpenId, createdByOpenId), isNull(shareLinks.revokedAt)));
  return { success: true } as const;
}

export async function resolveShareLink(token: string) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(shareLinks).where(and(eq(shareLinks.token, token), isNull(shareLinks.revokedAt))).limit(1);
  const row = rows[0];
  if (!row || (row.expiresAt && row.expiresAt.getTime() <= Date.now())) return null;
  await db.update(shareLinks).set({ lastViewedAt: new Date() }).where(eq(shareLinks.token, token));
  return parseRow(row);
}
