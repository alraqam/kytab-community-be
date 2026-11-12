"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ApiError, type AuthUser, type GetProfile, type LoginCredentials, type LoginResult } from "@/lib/api";
import { tokens } from "@/lib/api/http";
import { env } from "@/lib/env";

export type SessionStatus = "loading" | "authenticated" | "guest";

interface SessionValue {
  status: SessionStatus;
  user: AuthUser | null;
  profile: GetProfile | null;
  /** Name to show in the UI: profile full name, else @username. */
  displayName: string;
  login(credentials: LoginCredentials): Promise<LoginResult>;
  logout(): Promise<void>;
  refresh(): Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

interface SessionData {
  user: AuthUser;
  profile: GetProfile | null;
}

/** Loads the signed-in user, or null for a guest. */
async function fetchSession(): Promise<SessionData | null> {
  if (!env.useMocks && !tokens.access && !tokens.refresh) return null;
  try {
    const [user, profile] = await Promise.all([api.auth.me(), api.profile.mine().catch(() => null)]);
    return { user, profile };
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) console.error(e);
    return null;
  }
}

/**
 * Who is signed in. With mocks this is always Malika A. (@malika) unless
 * she logs out; with the real API it reads the stored tokens and /auth/me.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<GetProfile | null>(null);

  const apply = useCallback((result: SessionData | null) => {
    setUser(result?.user ?? null);
    setProfile(result?.profile ?? null);
    setStatus(result ? "authenticated" : "guest");
  }, []);

  const refresh = useCallback(async () => apply(await fetchSession()), [apply]);

  useEffect(() => {
    let alive = true;
    fetchSession().then((result) => alive && apply(result));
    return () => {
      alive = false;
    };
  }, [apply]);

  const login = useCallback(
    async (credentials: LoginCredentials) => {
      const result = await api.auth.login(credentials);
      if ("access_token" in result) await refresh();
      return result;
    },
    [refresh],
  );

  const logout = useCallback(async () => {
    await api.auth.logout().catch(() => undefined);
    apply(null);
  }, [apply]);

  const value = useMemo<SessionValue>(
    () => ({
      status,
      user,
      profile,
      displayName: profile?.fullname || (user ? `@${user.username}` : ""),
      login,
      logout,
      refresh,
    }),
    [status, user, profile, login, logout, refresh],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}
