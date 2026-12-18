"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Layers, Play, Sliders } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SatelliteExplorerMap } from "@/components/maps/SatelliteExplorerMap";
import { Badge, Button, Card, CardHeader, Input, Select } from "@/components/ui/primitives";
import { ToastViewport, type ToastMessage } from "@/components/ui/toast";
import { api, ApiError, fetchAuthorizedBlobUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatHectares, formatNumber, getStatusBadgeClasses } from "@/lib/utils";
import type { VegetationObservation } from "@/types/api";

export default function VegetationMappingPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedPlantationId, setSelectedPlantationId] = useState("");
  const [obsDate, setObsDate] = useState("2026-12-01");
  const [highMin, setHighMin] = useState(0.6);
  const [moderateMin, setModerateMin] = useState(0.4);
  const [lowMin, setLowMin] = useState(0.2);
  const [mapMode, setMapMode] = useState<"NDVI" | "NDMI">("NDVI");
  const [activeObs, setActiveObs] = useState<VegetationObservation | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = (type: "success" | "error", text: string) =>
    setToasts((p) => [...p, { id: String(Date.now() + Math.random()), type, text }]);

  const { data: plantationsResp } = useQuery({
    queryKey: ["plantations-veg"],
    queryFn: () => api.plantations.list({ page_size: 50 }),
    enabled: Boolean(user),
  });
  const plantations = plantationsResp?.items || [];
  const currentPlantation = plantations.find((p) => p.id === selectedPlantationId) || plantations[0];

  const { data: areas = [] } = useQuery({
    queryKey: ["areas-veg", currentPlantation?.id],
    queryFn: () => api.monitoringAreas.list(currentPlantation?.id),
    enabled: Boolean(currentPlantation?.id),
  });
  const activeArea = areas[0];

  const { data: latestStored } = useQuery({
    queryKey: ["latest-obs", activeArea?.id],
    queryFn: () => api.analysis.latest(activeArea!.id),
    enabled: Boolean(activeArea?.id),
    retry: false,
  });

  useEffect(() => {
    setActiveObs(null);
    setPreviewUrl(null);
  }, [currentPlantation?.id]);

  useEffect(() => {
    if (latestStored) {
      setActiveObs(latestStored);
      if (latestStored.preview_url) {
        fetchAuthorizedBlobUrl(latestStored.preview_url)
          .then(setPreviewUrl)
          .catch(() => setPreviewUrl(null));
      } else {
        setPreviewUrl(null);
      }
    } else {
      setActiveObs(null);
      setPreviewUrl(null);
    }
  }, [latestStored]);

  const runClassificationMutation = useMutation({
    mutationFn: async () => {
      if (!activeArea) throw new Error("Select a plantation with a polygon block first.");
      const thresholds = { high_min: highMin, moderate_min: moderateMin, low_min: lowMin };
      const obs =
        mapMode === "NDVI"
          ? await api.analysis.ndvi({ area_id: activeArea.id, observation_date: obsDate, thresholds })
          : await api.analysis.ndmi({ area_id: activeArea.id, observation_date: obsDate, thresholds });
      const url = obs.preview_url ? await fetchAuthorizedBlobUrl(obs.preview_url) : null;
      return { obs, url };
    },
    onSuccess: ({ obs, url }) => {
      setActiveObs(obs);
      if (url) setPreviewUrl(url);
      if (activeArea) {
        queryClient.invalidateQueries({ queryKey: ["latest-obs", activeArea.id] });
      }
      queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
      pushToast("success", `Computed ${mapMode} classification for ${obs.observation_date}.`);
    },
    onError: (err) => pushToast("error", err instanceof ApiError ? err.message : "Analysis failed."),
  });

  const totalHa = activeObs
    ? activeObs.high_veg_ha + activeObs.moderate_veg_ha + activeObs.low_veg_ha + activeObs.non_veg_ha
    : 0;

  const classRows = activeObs
    ? [
        { name: "High vegetation", rule: `NDVI ≥ ${highMin.toFixed(2)}`, ha: activeObs.high_veg_ha, color: "#21B58A" },
        {
          name: "Moderate vegetation",
          rule: `${moderateMin.toFixed(2)} – ${highMin.toFixed(2)}`,
          ha: activeObs.moderate_veg_ha,
          color: "#E4B84A",
        },
        {
          name: "Low vegetation",
          rule: `${lowMin.toFixed(2)} – ${moderateMin.toFixed(2)}`,
          ha: activeObs.low_veg_ha,
          color: "#E58B45",
        },
        { name: "Non-vegetated", rule: `NDVI < ${lowMin.toFixed(2)}`, ha: activeObs.non_veg_ha, color: "#D9534F" },
      ]
    : [];

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#172334] tracking-tight">
              Vegetation Mapping &amp; Spectral Classification
            </h1>
            <p className="text-xs text-[#718096]">
              NDVI &amp; NDMI spatial layers with configurable canopy density thresholds.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={mapMode === "NDVI" ? "primary" : "outline"}
              size="sm"
              onClick={() => setMapMode("NDVI")}
            >
              NDVI Layer
            </Button>
            <Button
              variant={mapMode === "NDMI" ? "secondary" : "outline"}
              size="sm"
              onClick={() => setMapMode("NDMI")}
            >
              NDMI Moisture
            </Button>
          </div>
        </div>

        {/* Filter & Threshold Configuration Bar */}
        <Card className="p-4">
          <div className="grid md:grid-cols-6 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#172334] mb-1">Plantation</label>
              <Select
                value={currentPlantation?.id || ""}
                onChange={(e) => {
                  setSelectedPlantationId(e.target.value);
                  setActiveObs(null);
                  setPreviewUrl(null);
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
              <label className="block text-xs font-semibold text-[#172334] mb-1">Observation Date</label>
              <Input type="date" value={obsDate} onChange={(e) => setObsDate(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172334] mb-1">High Min</label>
              <Input
                type="number"
                step="0.05"
                min="-1"
                max="1"
                value={highMin}
                onChange={(e) => setHighMin(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172334] mb-1">Moderate Min</label>
              <Input
                type="number"
                step="0.05"
                min="-1"
                max="1"
                value={moderateMin}
                onChange={(e) => setModerateMin(Number(e.target.value))}
              />
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-[#172334] mb-1">Low Min</label>
                <Input
                  type="number"
                  step="0.05"
                  min="-1"
                  max="1"
                  value={lowMin}
                  onChange={(e) => setLowMin(Number(e.target.value))}
                />
              </div>
              <Button
                className="self-end"
                onClick={() => runClassificationMutation.mutate()}
                disabled={runClassificationMutation.isPending || !activeArea}
              >
                <Play className="h-3.5 w-3.5" />
                Run
              </Button>
            </div>
          </div>
        </Card>

        <div className="grid lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-7 overflow-hidden">
            <CardHeader
              title={`${mapMode} Spatial Distribution Map`}
              subtitle={activeObs ? `${activeObs.source} · ${activeObs.observation_date}` : "Select plantation and run analysis"}
              action={
                activeObs && (
                  <Badge className={getStatusBadgeClasses(activeObs.data_quality)}>
                    {activeObs.data_quality}
                  </Badge>
                )
              }
            />
            <div className="h-[420px] w-full bg-[#0B1424]">
              <SatelliteExplorerMap
                areaGeojson={activeArea?.geojson_raw || currentPlantation?.geojson}
                rasterPreviewUrl={previewUrl}
                activeLayer={mapMode}
                basemap="satellite"
                drawMode={false}
              />
            </div>
          </Card>

          <div className="lg:col-span-5 space-y-4">
            <Card>
              <CardHeader
                title="Spectral Indices Summary"
                subtitle="Cloud-masked pixel statistics"
                action={<Sliders className="h-4 w-4 text-[#718096]" />}
              />
              <div className="grid grid-cols-2 gap-3 p-4">
                <StatBox label="NDVI Mean" value={formatNumber(activeObs?.ndvi_mean, 3)} />
                <StatBox label="NDMI Mean" value={formatNumber(activeObs?.ndmi_mean, 3)} />
                <StatBox label="NDVI Min / Max" value={`${formatNumber(activeObs?.ndvi_min, 2)} / ${formatNumber(activeObs?.ndvi_max, 2)}`} />
                <StatBox label="Cloud / Valid %" value={`${formatNumber(activeObs?.cloud_cover_pct, 1)}% / ${formatNumber(activeObs?.valid_pixel_pct, 1)}%`} />
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Vegetation Class Breakdown"
                subtitle="Hectares and percentage of monitored polygon"
                action={<Layers className="h-4 w-4 text-[#21B58A]" />}
              />
              <div className="p-4 space-y-3">
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={classRows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E1E6EC" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="ha" name="Area (ha)" fill="#21B58A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E1E6EC] text-left text-[#718096]">
                      <th className="py-1.5">Class</th>
                      <th className="py-1.5">Threshold</th>
                      <th className="py-1.5 text-right">Area</th>
                      <th className="py-1.5 text-right">%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1E6EC]">
                    {classRows.map((row) => (
                      <tr key={row.name}>
                        <td className="py-2 font-medium flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                          {row.name}
                        </td>
                        <td className="py-2 font-mono-data text-[#718096]">{row.rule}</td>
                        <td className="py-2 text-right font-mono-data">{formatHectares(row.ha)}</td>
                        <td className="py-2 text-right font-mono-data font-semibold">
                          {totalHa > 0 ? `${((row.ha / totalHa) * 100).toFixed(1)}%` : "0.0%"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </div>
        <ToastViewport
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
      </div>
    </AppShell>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-[#E1E6EC] bg-[#F4F6F8] p-3">
      <div className="text-[11px] font-medium text-[#718096]">{label}</div>
      <div className="mt-1 text-base font-bold text-[#172334] font-mono-data">{value}</div>
    </div>
  );
}
