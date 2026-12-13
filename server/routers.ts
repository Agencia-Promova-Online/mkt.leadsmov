import { COOKIE_NAME } from "@shared/const";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { aggregateSnapshots, generateAiSummary, getAllDashboards, getConnectionStatus, getDashboard, getCreativePreview, listAccounts, syncAccount } from "./metaAds";
import { createShareLink, listShareLinks, resolveShareLink, revokeShareLink } from "./shareLinksDb";
import { getMetaSettingsSummary, saveMetaAccessToken } from "./metaSettings";

const periodSchema = z.enum(["last_7d", "last_30d", "last_90d", "this_month", "custom"]);
const dateRangeSchema = z.object({ since: z.string().date(), until: z.string().date() });
const dashboardInput = z.object({ accountId: z.string().min(1), period: periodSchema, dateRange: dateRangeSchema.nullable().optional() }).superRefine((value, ctx) => { if (value.period === "custom" && !value.dateRange) ctx.addIssue({ code: "custom", path: ["dateRange"], message: "Informe a data inicial e final." }); if (value.dateRange && value.dateRange.since > value.dateRange.until) ctx.addIssue({ code: "custom", path: ["dateRange"], message: "A data inicial deve ser anterior à final." }); });
const shareSettingsSchema = z.object({ showAds: z.boolean(), showRecommendations: z.boolean(), allowAccountSwitch: z.boolean() });

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  meta: router({
    accounts: publicProcedure.query(() => listAccounts()),
    status: publicProcedure.query(() => getConnectionStatus()),
    dashboard: publicProcedure.input(dashboardInput).query(({ input }) => input.accountId === "__all__" ? getAllDashboards(input.period, input.dateRange ?? undefined) : getDashboard(input.accountId, input.period, false, input.dateRange ?? undefined)),
    sync: publicProcedure.input(dashboardInput).mutation(({ input }) => input.accountId === "__all__" ? getAllDashboards(input.period, input.dateRange ?? undefined, true) : syncAccount(input.accountId, input.period, input.dateRange ?? undefined)),
    creativePreview: publicProcedure.input(z.object({ accountId: z.string().min(1), adId: z.string().min(1), adFormat: z.string().default("MOBILE_FEED_STANDARD") })).query(({ input }) => getCreativePreview(input.accountId, input.adId, input.adFormat)),
    aiSummary: publicProcedure.input(dashboardInput).query(async ({ input }) => {
      const snapshot = await getDashboard(input.accountId, input.period, false, input.dateRange ?? undefined);
      return { text: await generateAiSummary(snapshot), generatedAt: new Date().toISOString(), source: "built-in-llm" as const };
    }),
    settings: router({
      get: protectedProcedure.query(() => getMetaSettingsSummary()),
      saveToken: protectedProcedure.input(z.object({ token: z.string().min(20).max(4096) })).mutation(({ ctx, input }) => saveMetaAccessToken(input.token, ctx.user.openId)),
    }),
  }),
  shareLinks: router({
    list: protectedProcedure.query(({ ctx }) => listShareLinks(ctx.user.openId)),
    create: protectedProcedure.input(z.object({ name: z.string().min(2).max(160), accountIds: z.array(z.string().min(1)).min(1), period: periodSchema, dateRange: dateRangeSchema.nullable().optional(), settings: shareSettingsSchema, expiresAt: z.string().datetime().nullable() })).mutation(async ({ ctx, input }) => { const accounts = await listAccounts(); const allowed = new Set(accounts.map(account => account.id)); if (input.accountIds.some(accountId => !allowed.has(accountId))) throw new TRPCError({ code: "BAD_REQUEST", message: "Uma ou mais contas selecionadas não estão disponíveis para este gestor." }); return createShareLink({ ...input, customSince: input.dateRange?.since ?? null, customUntil: input.dateRange?.until ?? null, expiresAt: input.expiresAt ? new Date(input.expiresAt) : null, createdByOpenId: ctx.user.openId }); }),
    revoke: protectedProcedure.input(z.object({ token: z.string().min(20) })).mutation(({ ctx, input }) => revokeShareLink(input.token, ctx.user.openId)),
    publicView: publicProcedure.input(z.object({ token: z.string().min(20), period: periodSchema.optional(), dateRange: dateRangeSchema.nullable().optional() }).superRefine((value, ctx) => { if (value.period === "custom" && !value.dateRange) ctx.addIssue({ code: "custom", path: ["dateRange"], message: "Informe a data inicial e final." }); if (value.dateRange && value.dateRange.since > value.dateRange.until) ctx.addIssue({ code: "custom", path: ["dateRange"], message: "A data inicial deve ser anterior à final." }); })).query(async ({ input }) => {
      const link = await resolveShareLink(input.token);
      if (!link) throw new TRPCError({ code: "NOT_FOUND", message: "Este link não existe, expirou ou foi revogado." });
      const effectivePeriod = input.period ?? link.period;
      const effectiveRange = input.period ? (input.dateRange ?? undefined) : (link.customSince && link.customUntil ? { since: link.customSince, until: link.customUntil } : undefined);
      const available = new Set((await listAccounts()).map(account => account.id));
      const scopedAccountIds = link.accountIds.filter(accountId => available.has(accountId));
      if (!scopedAccountIds.length) throw new TRPCError({ code: "NOT_FOUND", message: "Nenhuma das contas autorizadas está disponível no momento." });
      const snapshots = await Promise.all(scopedAccountIds.map(accountId => getDashboard(accountId, effectivePeriod, false, effectiveRange)));
      const allSnapshot = aggregateSnapshots(snapshots, effectivePeriod, effectiveRange);
      return { link: { ...link, accountIds: scopedAccountIds, period: effectivePeriod, customSince: effectiveRange?.since ?? null, customUntil: effectiveRange?.until ?? null }, snapshots, allSnapshot };
    }),
    publicCreativePreview: publicProcedure.input(z.object({ token: z.string().min(20), accountId: z.string().min(1), adId: z.string().min(1), adFormat: z.string().default("MOBILE_FEED_STANDARD") })).query(async ({ input }) => {
      const link = await resolveShareLink(input.token);
      if (!link || !link.settings.showAds || !link.accountIds.includes(input.accountId)) throw new TRPCError({ code: "NOT_FOUND", message: "Este anúncio não está autorizado neste link." });
      const available = new Set((await listAccounts()).map(account => account.id));
      if (!available.has(input.accountId)) throw new TRPCError({ code: "NOT_FOUND", message: "A conta deste anúncio não está disponível no momento." });
      return getCreativePreview(input.accountId, input.adId, input.adFormat);
    }),
  }),
});

export type AppRouter = typeof appRouter;
