"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Shield, UserPlus, ScrollText } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge, Button, Card, CardHeader, Input, Select } from "@/components/ui/primitives";
import { ToastViewport, type ToastMessage } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { RoleType } from "@/types/api";

export default function SettingsPage() {
  const { user, organization, refreshMe } = useAuth();
  const queryClient = useQueryClient();
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [orgName, setOrgName] = useState(organization?.name || "");
  const [orgIndustry, setOrgIndustry] = useState(organization?.industry || "");

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<RoleType>("ANALYST");
  const [invitePassword, setInvitePassword] = useState("");

  const pushToast = (type: "success" | "error", text: string) =>
    setToasts((p) => [...p, { id: String(Date.now() + Math.random()), type, text }]);

  const isAdmin = user?.role === "OWNER" || user?.role === "ADMIN";

  const { data: teamUsers = [] } = useQuery({
    queryKey: ["org-users"],
    queryFn: api.users.list,
    enabled: Boolean(user),
  });

  const { data: auditLogs = [] } = useQuery({
    queryKey: ["audit-logs"],
    queryFn: api.auditLogs.list,
    enabled: Boolean(user && isAdmin),
  });

  const updateOrgMutation = useMutation({
    mutationFn: () =>
      api.organizations.update(organization!.id, {
        name: orgName || organization?.name,
        industry: orgIndustry || organization?.industry,
      }),
    onSuccess: async () => {
      await refreshMe();
      pushToast("success", "Organization profile updated.");
    },
    onError: (err) => pushToast("error", err instanceof ApiError ? err.message : "Update failed."),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      api.users.invite({
        email: inviteEmail,
        full_name: inviteName,
        role: inviteRole,
        password: invitePassword,
      }),
    onSuccess: () => {
      setInviteEmail("");
      setInviteName("");
      setInvitePassword("");
      queryClient.invalidateQueries({ queryKey: ["org-users"] });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
      pushToast("success", "Team member added to organization workspace.");
    },
    onError: (err) => pushToast("error", err instanceof ApiError ? err.message : "Invite failed."),
  });

  const roleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: RoleType }) => api.users.updateRole(id, { role }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["org-users"] });
      pushToast("success", "Updated user role.");
    },
    onError: (err) => pushToast("error", err instanceof ApiError ? err.message : "Role update failed."),
  });

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#172334] tracking-tight">
            Organization &amp; Security Settings
          </h1>
          <p className="text-xs text-[#718096]">
            Multi-tenant workspace configuration, role-based access control, and immutable audit logs.
          </p>
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          {/* Organization Profile */}
          <Card>
            <CardHeader
              title="Enterprise Workspace"
              subtitle={`Slug: ${organization?.slug} · Tier: ${organization?.subscription_tier}`}
              action={<Building2 className="h-4 w-4 text-[#142B45]" />}
            />
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-[#172334]">Organization Name</label>
                <Input
                  className="mt-1"
                  defaultValue={organization?.name}
                  onChange={(e) => setOrgName(e.target.value)}
                  disabled={!isAdmin}
                />
              </div>
              <div>
                <label className="font-semibold text-[#172334]">Industry</label>
                <Input
                  className="mt-1"
                  defaultValue={organization?.industry}
                  onChange={(e) => setOrgIndustry(e.target.value)}
                  disabled={!isAdmin}
                />
              </div>
              {isAdmin && (
                <Button onClick={() => updateOrgMutation.mutate()} disabled={updateOrgMutation.isPending}>
                  Save Workspace Settings
                </Button>
              )}
            </div>
          </Card>

          {/* Invite Member */}
          <Card>
            <CardHeader
              title="Invite Team Member"
              subtitle="Add OWNER, ADMIN, ANALYST, or VIEWER accounts to this workspace"
              action={<UserPlus className="h-4 w-4 text-[#21B58A]" />}
            />
            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold">Full Name</label>
                  <Input
                    className="mt-1"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    disabled={!isAdmin}
                  />
                </div>
                <div>
                  <label className="font-semibold">Email</label>
                  <Input
                    type="email"
                    className="mt-1"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    disabled={!isAdmin}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold">Role</label>
                  <Select
                    className="mt-1"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as RoleType)}
                    disabled={!isAdmin}
                  >
                    <option value="ADMIN">ADMIN</option>
                    <option value="ANALYST">ANALYST</option>
                    <option value="VIEWER">VIEWER</option>
                  </Select>
                </div>
                <div>
                  <label className="font-semibold">Initial Password</label>
                  <Input
                    type="password"
                    className="mt-1"
                    value={invitePassword}
                    onChange={(e) => setInvitePassword(e.target.value)}
                    disabled={!isAdmin}
                  />
                </div>
              </div>
              {isAdmin ? (
                <Button onClick={() => inviteMutation.mutate()} disabled={inviteMutation.isPending}>
                  Provision Workspace User
                </Button>
              ) : (
                <p className="text-[#718096]">Only OWNER or ADMIN roles can invite users.</p>
              )}
            </div>
          </Card>
        </div>

        {/* Team Members Table */}
        <Card className="overflow-hidden">
          <CardHeader
            title="Organization Members"
            subtitle="Strict tenant-scoped access control"
            action={<Shield className="h-4 w-4 text-[#21B58A]" />}
          />
          <table className="w-full text-xs">
            <thead className="border-b border-[#E1E6EC] bg-[#F4F6F8] text-left text-[#718096]">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E6EC]">
              {teamUsers.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2.5 font-semibold">{m.full_name}</td>
                  <td className="px-4 py-2.5 font-mono-data text-[#718096]">{m.email}</td>
                  <td className="px-4 py-2.5">
                    {isAdmin && m.id !== user?.id ? (
                      <Select
                        className="w-36 h-8 text-xs"
                        value={m.role}
                        onChange={(e) =>
                          roleMutation.mutate({ id: m.id, role: e.target.value as RoleType })
                        }
                      >
                        {user?.role === "OWNER" && <option value="OWNER">OWNER</option>}
                        <option value="ADMIN">ADMIN</option>
                        <option value="ANALYST">ANALYST</option>
                        <option value="VIEWER">VIEWER</option>
                      </Select>
                    ) : (
                      <Badge className="bg-[#142B45]/10 text-[#142B45] border-[#142B45]/20">
                        {m.role}
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge className="bg-[#21B58A]/12 text-[#187A5A] border-[#21B58A]/30">
                      {m.is_active ? "ACTIVE" : "INACTIVE"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {/* Audit Logs */}
        {isAdmin && (
          <Card className="overflow-hidden">
            <CardHeader
              title="Security & Operational Audit Logs"
              subtitle="Latest 50 recorded governance events"
              action={<ScrollText className="h-4 w-4 text-[#718096]" />}
            />
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-[#E1E6EC] bg-[#F4F6F8] text-left text-[#718096]">
                  <tr>
                    <th className="px-4 py-2">Timestamp</th>
                    <th className="px-4 py-2">Action</th>
                    <th className="px-4 py-2">Resource</th>
                    <th className="px-4 py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E1E6EC]">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2 font-mono-data text-[#718096]">
                        {log.created_at.slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="px-4 py-2 font-semibold">{log.action}</td>
                      <td className="px-4 py-2 font-mono-data">{log.resource_type}</td>
                      <td className="px-4 py-2 font-mono-data text-[#718096] truncate max-w-xs">
                        {JSON.stringify(log.details_json)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        <ToastViewport
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
      </div>
    </AppShell>
  );
}
