"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GitCompare, Play, AlertTriangle } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SatelliteExplorerMap } from "@/components/maps/SatelliteExplorerMap";
import { Badge, Button, Card, CardHeader, Input, Select } from "@/components/ui/primitives";
import { ToastViewport, type ToastMessage } from "@/components/ui/toast";
import { api, ApiError, fetchAuthorizedBlobUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatHectares, formatNumber, getStatusBadgeClasses } from "@/lib/utils";
import type { ChangeDetectionJob } from "@/types/api";

export default function ChangeDetectionPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [plantationId, setPlantationId] = useState("");
  const [baselineDate, setBaselineDate] = useState("2026-07-04");
  const [comparisonDate, setComparisonDate] = useState("2026-12-01");
  const [declineThreshold, setDeclineThreshold] = useState(-0.1);
  const [improvementThreshold, setImprovementThreshold] = useState(0.1);
  const [activeJob, setActiveJob] = useState<ChangeDetectionJob | null>(null);
  const [baselineImgUrl, setBaselineImgUrl] = useState<string | null>(null);
  const [comparisonImgUrl, setComparisonImgUrl] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = (type: "success" | "error", text: string) =>
    setToasts((p) => [...p, { id: String(Date.now() + Math.random()), type, text }]);

  const { data: plantationsResp } = useQuery({
    queryKey: ["plantations-cd"],
    queryFn: () => api.plantations.list({ page_size: 50 }),
    enabled: Boolean(user),
  });
  const plantations = plantationsResp?.items || [];
  const selectedPlantation = plantations.find((p) => p.id === plantationId) || plantations[0];

  const { data: areas = [] } = useQuery({
    queryKey: ["areas-cd", selectedPlantation?.id],
    queryFn: () => api.monitoringAreas.list(selectedPlantation?.id),
    enabled: Boolean(selectedPlantation?.id),
  });
  const primaryArea = areas[0];

  const { data: jobs = [] } = useQuery({
    queryKey: ["change-jobs", selectedPlantation?.id],
    queryFn: () => api.changeDetection.list(selectedPlantation?.id),
    enabled: Boolean(selectedPlantation?.id),
  });

  useEffect(() => {
    if (jobs.length > 0 && !activeJob) {
      setActiveJob(jobs[0]);
    }
  }, [jobs, activeJob]);

  const runMutation = useMutation({
    mutationFn: async () => {
      if (!selectedPlantation) throw new Error("Select a plantation first.");
      const job = await api.changeDetection.run({
        plantation_id: selectedPlantation.id,
        area_id: primaryArea?.id,
        baseline_date: baselineDate,
        comparison_date: comparisonDate,
        decline_threshold: declineThreshold,
        improvement_threshold: improvementThreshold,
      });

      if (primaryArea) {
        const [obs1, obs2] = await Promise.all([
          api.analysis.ndvi({ area_id: primaryArea.id, observation_date: baselineDate }),
          api.analysis.ndvi({ area_id: primaryArea.id, observation_date: comparisonDate }),
        ]);
        const [u1, u2] = await Promise.all([
          obs1.preview_url ? fetchAuthorizedBlobUrl(obs1.preview_url) : Promise.resolve(null),
          obs2.preview_url ? fetchAuthorizedBlobUrl(obs2.preview_url) : Promise.resolve(null),
        ]);
        setBaselineImgUrl(u1);
        setComparisonImgUrl(u2);
      }

      return job;
    },
    onSuccess: (job) => {
      setActiveJob(job);
      queryClient.invalidateQueries({ queryKey: ["change-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
      pushToast("success", `Change detection completed: ${job.result?.change_direction}`);
    },
    onError: (err) => pushToast("error", err instanceof ApiError ? err.message : "Comparison failed."),
  });

  const res = activeJob?.result;

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#172334] tracking-tight">
            Vegetation Change Detection
          </h1>
          <p className="text-xs text-[#718096]">
            Side-by-side Sentinel-2 NDVI comparison, affected hectare accounting, and delta classification.
          </p>
        </div>

        <Card className="p-4">
          <div className="grid md:grid-cols-6 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#172334] mb-1">Plantation</label>
              <Select
                value={selectedPlantation?.id || ""}
                onChange={(e) => {
                  setPlantationId(e.target.value);
                  setActiveJob(null);
                  setBaselineImgUrl(null);
                  setComparisonImgUrl(null);
                }}
              >
                {plantations.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172334] mb-1">Baseline Date</label>
              <Input type="date" value={baselineDate} onChange={(e) => setBaselineDate(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172334] mb-1">Comparison Date</label>
              <Input type="date" value={comparisonDate} onChange={(e) => setComparisonDate(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172334] mb-1">Decline ΔNDVI</label>
              <Input
                type="number"
                step="0.02"
                max="0"
                min="-1"
                value={declineThreshold}
                onChange={(e) => setDeclineThreshold(Number(e.target.value))}
              />
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-[#172334] mb-1">Improve Δ</label>
                <Input
                  type="number"
                  step="0.02"
                  min="0"
                  max="1"
                  value={improvementThreshold}
                  onChange={(e) => setImprovementThreshold(Number(e.target.value))}
                />
              </div>
              <Button
                className="self-end"
                onClick={() => runMutation.mutate()}
                disabled={runMutation.isPending || !selectedPlantation}
              >
                <Play className="h-3.5 w-3.5" />
                Compare
              </Button>
            </div>
          </div>
        </Card>

        {/* Side-by-Side Map Comparison */}
        <div className="grid lg:grid-cols-2 gap-4">
          <Card className="overflow-hidden">
            <CardHeader
              title="Baseline Observation (T1)"
              subtitle={`Date: ${activeJob?.baseline_date || baselineDate} · Mean NDVI: ${formatNumber(res?.baseline_ndvi_mean, 3)}`}
            />
            <div className="h-[320px] bg-[#0B1424]">
              <SatelliteExplorerMap
                areaGeojson={primaryArea?.geojson_raw || selectedPlantation?.geojson}
                rasterPreviewUrl={baselineImgUrl}
                activeLayer={baselineImgUrl ? "NDVI" : "BOUNDARIES"}
                basemap="satellite"
                drawMode={false}
              />
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Comparison Observation (T2)"
              subtitle={`Date: ${activeJob?.comparison_date || comparisonDate} · Mean NDVI: ${formatNumber(res?.comparison_ndvi_mean, 3)}`}
              action={
                res && (
                  <Badge className={getStatusBadgeClasses(res.change_direction)}>
                    {res.change_direction}
                  </Badge>
                )
              }
            />
            <div className="h-[320px] bg-[#0B1424]">
              <SatelliteExplorerMap
                areaGeojson={primaryArea?.geojson_raw || selectedPlantation?.geojson}
                rasterPreviewUrl={comparisonImgUrl}
                activeLayer={comparisonImgUrl ? "CHANGE_DETECTION" : "BOUNDARIES"}
                basemap="satellite"
                drawMode={false}
              />
            </div>
          </Card>
        </div>

        {/* Quantitative Change Metrics */}
        {res && (
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-[#21B58A]" />
                <h3 className="text-sm font-semibold text-[#172334]">
                  Quantitative Difference &amp; Affected Area Summary
                </h3>
              </div>
              <Badge className={getStatusBadgeClasses(res.change_direction)}>
                {res.change_direction} ({res.percentage_change >= 0 ? "+" : ""}
                {res.percentage_change}%)
              </Badge>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <MetricBox label="NDVI Delta (Mean)" value={`${res.ndvi_delta_mean >= 0 ? "+" : ""}${res.ndvi_delta_mean.toFixed(4)}`} />
              <MetricBox label="Percentage Change" value={`${res.percentage_change >= 0 ? "+" : ""}${res.percentage_change.toFixed(2)}%`} />
              <MetricBox label="Improved Area" value={formatHectares(res.improved_area_ha)} accent="text-[#187A5A]" />
              <MetricBox label="Stable Area" value={formatHectares(res.stable_area_ha)} />
              <MetricBox label="Declined Area" value={formatHectares(res.declined_area_ha)} accent="text-[#D9534F]" />
            </div>

            <div className="flex items-start gap-2.5 rounded-md border border-[#E1E6EC] bg-[#F4F6F8] p-3 text-xs text-[#172334]">
              <AlertTriangle className="h-4 w-4 text-[#E58B45] shrink-0 mt-0.5" />
              <p>{res.summary_note}</p>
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

function MetricBox({ label, value, accent = "text-[#172334]" }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded border border-[#E1E6EC] bg-[#F4F6F8] p-3">
      <div className="text-[11px] font-medium text-[#718096]">{label}</div>
      <div className={`mt-1 text-base font-bold font-mono-data ${accent}`}>{value}</div>
    </div>
  );
}
