
"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useRouter, usePathname } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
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

  const clearSession = useCallback(() => {
    setUser(null);
    setOrganization(null);
    setDemoModeEnabled(false);
    setSentinelHubConfigured(false);
  }, []);

  const loadProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select(`
        id,
        organization_id,
        email,
        full_name,
        role,
        is_active,
        last_login_at,
        created_at,
        organizations (
          id,
          name,
          slug,
          industry,
          country,
          subscription_tier,
          is_active,
          created_at,
          updated_at
        )
      `)
      .eq("id", userId)
      .single();

    if (error) {
      console.error("Profile loading error:", error.message);
      clearSession();
      return;
    }

    const profile = data as unknown as {
      id: string;
      organization_id: string;
      email: string;
      full_name: string;
      role: User["role"];
      is_active: boolean;
      last_login_at: string | null;
      created_at: string;
      organizations: Organization | null;
    };

    if (!profile.organizations || !profile.is_active) {
      clearSession();
      return;
    }

    setUser({
      id: profile.id,
      organization_id: profile.organization_id,
      email: profile.email,
      full_name: profile.full_name,
      role: profile.role,
      is_active: profile.is_active,
      last_login_at: profile.last_login_at,
      created_at: profile.created_at,
    });

    setOrganization(profile.organizations);
    setDemoModeEnabled(false);
    setSentinelHubConfigured(false);
  }, [clearSession]);

  const refreshMe = useCallback(async () => {
    setLoading(true);

    try {
      const { data, error } = await supabase.auth.getUser();

      if (error || !data.user) {
        clearSession();
        return;
      }

      await loadProfile(data.user.id);
    } catch (error) {
      console.error("Session refresh error:", error);
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession, loadProfile]);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setLoading(true);

      queueMicrotask(async () => {
        try {
          if (session?.user) {
            await loadProfile(session.user.id);
          } else {
            clearSession();
          }
        } finally {
          setLoading(false);
        }
      });
    });

    return () => subscription.unsubscribe();
  }, [clearSession, loadProfile]);

  useEffect(() => {
    if (!loading && !user && !PUBLIC_ROUTES.includes(pathname)) {
      router.replace("/login");
    }

    if (!loading && user && pathname === "/login") {
      router.replace("/");
    }
  }, [loading, user, pathname, router]);

  const setSession = useCallback(
    async (_token: string, _newUser: User, _newOrg: Organization) => {
      await refreshMe();
    },
    [refreshMe]
  );

  const logout = useCallback(() => {
    void supabase.auth.signOut();
    clearSession();
    router.push("/login");
  }, [clearSession, router]);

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
