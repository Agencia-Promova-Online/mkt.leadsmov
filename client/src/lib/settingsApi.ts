import { invokeFunction } from "@/lib/invokeFunction";

export type MetaSettingsSummary = {
  configured: boolean;
  tokenLast4: string | null;
  source: "database" | "environment" | "none";
  updatedAt: string | null;
};

export const settingsApi = {
  get: () => invokeFunction<MetaSettingsSummary>("meta-settings", { action: "get" }),
  saveToken: (token: string) => invokeFunction<MetaSettingsSummary>("meta-settings", { action: "saveToken", token }),
};
