import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Logo oficial do sistema, servida pelo bucket público `assets` do Supabase. */
export const BRAND_LOGO_URL =
  "https://shadobwgwflrhxvyialx.supabase.co/storage/v1/object/public/assets/favicon-leadsmov-maketing.png";
