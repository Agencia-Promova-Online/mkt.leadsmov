import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, count, desc, eq } from "drizzle-orm";
import type { Express, Request, Response } from "express";
import { metaApiSettings, metaLeadAccounts, metaLeadEvents, metaLeadFieldMappings, metaLeadForms, metaLeadPages, metaLeadSettings, metaLeadStates, metaLeads, metaLeadCustomFields } from "../drizzle/schema";
import { getDb } from "./db";
import { ENV } from "./_core/env";

type MetaField = { name: string; values?: unknown[] };
type MetaLeadPayload = { id: string; created_time?: string; form_id?: string; ad_id?: string; adgroup_id?: string; field_data?: MetaField[] };
type GraphPage<T> = { data?: T[]; paging?: { next?: string }; error?: { message?: string; code?: number } };
type MetaPage = { id: string; name: string; access_token: string; tasks?: string[] };
type MetaAdAccount = { id: string; name?: string; account_status?: number; currency?: string };
type MetaLeadForm = { id: string; name?: string; status?: string; questions?: Array<{ key?: string; label?: string; type?: string; options?: string[] }> };

const API_VERSION = ENV.metaGraphApiVersion || "v26.0";
const cipherAlgorithm = "aes-256-gcm";
const oauthScopes = ["leads_retrieval", "pages_show_list", "pages_read_engagement", "pages_manage_metadata", "pages_manage_ads", "ads_management"];

function encryptionKey() {
  if (!ENV.cookieSecret) throw new Error("A chave privada do servidor não está configurada; não é seguro persistir tokens Meta.");
  return createHash("sha256").update(ENV.cookieSecret).digest();
}
function encrypt(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(cipherAlgorithm, encryptionKey(), iv);
  const content = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${content.toString("base64url")}`;
}
function decrypt(value: string) {
  const [ivText, tagText, bodyText] = value.split(".");
  if (!ivText || !tagText || !bodyText) throw new Error("Registro protegido inválido.");
  const decipher = createDecipheriv(cipherAlgorithm, encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(bodyText, "base64url")), decipher.final()]).toString("utf8");
}

async function getAppCredentials() {
  const db = await getDb();
  const [stored] = db ? await db.select({ appId: metaApiSettings.appId, encryptedAppSecret: metaApiSettings.encryptedAppSecret }).from(metaApiSettings).where(eq(metaApiSettings.id, 1)).limit(1) : [];
  const appId = stored?.appId?.trim() || process.env.META_APP_ID?.trim() || "";
  const appSecret = stored?.encryptedAppSecret ? decrypt(stored.encryptedAppSecret) : process.env.META_APP_SECRET?.trim() || "";
  if (!appId || !appSecret) throw new Error("Configure META_APP_ID e META_APP_SECRET nas configurações protegidas antes de conectar a Meta.");
  return { appId, appSecret };
}

export async function getMetaAppCredentialStatus() {
  const db = await getDb();
  const [stored] = db ? await db.select({ appId: metaApiSettings.appId, encryptedAppSecret: metaApiSettings.encryptedAppSecret }).from(metaApiSettings).where(eq(metaApiSettings.id, 1)).limit(1) : [];
  const appId = stored?.appId?.trim() || process.env.META_APP_ID?.trim() || "";
  const appSecret = stored?.encryptedAppSecret || process.env.META_APP_SECRET?.trim() || "";
  return { appId, appIdConfigured: Boolean(appId), appSecretConfigured: Boolean(appSecret), source: stored?.appId ? "database" as const : "environment" as const };
}

export async function saveMetaAppCredentials(ownerOpenId: string, input: { appId: string; appSecret: string; editPassword: string }) {
  const expected = process.env.META_CREDENTIALS_EDIT_PASSWORD?.trim();
  const supplied = input.editPassword.trim();
  if (!expected) throw new Error("A senha de autorização ainda não foi configurada no servidor.");
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  if (expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes)) throw new Error("Senha de autorização incorreta.");
  const appId = input.appId.trim();
  const appSecret = input.appSecret.trim();
  if (!/^\d{5,64}$/.test(appId)) throw new Error("Informe um App ID Meta válido.");
  if (appSecret.length < 20 || appSecret.length > 4096) throw new Error("O App Secret informado parece inválido.");
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível para salvar as credenciais.");
  const encryptedAppSecret = encrypt(appSecret);
  await db.insert(metaApiSettings).values({ id: 1, appId, encryptedAppSecret, updatedByOpenId: ownerOpenId }).onDuplicateKeyUpdate({ set: { appId, encryptedAppSecret, updatedByOpenId: ownerOpenId, updatedAt: new Date() } });
  return getMetaAppCredentialStatus();
}

export function buildMetaLeadOAuthUrl(appId: string, redirectUri: string, state: string) {
  const url = new URL(`https://www.facebook.com/${API_VERSION}/dialog/oauth`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  url.searchParams.set("scope", oauthScopes.join(","));
  url.searchParams.set("auth_type", "rerequest");
  return url.toString();
}

function appSecretProof(accessToken: string, appSecret: string) {
  return createHmac("sha256", appSecret).update(accessToken).digest("hex");
}

export function verifyMetaWebhookSignature(rawBody: Buffer | undefined, signature: string | undefined, appSecret: string) {
  if (!rawBody || !signature?.startsWith("sha256=")) return false;
  const supplied = signature.slice("sha256=".length);
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const suppliedBytes = Buffer.from(supplied, "hex");
  const expectedBytes = Buffer.from(expected, "hex");
  return suppliedBytes.length === expectedBytes.length && timingSafeEqual(suppliedBytes, expectedBytes);
}

export function getLeadContact(fieldData: MetaField[] | Record<string, unknown>) {
  const entries = Array.isArray(fieldData)
    ? fieldData.map(field => [field.name, field.values?.map(String).join(", ") ?? ""] as const)
    : Object.entries(fieldData).map(([key, value]) => [key, Array.isArray(value) ? value.map(String).join(", ") : String(value ?? "")] as const);
  const fields = Object.fromEntries(entries);
  const get = (...names: string[]) => {
    for (const name of names) {
      const result = Object.entries(fields).find(([key]) => key.toLocaleLowerCase("pt-BR") === name);
      if (result?.[1]) return result[1];
    }
    return "";
  };
  return {
    fields,
    name: get("full_name", "nome_completo", "nome", "name") || [get("first_name", "primeiro_nome"), get("last_name", "sobrenome")].filter(Boolean).join(" ") || "Lead sem nome",
    email: get("email", "e-mail", "email_address"),
    phone: get("phone_number", "phone", "telefone", "mobile_phone"),
  };
}

function graphUrl(path: string) {
  return new URL(`https://graph.facebook.com/${API_VERSION}/${path.replace(/^\/+/, "")}`);
}

async function graphGet<T>(path: string, params: Record<string, string>, token: string): Promise<T> {
  const url = graphUrl(path);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("access_token", token);
  const response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  const payload = await response.json() as T & { error?: { message?: string; code?: number } };
  if (!response.ok || payload.error) throw new Error(payload.error?.message ?? `A Meta respondeu com HTTP ${response.status}.`);
  return payload;
}

async function graphWrite(path: string, params: Record<string, string>, token: string, method = "POST") {
  const url = graphUrl(path);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("access_token", token);
  const response = await fetch(url, { method, headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  const payload = await response.json() as { success?: boolean; error?: { message?: string } };
  if (!response.ok || payload.error) throw new Error(payload.error?.message ?? `A Meta respondeu com HTTP ${response.status}.`);
  return payload;
}

async function listGraphPages<T>(path: string, params: Record<string, string>, token: string) {
  const records: T[] = [];
  let next: string | undefined;
  let first = true;
  while (first || next) {
    first = false;
    const url = next ? new URL(next) : graphUrl(path);
    if (!next) for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    if (!next) url.searchParams.set("access_token", token);
    const response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
    const page = await response.json() as GraphPage<T>;
    if (!response.ok || page.error) throw new Error(page.error?.message ?? `A Meta respondeu com HTTP ${response.status}.`);
    records.push(...(page.data ?? []));
    next = page.paging?.next;
  }
  return records;
}

export function callbackUrl(req: Request) {
  const isLocalHost = (host: string) => /^(localhost|127(?:\.\d{1,3}){3}|\[?::1\]?)(:\d+)?$/i.test(host);
  const browserUrl = req.get("origin") || req.get("referer");
  if (browserUrl) {
    try {
      const origin = new URL(browserUrl);
      if (origin.protocol === "https:" && !isLocalHost(origin.host)) return `${origin.origin}/api/meta-leads/oauth/callback`;
    } catch { /* fall through to trusted reverse-proxy headers */ }
  }
  const forwardedHost = String(req.headers["x-forwarded-host"] ?? "").split(",")[0]?.trim();
  const host = forwardedHost || req.get("host") || "";
  const forwardedProto = String(req.headers["x-forwarded-proto"] ?? "").split(",")[0]?.trim();
  const isHttps = forwardedProto === "https" || req.secure;
  if (!host || /[\s/\\]/.test(host) || isLocalHost(host) || !isHttps) throw new Error("Não foi possível determinar uma origem HTTPS pública para o callback Meta. Acesse o dashboard pela URL pública e tente novamente.");
  return `https://${host}/api/meta-leads/oauth/callback`;
}

export async function createLeadOAuthUrl(ownerOpenId: string, req: Request) {
  const { appId } = await getAppCredentials();
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const state = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  const redirectUri = callbackUrl(req);
  await db.insert(metaLeadStates).values({ stateHash: createHash("sha256").update(state).digest("hex"), ownerOpenId, redirectUri, expiresAt });
  return { url: buildMetaLeadOAuthUrl(appId, redirectUri, state), redirectUri, scopes: oauthScopes };
}

async function exchangeCode(code: string, redirectUri: string) {
  const { appId, appSecret } = await getAppCredentials();
  const url = graphUrl("oauth/access_token");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("code", code);
  const response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  const shortToken = await response.json() as { access_token?: string; error?: { message?: string } };
  if (!response.ok || !shortToken.access_token) throw new Error(shortToken.error?.message ?? "Não foi possível trocar o código OAuth por um token.");
  const longUrl = graphUrl("oauth/access_token");
  longUrl.searchParams.set("grant_type", "fb_exchange_token");
  longUrl.searchParams.set("client_id", appId);
  longUrl.searchParams.set("client_secret", appSecret);
  longUrl.searchParams.set("fb_exchange_token", shortToken.access_token);
  const longResponse = await fetch(longUrl, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  const longToken = await longResponse.json() as { access_token?: string; error?: { message?: string } };
  if (!longResponse.ok || !longToken.access_token) throw new Error(longToken.error?.message ?? "Não foi possível obter um token Meta de longa duração.");
  return longToken.access_token;
}

async function persistConnections(ownerOpenId: string, userToken: string) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const { appSecret } = await getAppCredentials();
  const proof = appSecretProof(userToken, appSecret);
  const [accounts, pages] = await Promise.all([
    listGraphPages<MetaAdAccount>("me/adaccounts", { fields: "id,name,account_status,currency", limit: "100" }, userToken),
    listGraphPages<MetaPage>("me/accounts", { fields: "id,name,access_token,tasks", limit: "100" }, userToken),
  ]);
  for (const account of accounts) {
    await db.insert(metaLeadAccounts).values({ ownerOpenId, accountId: account.id, name: account.name ?? account.id, accountStatus: account.account_status ?? null, currency: account.currency ?? null }).onDuplicateKeyUpdate({ set: { name: account.name ?? account.id, accountStatus: account.account_status ?? null, currency: account.currency ?? null, updatedAt: new Date() } });
  }
  for (const page of pages) {
    const encryptedAccessToken = encrypt(page.access_token);
    await db.insert(metaLeadPages).values({ ownerOpenId, pageId: page.id, name: page.name ?? page.id, encryptedAccessToken, tokenLast4: page.access_token.slice(-4), tasks: JSON.stringify(page.tasks ?? []), webhookSubscribed: false }).onDuplicateKeyUpdate({ set: { name: page.name ?? page.id, encryptedAccessToken, tokenLast4: page.access_token.slice(-4), tasks: JSON.stringify(page.tasks ?? []), updatedAt: new Date() } });
    try {
      await graphWrite(`${encodeURIComponent(page.id)}/subscribed_apps`, { subscribed_fields: "leadgen", appsecret_proof: appSecretProof(page.access_token, appSecret) }, page.access_token);
      await db.update(metaLeadPages).set({ webhookSubscribed: true, lastError: null, updatedAt: new Date() }).where(and(eq(metaLeadPages.ownerOpenId, ownerOpenId), eq(metaLeadPages.pageId, page.id)));
    } catch (error) {
      await db.update(metaLeadPages).set({ webhookSubscribed: false, lastError: safeError(error), updatedAt: new Date() }).where(and(eq(metaLeadPages.ownerOpenId, ownerOpenId), eq(metaLeadPages.pageId, page.id)));
    }
    try { await syncPageForms(ownerOpenId, page.id, page.access_token); } catch (error) { console.warn("[Meta Leads] Formulários não sincronizados durante a conexão:", safeError(error)); }
  }
  return { accounts: accounts.length, pages: pages.length };
}

function safeError(error: unknown) { return error instanceof Error ? error.message.slice(0, 500) : "Falha inesperada na integração Meta."; }

async function syncPageForms(ownerOpenId: string, pageId: string, token: string) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const forms = await listGraphPages<MetaLeadForm>(`${encodeURIComponent(pageId)}/leadgen_forms`, { fields: "id,name,status,questions", limit: "100" }, token);
  for (const form of forms) {
    await db.insert(metaLeadForms).values({ ownerOpenId, pageId, formId: form.id, name: form.name ?? form.id, status: form.status ?? null, fields: JSON.stringify(form.questions ?? []), updatedAt: new Date() }).onDuplicateKeyUpdate({ set: { name: form.name ?? form.id, status: form.status ?? null, fields: JSON.stringify(form.questions ?? []), updatedAt: new Date() } });
  }
  return forms.length;
}

async function syncFormLeads(ownerOpenId: string, formId: string) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const [form] = await db.select().from(metaLeadForms).where(and(eq(metaLeadForms.ownerOpenId, ownerOpenId), eq(metaLeadForms.formId, formId))).limit(1);
  if (!form) throw new Error("Formulário não encontrado ou sem permissão.");
  const [page] = await db.select().from(metaLeadPages).where(and(eq(metaLeadPages.ownerOpenId, ownerOpenId), eq(metaLeadPages.pageId, form.pageId))).limit(1);
  if (!page) throw new Error("Página desconectada.");
  const token = decrypt(page.encryptedAccessToken);
  const leads = await listGraphPages<MetaLeadPayload>(`${encodeURIComponent(formId)}/leads`, { fields: "id,created_time,form_id,ad_id,adgroup_id,field_data", limit: "100" }, token);
  let inserted = 0;
  for (const lead of leads) inserted += Number(await saveLead(ownerOpenId, page.pageId, lead));
  await db.update(metaLeadForms).set({ lastSyncedAt: new Date(), updatedAt: new Date() }).where(and(eq(metaLeadForms.ownerOpenId, ownerOpenId), eq(metaLeadForms.formId, formId)));
  return { fetched: leads.length, inserted };
}

export async function syncLeadForm(ownerOpenId: string, formId: string) {
  return syncFormLeads(ownerOpenId, formId);
}

async function saveLead(ownerOpenId: string, pageId: string, lead: MetaLeadPayload) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const leadId = String(lead.id);
  const found = await db.select({ id: metaLeads.id }).from(metaLeads).where(and(eq(metaLeads.ownerOpenId, ownerOpenId), eq(metaLeads.metaLeadId, leadId))).limit(1);
  const createdAt = lead.created_time ? new Date(lead.created_time) : new Date();
  const validDate = Number.isNaN(createdAt.getTime()) ? new Date() : createdAt;
  const fields = JSON.stringify(lead.field_data ?? []);
  if (!found.length) {
    await db.insert(metaLeads).values({ ownerOpenId, metaLeadId: leadId, pageId, formId: String(lead.form_id ?? ""), adId: lead.ad_id ?? null, adgroupId: lead.adgroup_id ?? null, encryptedFieldData: encrypt(fields), metaCreatedAt: validDate, status: "new", receivedAt: new Date() }).onDuplicateKeyUpdate({ set: { encryptedFieldData: encrypt(fields), updatedAt: new Date() } });
    const [row] = await db.select({ id: metaLeads.id }).from(metaLeads).where(and(eq(metaLeads.ownerOpenId, ownerOpenId), eq(metaLeads.metaLeadId, leadId))).limit(1);
    if (row) await db.insert(metaLeadEvents).values({ ownerOpenId, leadId: row.id, eventType: "received", details: "Lead recebido da Meta" });
    return true;
  }
  await db.update(metaLeads).set({ encryptedFieldData: encrypt(fields), updatedAt: new Date() }).where(and(eq(metaLeads.ownerOpenId, ownerOpenId), eq(metaLeads.metaLeadId, leadId)));
  return false;
}

async function fetchAndStoreWebhookLead(pageId: string, leadId: string, details: { formId?: string; adId?: string; adgroupId?: string; createdTime?: number }) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const pages = await db.select().from(metaLeadPages).where(eq(metaLeadPages.pageId, pageId));
  if (!pages.length) return;
  const { appSecret } = await getAppCredentials();
  for (const page of pages) {
    const token = decrypt(page.encryptedAccessToken);
    const proof = appSecretProof(token, appSecret);
    const data = await graphGet<MetaLeadPayload>(encodeURIComponent(leadId), { fields: "id,created_time,form_id,ad_id,adgroup_id,field_data", appsecret_proof: proof }, token);
    await saveLead(page.ownerOpenId, page.pageId, { ...data, form_id: data.form_id ?? details.formId, ad_id: data.ad_id ?? details.adId, adgroup_id: data.adgroup_id ?? details.adgroupId, created_time: data.created_time ?? (details.createdTime ? new Date(details.createdTime * 1000).toISOString() : undefined) });
  }
}

export async function handleMetaLeadWebhook(payload: unknown) {
  const body = payload as { object?: string; entry?: Array<{ id?: string; changes?: Array<{ field?: string; value?: { leadgen_id?: string | number; page_id?: string | number; form_id?: string | number; ad_id?: string | number; adgroup_id?: string | number; created_time?: number } }> }> };
  if (body?.object !== "page") return { received: false };
  const tasks: Promise<void>[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (change.field !== "leadgen" || !value?.leadgen_id) continue;
      const pageId = String(value.page_id ?? entry.id ?? "");
      if (!pageId) continue;
      tasks.push(fetchAndStoreWebhookLead(pageId, String(value.leadgen_id), { formId: value.form_id ? String(value.form_id) : undefined, adId: value.ad_id ? String(value.ad_id) : undefined, adgroupId: value.adgroup_id ? String(value.adgroup_id) : undefined, createdTime: value.created_time }));
    }
  }
  await Promise.all(tasks);
  return { received: true, processed: tasks.length };
}

export async function getLeadWebhookVerificationToken() {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const [current] = await db.select().from(metaLeadSettings).where(eq(metaLeadSettings.id, 1)).limit(1);
  if (current?.encryptedVerifyToken) return decrypt(current.encryptedVerifyToken);
  const token = randomBytes(32).toString("base64url");
  await db.insert(metaLeadSettings).values({ id: 1, encryptedVerifyToken: encrypt(token), updatedAt: new Date() }).onDuplicateKeyUpdate({ set: { encryptedVerifyToken: encrypt(token), updatedAt: new Date() } });
  return token;
}

export async function getLeadIntegrationSummary(ownerOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const [accounts, pages, forms] = await Promise.all([
    db.select().from(metaLeadAccounts).where(eq(metaLeadAccounts.ownerOpenId, ownerOpenId)).orderBy(desc(metaLeadAccounts.updatedAt)),
    db.select().from(metaLeadPages).where(eq(metaLeadPages.ownerOpenId, ownerOpenId)).orderBy(desc(metaLeadPages.updatedAt)),
    db.select().from(metaLeadForms).where(eq(metaLeadForms.ownerOpenId, ownerOpenId)).orderBy(desc(metaLeadForms.updatedAt)),
  ]);
  return {
    accounts: accounts.map(account => ({ id: account.accountId, name: account.name, status: account.accountStatus, currency: account.currency, updatedAt: account.updatedAt.toISOString() })),
    pages: pages.map(page => ({ id: page.pageId, name: page.name, tokenLast4: page.tokenLast4, tasks: safeJson<string[]>(page.tasks, []), webhookSubscribed: page.webhookSubscribed, lastError: page.lastError, updatedAt: page.updatedAt.toISOString() })),
    forms: forms.map(form => ({ id: form.formId, pageId: form.pageId, name: form.name, status: form.status, fields: safeJson<MetaLeadForm["questions"]>(form.fields, []), lastSyncedAt: form.lastSyncedAt?.toISOString() ?? null })),
  };
}

function safeJson<T>(value: string | null, fallback: T): T { try { return value ? JSON.parse(value) as T : fallback; } catch { return fallback; } }

export async function refreshLeadConnections(ownerOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const pages = await db.select().from(metaLeadPages).where(eq(metaLeadPages.ownerOpenId, ownerOpenId));
  let forms = 0;
  for (const page of pages) forms += await syncPageForms(ownerOpenId, page.pageId, decrypt(page.encryptedAccessToken));
  return { pages: pages.length, forms };
}

export async function disconnectLeadPage(ownerOpenId: string, pageId: string) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const [page] = await db.select().from(metaLeadPages).where(and(eq(metaLeadPages.ownerOpenId, ownerOpenId), eq(metaLeadPages.pageId, pageId))).limit(1);
  if (!page) return { success: true };
  try { await graphWrite(`${encodeURIComponent(pageId)}/subscribed_apps`, {}, decrypt(page.encryptedAccessToken), "DELETE"); } catch (error) { console.warn("[Meta Leads] Desinscrição da página não confirmada:", safeError(error)); }
  const forms = await db.select({ formId: metaLeadForms.formId }).from(metaLeadForms).where(and(eq(metaLeadForms.ownerOpenId, ownerOpenId), eq(metaLeadForms.pageId, pageId)));
  await db.delete(metaLeadPages).where(and(eq(metaLeadPages.ownerOpenId, ownerOpenId), eq(metaLeadPages.pageId, pageId)));
  await db.delete(metaLeadForms).where(and(eq(metaLeadForms.ownerOpenId, ownerOpenId), eq(metaLeadForms.pageId, pageId)));
  for (const form of forms) await db.delete(metaLeadFieldMappings).where(and(eq(metaLeadFieldMappings.ownerOpenId, ownerOpenId), eq(metaLeadFieldMappings.formId, form.formId)));
  return { success: true };
}

export async function listLeadRecords(ownerOpenId: string, input: { pageId?: string; formId?: string; status?: string; page?: number; pageSize?: number }) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const conditions = [eq(metaLeads.ownerOpenId, ownerOpenId)];
  if (input.pageId) conditions.push(eq(metaLeads.pageId, input.pageId));
  if (input.formId) conditions.push(eq(metaLeads.formId, input.formId));
  if (input.status) conditions.push(eq(metaLeads.status, input.status as "new" | "contacted" | "qualified" | "converted" | "lost"));
  const condition = and(...conditions);
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, input.pageSize ?? 25));
  const [totalRow] = await db.select({ total: count() }).from(metaLeads).where(condition);
  const total = Number(totalRow?.total ?? 0);
  const rows = await db.select().from(metaLeads).where(condition).orderBy(desc(metaLeads.metaCreatedAt), desc(metaLeads.id)).limit(pageSize).offset((page - 1) * pageSize);
  const [forms, pages] = await Promise.all([
    db.select({ formId: metaLeadForms.formId, name: metaLeadForms.name }).from(metaLeadForms).where(eq(metaLeadForms.ownerOpenId, ownerOpenId)),
    db.select({ pageId: metaLeadPages.pageId, name: metaLeadPages.name }).from(metaLeadPages).where(eq(metaLeadPages.ownerOpenId, ownerOpenId)),
  ]);
  const formNames = new Map(forms.map(item => [item.formId, item.name]));
  const pageNames = new Map(pages.map(item => [item.pageId, item.name]));
  const items = rows.map(row => {
    const contact = getLeadContact(safeJson<MetaField[]>(decrypt(row.encryptedFieldData), []));
    return { id: row.id, metaLeadId: row.metaLeadId, pageId: row.pageId, pageName: pageNames.get(row.pageId) ?? row.pageId, formId: row.formId, formName: formNames.get(row.formId) ?? row.formId, name: contact.name, email: contact.email, phone: contact.phone, fields: contact.fields, adId: row.adId, adgroupId: row.adgroupId, status: row.status, createdAt: row.metaCreatedAt.toISOString(), receivedAt: row.receivedAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
  });
  return { items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

export async function openLeadRecord(ownerOpenId: string, id: number) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const [row] = await db.select().from(metaLeads).where(and(eq(metaLeads.ownerOpenId, ownerOpenId), eq(metaLeads.id, id))).limit(1);
  if (!row) throw new Error("Lead não encontrado.");
  await db.insert(metaLeadEvents).values({ ownerOpenId, leadId: id, eventType: "opened", details: "Lead aberto pelo operador" });
  return getLeadRecordDetails(ownerOpenId, row);
}

async function getLeadRecordDetails(ownerOpenId: string, row: typeof metaLeads.$inferSelect) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const [events, mappings, customFields] = await Promise.all([
    db.select().from(metaLeadEvents).where(and(eq(metaLeadEvents.ownerOpenId, ownerOpenId), eq(metaLeadEvents.leadId, row.id))).orderBy(desc(metaLeadEvents.createdAt)),
    db.select().from(metaLeadFieldMappings).where(and(eq(metaLeadFieldMappings.ownerOpenId, ownerOpenId), eq(metaLeadFieldMappings.formId, row.formId))),
    db.select().from(metaLeadCustomFields).where(eq(metaLeadCustomFields.ownerOpenId, ownerOpenId)),
  ]);
  const contact = getLeadContact(safeJson<MetaField[]>(decrypt(row.encryptedFieldData), []));
  const labels = new Map(customFields.map(field => [field.id, field.label]));
  const mappedFields = mappings.filter(mapping => mapping.customFieldId && labels.has(mapping.customFieldId)).map(mapping => ({ key: mapping.metaFieldKey, label: labels.get(mapping.customFieldId!)!, value: contact.fields[mapping.metaFieldKey] ?? "" }));
  return { id: row.id, metaLeadId: row.metaLeadId, pageId: row.pageId, formId: row.formId, adId: row.adId, adgroupId: row.adgroupId, status: row.status, createdAt: row.metaCreatedAt.toISOString(), fields: contact.fields, mappedFields, events: events.map(event => ({ id: event.id, type: event.eventType, details: event.details, createdAt: event.createdAt.toISOString() })) };
}

export async function updateLeadStatus(ownerOpenId: string, id: number, status: "new" | "contacted" | "qualified" | "converted" | "lost") {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const [row] = await db.select({ id: metaLeads.id, status: metaLeads.status }).from(metaLeads).where(and(eq(metaLeads.ownerOpenId, ownerOpenId), eq(metaLeads.id, id))).limit(1);
  if (!row) throw new Error("Lead não encontrado.");
  if (row.status !== status) {
    await db.update(metaLeads).set({ status, updatedAt: new Date() }).where(and(eq(metaLeads.ownerOpenId, ownerOpenId), eq(metaLeads.id, id)));
    await db.insert(metaLeadEvents).values({ ownerOpenId, leadId: id, eventType: status === "converted" ? "conversion" : "status_changed", details: `Status alterado para ${status}` });
  }
  return { success: true };
}

export async function listLeadCustomFields(ownerOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  return db.select().from(metaLeadCustomFields).where(eq(metaLeadCustomFields.ownerOpenId, ownerOpenId)).orderBy(desc(metaLeadCustomFields.createdAt));
}

export async function createLeadCustomField(ownerOpenId: string, input: { label: string; key: string; type: "text" | "email" | "phone" | "date" | "number" }) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  await db.insert(metaLeadCustomFields).values({ ownerOpenId, label: input.label.trim(), fieldKey: input.key.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_"), fieldType: input.type });
  return { success: true };
}

export async function deleteLeadCustomField(ownerOpenId: string, id: number) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  await db.delete(metaLeadFieldMappings).where(and(eq(metaLeadFieldMappings.ownerOpenId, ownerOpenId), eq(metaLeadFieldMappings.customFieldId, id)));
  await db.delete(metaLeadCustomFields).where(and(eq(metaLeadCustomFields.ownerOpenId, ownerOpenId), eq(metaLeadCustomFields.id, id)));
  return { success: true };
}

export async function saveLeadFieldMapping(ownerOpenId: string, input: { formId: string; metaFieldKey: string; customFieldId: number | null }) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const [form] = await db.select({ formId: metaLeadForms.formId }).from(metaLeadForms).where(and(eq(metaLeadForms.ownerOpenId, ownerOpenId), eq(metaLeadForms.formId, input.formId))).limit(1);
  if (!form) throw new Error("Formulário não autorizado.");
  if (input.customFieldId !== null) {
    const [field] = await db.select({ id: metaLeadCustomFields.id }).from(metaLeadCustomFields).where(and(eq(metaLeadCustomFields.ownerOpenId, ownerOpenId), eq(metaLeadCustomFields.id, input.customFieldId))).limit(1);
    if (!field) throw new Error("Campo personalizado não encontrado.");
  }
  await db.insert(metaLeadFieldMappings).values({ ownerOpenId, formId: input.formId, metaFieldKey: input.metaFieldKey, customFieldId: input.customFieldId }).onDuplicateKeyUpdate({ set: { customFieldId: input.customFieldId, updatedAt: new Date() } });
  return { success: true };
}

export async function listLeadFieldMappings(ownerOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  return db.select({ formId: metaLeadFieldMappings.formId, metaFieldKey: metaLeadFieldMappings.metaFieldKey, customFieldId: metaLeadFieldMappings.customFieldId }).from(metaLeadFieldMappings).where(eq(metaLeadFieldMappings.ownerOpenId, ownerOpenId));
}

export async function getWebhookEndpointInfo(req: Request) {
  return { endpoint: `${callbackUrl(req).replace("/api/meta-leads/oauth/callback", "/api/webhooks/meta-leads")}`, oauthRedirectUri: callbackUrl(req), verifyToken: await getLeadWebhookVerificationToken(), fields: ["leadgen"], object: "page" };
}

export function registerMetaLeadsRoutes(app: Express) {
  app.get("/api/meta-leads/oauth/callback", async (req: Request, res: Response) => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    if (!code || !state) { res.redirect(302, "/?meta_leads=cancelled#meta-leads"); return; }
    try {
      const db = await getDb();
      if (!db) throw new Error("Banco de dados indisponível.");
      const stateHash = createHash("sha256").update(state).digest("hex");
      const [stored] = await db.select().from(metaLeadStates).where(eq(metaLeadStates.stateHash, stateHash)).limit(1);
      if (!stored || stored.expiresAt.getTime() < Date.now()) { res.status(403).send("OAuth expirado ou inválido. Volte ao painel e conecte a Página novamente."); return; }
      await db.delete(metaLeadStates).where(eq(metaLeadStates.stateHash, stateHash));
      const userToken = await exchangeCode(code, stored.redirectUri);
      const result = await persistConnections(stored.ownerOpenId, userToken);
      res.redirect(302, `/?meta_leads=connected&pages=${result.pages}#meta-leads`);
    } catch (error) {
      console.error("[Meta Leads] OAuth callback failed:", safeError(error));
      res.redirect(302, "/?meta_leads=error#meta-leads");
    }
  });

  app.get("/api/webhooks/meta-leads", async (req: Request, res: Response) => {
    const mode = typeof req.query["hub.mode"] === "string" ? req.query["hub.mode"] : "";
    const token = typeof req.query["hub.verify_token"] === "string" ? req.query["hub.verify_token"] : "";
    const challenge = typeof req.query["hub.challenge"] === "string" ? req.query["hub.challenge"] : "";
    try {
      const expected = await getLeadWebhookVerificationToken();
      if (mode === "subscribe" && token && timingSafeEqual(Buffer.from(token), Buffer.from(expected))) { res.status(200).send(challenge); return; }
    } catch (error) { console.error("[Meta Leads] Webhook verification unavailable:", safeError(error)); }
    res.sendStatus(403);
  });

  app.post("/api/webhooks/meta-leads", async (req: Request, res: Response) => {
    let secret: string;
    try { secret = (await getAppCredentials()).appSecret; } catch { res.sendStatus(503); return; }
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const signature = req.header("x-hub-signature-256");
    if (!verifyMetaWebhookSignature(rawBody, signature, secret)) { res.sendStatus(401); return; }
    try {
      await handleMetaLeadWebhook(req.body);
      res.status(200).json({ received: true });
    } catch (error) {
      console.error("[Meta Leads] Webhook delivery failed:", safeError(error));
      res.sendStatus(500);
    }
  });
}
