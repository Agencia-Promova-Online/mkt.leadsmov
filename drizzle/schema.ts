import { int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const metaApiSettings = mysqlTable("meta_api_settings", {
  id: int("id").primaryKey(),
  encryptedAccessToken: text("encryptedAccessToken"),
  tokenLast4: varchar("tokenLast4", { length: 8 }),
  updatedByOpenId: varchar("updatedByOpenId", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const shareLinks = mysqlTable("share_links", {
  id: int("id").autoincrement().primaryKey(),
  token: varchar("token", { length: 96 }).notNull().unique(),
  name: varchar("name", { length: 160 }).notNull(),
  accountIds: text("accountIds").notNull(),
  period: mysqlEnum("period", ["last_7d", "last_30d", "last_90d", "this_month", "custom"]).default("last_30d").notNull(),
  customSince: varchar("customSince", { length: 10 }),
  customUntil: varchar("customUntil", { length: 10 }),
  settings: text("settings").notNull(),
  createdByOpenId: varchar("createdByOpenId", { length: 64 }).notNull(),
  expiresAt: timestamp("expiresAt"),
  revokedAt: timestamp("revokedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  lastViewedAt: timestamp("lastViewedAt"),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type ShareLink = typeof shareLinks.$inferSelect;
export type InsertShareLink = typeof shareLinks.$inferInsert;
export type MetaApiSettings = typeof metaApiSettings.$inferSelect;
export type InsertMetaApiSettings = typeof metaApiSettings.$inferInsert;
