import { invokeFunction } from "@/lib/invokeFunction";
import type { CreativePreview, DashboardSnapshot, DateRange, Period } from "@/lib/metaApi";

export type ShareSettings = { showAds: boolean; showRecommendations: boolean; allowAccountSwitch: boolean };

export type ShareLink = {
  token: string;
  name: string;
  accountIds: string[];
  period: Period;
  customSince: string | null;
  customUntil: string | null;
  settings: ShareSettings;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  lastViewedAt: string | null;
};

export type ShareLinkPublicView = {
  link: ShareLink;
  snapshots: DashboardSnapshot[];
  allSnapshot: DashboardSnapshot;
};

export type CreateShareLinkInput = {
  name: string;
  accountIds: string[];
  period: Period;
  dateRange: DateRange | null;
  expiresAt: string | null;
  settings: ShareSettings;
};

export const shareApi = {
  list: () => invokeFunction<{ links: ShareLink[] }>("share-links", { action: "list" }).then(result => result.links),
  create: (input: CreateShareLinkInput) =>
    invokeFunction<{ link: ShareLink }>("share-links", { action: "create", ...input }).then(result => result.link),
  revoke: (token: string) => invokeFunction<{ success: boolean }>("share-links", { action: "revoke", token }),
  publicView: (input: { token: string; period?: Period; dateRange?: DateRange | null }) =>
    invokeFunction<ShareLinkPublicView>("share-links", { action: "publicView", ...input }),
  publicCreativePreview: (input: { token: string; accountId: string; adId: string; adFormat?: string }) =>
    invokeFunction<CreativePreview>("share-links", { action: "publicCreativePreview", ...input }),
};
