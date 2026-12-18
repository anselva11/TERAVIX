"use client";

import React, { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { ArrowLeft, Play, FileText } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SatelliteExplorerMap } from "@/components/maps/SatelliteExplorerMap";
import { Badge, Button, Card, CardHeader, ErrorBanner } from "@/components/ui/primitives";
import { ToastViewport, type ToastMessage } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatHectares, formatNumber, getStatusBadgeClasses } from "@/lib/utils";

export default function PlantationDetailPage() {
  const params = useParams<{ id: string }>();
  const plantationId = params.id;
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = (type: "success" | "error", text: string) =>
    setToasts((p) => [...p, { id: String(Date.now() + Math.random()), type, text }]);

  const { data: plantation, isLoading, error } = useQuery({
    queryKey: ["plantation-detail", plantationId],
    queryFn: () => api.plantations.get(plantationId),
    enabled: Boolean(user && plantationId),
  });

  const { data: areas = [] } = useQuery({
    queryKey: ["plantation-areas", plantationId],
    queryFn: () => api.monitoringAreas.list(plantationId),
    enabled: Boolean(user && plantationId),
  });
  const primaryArea = areas[0];

  const { data: history = [] } = useQuery({
    queryKey: ["plantation-history", primaryArea?.id],
    queryFn: () => api.analysis.history(primaryArea!.id),
    enabled: Boolean(primaryArea?.id),
  });

  const { data: changeJobs = [] } = useQuery({
    queryKey: ["plantation-changes", plantationId],
    queryFn: () => api.changeDetection.list(plantationId),
    enabled: Boolean(user && plantationId),
  });

  const { data: reportsResp } = useQuery({
    queryKey: ["plantation-reports"],
    queryFn: api.reports.list,
    enabled: Boolean(user),
  });

  const plantationReports = (reportsResp?.items || []).filter(
    (r) => r.plantation_id === plantationId
  );

  const runNowMutation = useMutation({
    mutationFn: () => {
      if (!primaryArea) throw new Error("No monitoring area polygon available.");
      return api.analysis.ndvi({
        area_id: primaryArea.id,
        observation_date: new Date().toISOString().slice(0, 10),
      });
    },
    onSuccess: (obs) => {
      queryClient.invalidateQueries({ queryKey: ["plantation-detail", plantationId] });
      queryClient.invalidateQueries({ queryKey: ["plantation-history", primaryArea?.id] });
      pushToast("success", `Processed observation (NDVI ${obs.ndvi_mean?.toFixed(3)}).`);
    },
    onError: (err) => pushToast("error", err instanceof ApiError ? err.message : "Processing failed."),
  });

  const latestObs = history.length ? history[history.length - 1] : null;

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/plantations">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </Button>
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold text-[#172334]">
                  {isLoading ? "Loading..." : plantation?.name}
                </h1>
                {plantation && (
                  <Badge className={getStatusBadgeClasses(plantation.status)}>
                    {plantation.status}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-[#718096]">
                {plantation?.code} · {plantation?.commodity_name} · {plantation?.regency},{" "}
                {plantation?.province}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {primaryArea && user?.role !== "VIEWER" && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => runNowMutation.mutate()}
                disabled={runNowMutation.isPending}
              >
                <Play className="h-3.5 w-3.5" />
                {runNowMutation.isPending ? "Analyzing..." : "Run Latest NDVI/NDMI"}
              </Button>
            )}
            <Link href={`/reports?plantation_id=${plantationId}`}>
              <Button size="sm">
                <FileText className="h-3.5 w-3.5" />
                Generate Report
              </Button>
            </Link>
          </div>
        </div>

        {error && <ErrorBanner message="Failed to load plantation profile." />}

        {/* Top KPI Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
          <Card className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-[#718096]">Geographic Area</div>
            <div className="mt-1 text-xl font-bold font-mono-data">
              {formatHectares(plantation?.area_hectares)}
            </div>
          </Card>
          <Card className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-[#718096]">Latest NDVI</div>
            <div className="mt-1 text-xl font-bold font-mono-data text-[#187A5A]">
              {formatNumber(plantation?.latest_ndvi, 3)}
            </div>
          </Card>
          <Card className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-[#718096]">Latest NDMI</div>
            <div className="mt-1 text-xl font-bold font-mono-data text-[#142B45]">
              {formatNumber(plantation?.latest_ndmi, 3)}
            </div>
          </Card>
          <Card className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-[#718096]">Observations</div>
            <div className="mt-1 text-xl font-bold font-mono-data">{history.length}</div>
          </Card>
        </div>

        {/* Map + Historical Chart */}
        <div className="grid lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-6 overflow-hidden">
            <CardHeader
              title="Plantation Polygon Boundary"
              subtitle={`WGS84 Centroid: ${plantation?.centroid_lon ?? "—"}, ${plantation?.centroid_lat ?? "—"}`}
            />
            <div className="h-[340px] bg-[#0B1424]">
              <SatelliteExplorerMap
                areaGeojson={primaryArea?.geojson_raw || plantation?.geojson}
                activeLayer="BOUNDARIES"
                basemap="satellite"
                drawMode={false}
              />
            </div>
          </Card>

          <Card className="lg:col-span-6">
            <CardHeader
              title="Historical NDVI & NDMI Trajectory"
              subtitle="Chronological observations stored in database"
            />
            <div className="h-[340px] p-4">
              {history.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={history}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E1E6EC" />
                    <XAxis dataKey="observation_date" tick={{ fontSize: 11 }} />
                    <YAxis domain={[-0.1, 1.0]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="ndvi_mean"
                      name="NDVI Mean"
                      stroke="#21B58A"
                      fill="#21B58A"
                      fillOpacity={0.2}
                    />
                    <Area
                      type="monotone"
                      dataKey="ndmi_mean"
                      name="NDMI Mean"
                      stroke="#142B45"
                      fill="#142B45"
                      fillOpacity={0.1}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-[#718096]">
                  No historical observations recorded yet.
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Distribution, Change Detection, Reports */}
        <div className="grid lg:grid-cols-3 gap-4">
          <Card>
            <CardHeader title="Latest Vegetation Distribution" />
            <div className="p-4 space-y-2 text-xs">
              {latestObs ? (
                <>
                  <DistRow label="High Vegetation" ha={latestObs.high_veg_ha} color="#21B58A" />
                  <DistRow label="Moderate Vegetation" ha={latestObs.moderate_veg_ha} color="#E4B84A" />
                  <DistRow label="Low Vegetation" ha={latestObs.low_veg_ha} color="#E58B45" />
                  <DistRow label="Non-Vegetated" ha={latestObs.non_veg_ha} color="#D9534F" />
                </>
              ) : (
                <p className="text-[#718096]">No vegetation distribution available.</p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Change Detection History" />
            <div className="divide-y divide-[#E1E6EC] text-xs">
              {changeJobs.length === 0 ? (
                <p className="p-4 text-[#718096]">No change detection runs recorded.</p>
              ) : (
                changeJobs.slice(0, 4).map((job) => (
                  <div key={job.id} className="p-3.5">
                    <div className="flex justify-between font-semibold">
                      <span>
                        {job.baseline_date} → {job.comparison_date}
                      </span>
                      <Badge className={getStatusBadgeClasses(job.result?.change_direction || "STABLE")}>
                        {job.result?.change_direction}
                      </Badge>
                    </div>
                    <p className="mt-1 font-mono-data text-[#718096]">
                      ΔNDVI: {job.result?.ndvi_delta_mean?.toFixed(3)} ({job.result?.percentage_change}%)
                    </p>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Plantation Reports" />
            <div className="divide-y divide-[#E1E6EC] text-xs">
              {plantationReports.length === 0 ? (
                <p className="p-4 text-[#718096]">No reports generated for this estate yet.</p>
              ) : (
                plantationReports.slice(0, 4).map((rep) => (
                  <div key={rep.id} className="p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{rep.title}</p>
                      <p className="text-[#718096]">
                        {rep.report_format} · {rep.date_from} to {rep.date_to}
                      </p>
                    </div>
                    <Link href="/reports" className="text-[#187A5A] font-semibold shrink-0">
                      Open
                    </Link>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>

        <ToastViewport
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
      </div>
    </AppShell>
  );
}

function DistRow({ label, ha, color }: { label: string; ha: number; color: string }) {
  return (
    <div className="flex items-center justify-between rounded border border-[#E1E6EC] px-3 py-2">
      <span className="flex items-center gap-2 font-medium">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
        {label}
      </span>
      <span className="font-mono-data font-semibold">{formatHectares(ha)}</span>
    </div>
  );
}
