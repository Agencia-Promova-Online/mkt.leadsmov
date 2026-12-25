import { startLogin } from "@/const";
import { supabase } from "@/lib/supabase";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

/**
 * Autenticação baseada na sessão do Supabase Auth (client-side).
 *
 * Antes, o estado de login vinha de `trpc.auth.me`, que exige o backend em
 * `/api/trpc`. Em hospedagem estática esse backend não existe, então o app
 * nunca "enxergava" a sessão e o usuário ficava em loop na tela de login.
 * Agora a fonte de verdade é a própria sessão do Supabase, compartilhada entre
 * todos os componentes por um store em nível de módulo.
 */

export type AuthUser = {
  id: string;
  openId: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
};

type AuthSnapshot = {
  session: Session | null;
  user: AuthUser | null;
  loading: boolean;
};

function mapUser(session: Session | null): AuthUser | null {
  const authUser = session?.user;
  if (!authUser) return null;
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    (meta.full_name as string | undefined) ??
    (meta.name as string | undefined) ??
    authUser.email ??
    null;
  return {
    id: authUser.id,
    openId: authUser.id,
    email: authUser.email ?? null,
    name,
    avatarUrl:
      (meta.avatar_url as string | undefined) ??
      (meta.picture as string | undefined) ??
      null,
  };
}

let snapshot: AuthSnapshot = { session: null, user: null, loading: true };
const listeners = new Set<() => void>();
let initialized = false;

function emit() {
  listeners.forEach(listener => listener());
}

function setSnapshot(next: Partial<AuthSnapshot>) {
  snapshot = { ...snapshot, ...next };
  emit();
}

function init() {
  if (initialized) return;
  initialized = true;

  // Sessão persistida (localStorage) — resolve o estado inicial.
  void supabase.auth
    .getSession()
    .then(({ data }) => {
      setSnapshot({
        session: data.session ?? null,
        user: mapUser(data.session ?? null),
        loading: false,
      });
    })
    .catch(() => setSnapshot({ loading: false }));

  // Mantém o estado sincronizado com login/logout/refresh em qualquer aba.
  supabase.auth.onAuthStateChange((_event, session) => {
    setSnapshot({
      session: session ?? null,
      user: mapUser(session ?? null),
      loading: false,
    });
  });
}

function subscribe(listener: () => void) {
  init();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return snapshot;
}

type UseAuthOptions = {
  redirectOnUnauthenticated?: boolean;
  redirectPath?: string;
};

export function useAuth(options?: UseAuthOptions) {
  const { redirectOnUnauthenticated = false, redirectPath } = options ?? {};
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const logout = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } finally {
      setSnapshot({ session: null, user: null, loading: false });
    }
  }, []);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSnapshot({
      session: data.session ?? null,
      user: mapUser(data.session ?? null),
      loading: false,
    });
  }, []);

  useEffect(() => {
    if (!redirectOnUnauthenticated) return;
    if (state.loading) return;
    if (state.user) return;
    if (typeof window === "undefined") return;
    if (redirectPath && window.location.pathname === redirectPath) return;

    if (redirectPath) {
      window.location.href = redirectPath;
    } else {
      startLogin();
    }
  }, [
    redirectOnUnauthenticated,
    redirectPath,
    state.loading,
    state.user,
  ]);

  return useMemo(
    () => ({
      session: state.session,
      user: state.user,
      loading: state.loading,
      error: null,
      isAuthenticated: Boolean(state.user),
      refresh,
      logout,
    }),
    [state.session, state.user, state.loading, refresh, logout]
  );
}
