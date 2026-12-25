import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { InsertUser, User, users } from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;
let _client: ReturnType<typeof postgres> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      // `prepare: false` keeps compatibility with the Supabase connection pooler.
      _client = postgres(process.env.DATABASE_URL, { prepare: false, max: 5 });
      _db = drizzle(_client);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }
    updateSet.updatedAt = new Date();

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onConflictDoUpdate({
      target: users.openId,
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function getUserByAuthUserId(authUserId: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(users).where(eq(users.authUserId, authUserId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;

  const result = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

/**
 * Sincroniza um usuário autenticado pelo Supabase Auth com a tabela `users`.
 * - Primeiro tenta pelo vínculo `authUserId`.
 * - Depois por e-mail (preserva dados legados chaveados por `openId`).
 * - Caso não exista, cria um novo registro usando o id do Supabase como `openId`.
 */
export async function syncSupabaseUser(params: {
  authUserId: string;
  email?: string | null;
  name?: string | null;
}): Promise<User | undefined> {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot sync user: database not available");
    return undefined;
  }

  const now = new Date();
  const email = params.email ?? null;

  const linked = await getUserByAuthUserId(params.authUserId);
  if (linked) {
    const name = params.name ?? linked.name;
    const resolvedEmail = email ?? linked.email;
    await db
      .update(users)
      .set({ name, email: resolvedEmail, lastSignedIn: now, updatedAt: now })
      .where(eq(users.id, linked.id));
    return { ...linked, name, email: resolvedEmail, lastSignedIn: now, updatedAt: now };
  }

  if (email) {
    const existing = await getUserByEmail(email);
    if (existing) {
      await db
        .update(users)
        .set({
          authUserId: params.authUserId,
          name: params.name ?? existing.name,
          lastSignedIn: now,
          updatedAt: now,
        })
        .where(eq(users.id, existing.id));
      return {
        ...existing,
        authUserId: params.authUserId,
        name: params.name ?? existing.name,
        lastSignedIn: now,
        updatedAt: now,
      };
    }
  }

  const [created] = await db
    .insert(users)
    .values({
      openId: params.authUserId,
      authUserId: params.authUserId,
      name: params.name ?? null,
      email,
      loginMethod: "supabase",
      role:
        email && ENV.ownerEmail && email.toLowerCase() === ENV.ownerEmail.toLowerCase()
          ? "admin"
          : "user",
      lastSignedIn: now,
    })
    .returning();

  return created;
}
