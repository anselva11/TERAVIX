"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, getStoredToken, setStoredToken } from "@/lib/api";
import type { Organization, User } from "@/types/api";

interface AuthContextValue {
  user: User | null;
  organization: Organization | null;
  demoModeEnabled: boolean;
  sentinelHubConfigured: boolean;
  loading: boolean;
  refreshMe: () => Promise<void>;
  setSession: (token: string, user: User, org: Organization) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const PUBLIC_ROUTES = ["/login"];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [demoModeEnabled, setDemoModeEnabled] = useState(false);
  const [sentinelHubConfigured, setSentinelHubConfigured] = useState(false);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setOrganization(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.auth.me();
      setUser(me.user);
      setOrganization(me.organization);
      setDemoModeEnabled(me.demo_mode_enabled);
      setSentinelHubConfigured(me.sentinel_hub_configured);
    } catch {
      setStoredToken(null);
      setUser(null);
      setOrganization(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  useEffect(() => {
    if (!loading && !user && !PUBLIC_ROUTES.includes(pathname)) {
      router.replace("/login");
    }
  }, [loading, user, pathname, router]);

  const setSession = useCallback(
    async (token: string, newUser: User, newOrg: Organization) => {
      setStoredToken(token);
      setUser(newUser);
      setOrganization(newOrg);
      await refreshMe();
      router.push("/");
    },
    [refreshMe, router]
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setOrganization(null);
    router.push("/login");
  }, [router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        demoModeEnabled,
        sentinelHubConfigured,
        loading,
        refreshMe,
        setSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}
