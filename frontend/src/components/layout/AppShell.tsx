"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Satellite,
  Layers,
  Trees,
  GitCompare,
  History,
  FileSpreadsheet,
  Settings,
  HelpCircle,
  Search,
  Bell,
  Building2,
  LogOut,
  ChevronRight,
  Calendar,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const MAIN_NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/explorer", label: "Satellite Explorer", icon: Satellite },
  { href: "/vegetation", label: "Vegetation Mapping", icon: Layers },
  { href: "/plantations", label: "Plantation Monitoring", icon: Trees },
  { href: "/change-detection", label: "Change Detection", icon: GitCompare },
  { href: "/historical", label: "Historical Analysis", icon: History },
  { href: "/reports", label: "Monitoring Reports", icon: FileSpreadsheet },
];

const BOTTOM_NAV = [
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/help", label: "Help & Support", icon: HelpCircle },
];

export function AppShell({
  children,
  fullBleed = false,
}: {
  children: React.ReactNode;
  fullBleed?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, organization, demoModeEnabled, sentinelHubConfigured, logout, loading } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications"],
    queryFn: api.notifications.list,
    enabled: Boolean(user),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => api.notifications.markRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/plantations?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1424] text-white">
        <div className="flex flex-col items-center gap-3">
          <img src="/teravix-logo.png" alt="TERAVIX" className="h-12 w-auto object-contain" />
          <p className="text-xs text-slate-400 tracking-wide">Initializing Geospatial Workspace...</p>
        </div>
      </div>
    );
  }

  const todayFormatted = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date());

  return (
    <div className="flex min-h-screen bg-[#F4F6F8] text-[#172334]">
      {/* Enterprise Midnight Navy Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 flex w-60 flex-col border-r border-[#142B45] bg-[#0B1424] text-slate-200">
        <div className="flex h-16 items-center gap-2.5 border-b border-[#142B45] px-4 py-2">
          <img src="/teravix-logo.png" alt="TERAVIX" className="h-10 w-auto object-contain" />
        </div>
        <div className="border-b border-[#142B45] px-4 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#21B58A]">
            Geospatial Intelligence
          </p>
          <p className="text-[11px] text-slate-400 truncate">
            Vegetation &amp; Plantation Monitoring
          </p>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
          {MAIN_NAV.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] font-medium transition-colors",
                  active
                    ? "bg-[#142B45] text-white border-l-2 border-[#21B58A]"
                    : "text-slate-300 hover:bg-[#142B45]/60 hover:text-white"
                )}
              >
                <Icon className={cn("h-4 w-4 shrink-0", active ? "text-[#21B58A]" : "text-slate-400")} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#142B45] px-2.5 py-2.5 space-y-1">
          {BOTTOM_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
                  active
                    ? "bg-[#142B45] text-white"
                    : "text-slate-300 hover:bg-[#142B45]/60 hover:text-white"
                )}
              >
                <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="mt-2 flex items-center justify-between rounded-md bg-[#142B45]/80 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{user.full_name}</p>
              <p className="truncate text-[10px] font-mono-data text-[#21B58A]">{user.role}</p>
            </div>
            <button
              onClick={logout}
              title="Sign Out"
              className="rounded p-1 text-slate-400 hover:bg-[#0B1424] hover:text-white cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex flex-1 flex-col pl-60 min-w-0">
        {/* Top Navigation */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#E1E6EC] bg-white px-5">
          <form onSubmit={handleGlobalSearch} className="relative w-80 max-w-full">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#718096]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Indonesian plantations, codes, regions..."
              className="h-9 w-full rounded-md border border-[#E1E6EC] bg-[#F4F6F8] pl-9 pr-3 text-xs text-[#172334] placeholder:text-[#718096] focus:border-[#21B58A] focus:bg-white focus:outline-none"
            />
          </form>

          <div className="flex items-center gap-3">
            {/* Data Source Mode Indicator */}
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-semibold",
                sentinelHubConfigured
                  ? "border-[#21B58A]/40 bg-[#21B58A]/10 text-[#187A5A]"
                  : "border-[#E4B84A]/60 bg-[#E4B84A]/15 text-[#8A6510]"
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  sentinelHubConfigured ? "bg-[#21B58A]" : "bg-[#E4B84A]"
                )}
              />
              {sentinelHubConfigured
                ? "SENTINEL-2 LIVE"
                : demoModeEnabled
                ? "DEMO MODE (SYNTHETIC S2)"
                : "NO SATELLITE CREDS"}
            </span>

            {/* Organization Selector / Workspace Badge */}
            <Link
              href="/settings"
              className="hidden md:flex items-center gap-2 rounded-md border border-[#E1E6EC] bg-[#F4F6F8] px-2.5 py-1 text-xs font-medium text-[#172334] hover:border-[#21B58A]"
            >
              <Building2 className="h-3.5 w-3.5 text-[#142B45]" />
              <span className="max-w-[180px] truncate">{organization?.name}</span>
              <ChevronRight className="h-3 w-3 text-[#718096]" />
            </Link>

            {/* Current Date */}
            <div className="hidden lg:flex items-center gap-1.5 text-xs text-[#718096] font-mono-data">
              <Calendar className="h-3.5 w-3.5" />
              <span>{todayFormatted}</span>
            </div>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative flex h-9 w-9 items-center justify-center rounded-md border border-[#E1E6EC] bg-white text-[#172334] hover:bg-[#F4F6F8] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#D9534F] px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-lg border border-[#E1E6EC] bg-white shadow-xl z-40">
                  <div className="flex items-center justify-between border-b border-[#E1E6EC] px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-[#172334]">Monitoring Alerts</span>
                    <span className="text-[11px] text-[#718096]">{unreadCount} unread</span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E1E6EC]">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-[#718096] text-center">No alerts recorded.</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => !n.is_read && markReadMutation.mutate(n.id)}
                          className={cn(
                            "p-3 text-xs cursor-pointer hover:bg-[#F4F6F8]",
                            !n.is_read && "bg-[#21B58A]/5"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#172334]">{n.title}</span>
                            <span className="text-[10px] font-mono-data text-[#718096]">
                              {n.severity}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#718096]">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Pill */}
            <Link
              href="/settings"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#142B45] text-xs font-bold text-white"
              title={`${user.full_name} (${user.email})`}
            >
              {user.full_name
                .split(" ")
                .map((p) => p[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </Link>
          </div>
        </header>

        <main className={cn("flex-1", fullBleed ? "p-0" : "p-5 max-w-[1600px] w-full mx-auto")}>
          {children}
        </main>
      </div>
    </div>
  );
}
