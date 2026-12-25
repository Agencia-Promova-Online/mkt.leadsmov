import { boolean, integer, pgEnum, pgTable, serial, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["user", "admin"]);
export const shareLinkPeriod = pgEnum("share_link_period", ["last_7d", "last_30d", "last_90d", "this_month", "custom"]);
export const leadStatus = pgEnum("lead_status", ["new", "contacted", "qualified", "converted", "lost"]);
export const leadEventType = pgEnum("lead_event_type", ["received", "opened", "status_changed", "conversion"]);
export const leadFieldType = pgEnum("lead_field_type", ["text", "email", "phone", "date", "number"]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  // Vínculo com o Supabase Auth (auth.users.id). Preenchido para logins via Supabase.
  authUserId: uuid("authUserId").unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: userRole("role").default("user").notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn", { withTimezone: true }).defaultNow().notNull(),
});

export const metaApiSettings = pgTable("meta_api_settings", {
  id: integer("id").primaryKey(),
  encryptedAccessToken: text("encryptedAccessToken"),
  appId: varchar("appId", { length: 64 }),
  encryptedAppSecret: text("encryptedAppSecret"),
  tokenLast4: varchar("tokenLast4", { length: 8 }),
  updatedByOpenId: varchar("updatedByOpenId", { length: 64 }),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
});

export const shareLinks = pgTable("share_links", {
  id: serial("id").primaryKey(),
  token: varchar("token", { length: 96 }).notNull().unique(),
  name: varchar("name", { length: 160 }).notNull(),
  accountIds: text("accountIds").notNull(),
  period: shareLinkPeriod("period").default("last_30d").notNull(),
  customSince: varchar("customSince", { length: 10 }),
  customUntil: varchar("customUntil", { length: 10 }),
  settings: text("settings").notNull(),
  createdByOpenId: varchar("createdByOpenId", { length: 64 }).notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }),
  revokedAt: timestamp("revokedAt", { withTimezone: true }),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  lastViewedAt: timestamp("lastViewedAt", { withTimezone: true }),
});

export const metaLeadStates = pgTable("meta_lead_oauth_states", {
  id: serial("id").primaryKey(),
  stateHash: varchar("stateHash", { length: 64 }).notNull().unique(),
  ownerOpenId: varchar("ownerOpenId", { length: 64 }).notNull(),
  redirectUri: varchar("redirectUri", { length: 512 }).notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
});

export const metaLeadAccounts = pgTable("meta_lead_accounts", {
  id: serial("id").primaryKey(),
  ownerOpenId: varchar("ownerOpenId", { length: 64 }).notNull(),
  accountId: varchar("accountId", { length: 64 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  accountStatus: integer("accountStatus"),
  currency: varchar("currency", { length: 8 }),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
}, table => [uniqueIndex("meta_lead_accounts_owner_account_unique").on(table.ownerOpenId, table.accountId)]);

export const metaLeadPages = pgTable("meta_lead_pages", {
  id: serial("id").primaryKey(),
  ownerOpenId: varchar("ownerOpenId", { length: 64 }).notNull(),
  pageId: varchar("pageId", { length: 64 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  encryptedAccessToken: text("encryptedAccessToken").notNull(),
  tokenLast4: varchar("tokenLast4", { length: 8 }).notNull(),
  tasks: text("tasks"),
  webhookSubscribed: boolean("webhookSubscribed").default(false).notNull(),
  lastError: text("lastError"),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
}, table => [uniqueIndex("meta_lead_pages_owner_page_unique").on(table.ownerOpenId, table.pageId)]);

export const metaLeadForms = pgTable("meta_lead_forms", {
  id: serial("id").primaryKey(),
  ownerOpenId: varchar("ownerOpenId", { length: 64 }).notNull(),
  pageId: varchar("pageId", { length: 64 }).notNull(),
  formId: varchar("formId", { length: 64 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  status: varchar("status", { length: 32 }),
  fields: text("fields"),
  lastSyncedAt: timestamp("lastSyncedAt", { withTimezone: true }),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
}, table => [uniqueIndex("meta_lead_forms_owner_form_unique").on(table.ownerOpenId, table.formId)]);

export const metaLeads = pgTable("meta_leads", {
  id: serial("id").primaryKey(),
  ownerOpenId: varchar("ownerOpenId", { length: 64 }).notNull(),
  metaLeadId: varchar("metaLeadId", { length: 128 }).notNull(),
  pageId: varchar("pageId", { length: 64 }).notNull(),
  formId: varchar("formId", { length: 64 }).notNull(),
  adId: varchar("adId", { length: 64 }),
  adgroupId: varchar("adgroupId", { length: 64 }),
  encryptedFieldData: text("encryptedFieldData").notNull(),
  metaCreatedAt: timestamp("metaCreatedAt", { withTimezone: true }).notNull(),
  receivedAt: timestamp("receivedAt", { withTimezone: true }).defaultNow().notNull(),
  status: leadStatus("status").default("new").notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
}, table => [uniqueIndex("meta_leads_owner_meta_lead_unique").on(table.ownerOpenId, table.metaLeadId)]);

export const metaLeadEvents = pgTable("meta_lead_events", {
  id: serial("id").primaryKey(),
  ownerOpenId: varchar("ownerOpenId", { length: 64 }).notNull(),
  leadId: integer("leadId").notNull(),
  eventType: leadEventType("eventType").notNull(),
  details: text("details"),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
});

export const metaLeadCustomFields = pgTable("meta_lead_custom_fields", {
  id: serial("id").primaryKey(),
  ownerOpenId: varchar("ownerOpenId", { length: 64 }).notNull(),
  label: varchar("label", { length: 120 }).notNull(),
  fieldKey: varchar("fieldKey", { length: 120 }).notNull(),
  fieldType: leadFieldType("fieldType").default("text").notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
}, table => [uniqueIndex("meta_lead_custom_fields_owner_key_unique").on(table.ownerOpenId, table.fieldKey)]);

export const metaLeadFieldMappings = pgTable("meta_lead_field_mappings", {
  id: serial("id").primaryKey(),
  ownerOpenId: varchar("ownerOpenId", { length: 64 }).notNull(),
  formId: varchar("formId", { length: 64 }).notNull(),
  metaFieldKey: varchar("metaFieldKey", { length: 120 }).notNull(),
  customFieldId: integer("customFieldId"),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
}, table => [uniqueIndex("meta_lead_field_mapping_unique").on(table.ownerOpenId, table.formId, table.metaFieldKey)]);

export const metaLeadSettings = pgTable("meta_lead_settings", {
  id: integer("id").primaryKey(),
  encryptedVerifyToken: text("encryptedVerifyToken"),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type ShareLink = typeof shareLinks.$inferSelect;
export type InsertShareLink = typeof shareLinks.$inferInsert;
export type MetaApiSettings = typeof metaApiSettings.$inferSelect;
export type InsertMetaApiSettings = typeof metaApiSettings.$inferInsert;
