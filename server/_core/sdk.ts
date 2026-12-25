import { COOKIE_NAME } from "@shared/const";
import { ForbiddenError } from "@shared/_core/errors";
import { parse as parseCookieHeader } from "cookie";
import type { Request } from "express";
import type { User } from "../../drizzle/schema";
import * as db from "../db";
import { getSupabaseUser } from "./supabase";

/** Usuário autenticado resolvido a partir de uma sessão do Supabase Auth. */
export type AuthenticatedUser = User;

class SDKServer {
  /**
   * Extrai o access token do Supabase enviado pelo cliente.
   * Prioriza o header `Authorization: Bearer <token>` e aceita o cookie de
   * sessão legado como fallback.
   */
  private extractAccessToken(req: Request): string | null {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
      return authHeader.slice(7).trim() || null;
    }

    const cookies = parseCookieHeader(req.headers.cookie ?? "");
    return cookies[COOKIE_NAME] ?? null;
  }

  /**
   * Valida a sessão do Supabase Auth e garante que exista um registro
   * correspondente na tabela `users` do projeto.
   */
  async authenticateRequest(req: Request): Promise<AuthenticatedUser> {
    const accessToken = this.extractAccessToken(req);
    if (!accessToken) {
      throw ForbiddenError("Sessão ausente");
    }

    const supabaseUser = await getSupabaseUser(accessToken);
    if (!supabaseUser) {
      throw ForbiddenError("Sessão inválida ou expirada");
    }

    const user = await db.syncSupabaseUser({
      authUserId: supabaseUser.authUserId,
      email: supabaseUser.email,
      name: supabaseUser.name,
    });

    if (!user) {
      throw ForbiddenError("Não foi possível sincronizar o usuário");
    }

    return user;
  }
}

export const sdk = new SDKServer();
