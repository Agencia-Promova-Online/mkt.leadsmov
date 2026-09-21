import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { generateAiSummary, getConnectionStatus, getDashboard, listAccounts, syncAccount } from "./metaAds";

const periodSchema = z.enum(["last_7d", "last_30d", "last_90d", "this_month"]);
const dashboardInput = z.object({ accountId: z.string().min(1), period: periodSchema });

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
    dashboard: publicProcedure.input(dashboardInput).query(({ input }) => getDashboard(input.accountId, input.period)),
    sync: publicProcedure.input(dashboardInput).mutation(({ input }) => syncAccount(input.accountId, input.period)),
    aiSummary: publicProcedure.input(dashboardInput).query(async ({ input }) => {
      const snapshot = await getDashboard(input.accountId, input.period);
      return { text: await generateAiSummary(snapshot), generatedAt: new Date().toISOString(), source: "built-in-llm" as const };
    }),
  }),
});

export type AppRouter = typeof appRouter;
