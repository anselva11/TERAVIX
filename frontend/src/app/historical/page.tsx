"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { Calendar, History } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge, Card, CardHeader, EmptyState, Input, Select } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatNumber, getStatusBadgeClasses } from "@/lib/utils";

export default function HistoricalAnalysisPage() {
  const { user } = useAuth();
  const [plantationId, setPlantationId] = useState("");
  const [dateFrom, setDateFrom] = useState("2025-01-01");
  const [dateTo, setDateTo] = useState("2026-12-31");

  const { data: plantationsResp } = useQuery({
    queryKey: ["plantations-hist"],
    queryFn: () => api.plantations.list({ page_size: 50 }),
    enabled: Boolean(user),
  });
  const plantations = plantationsResp?.items || [];
  const selectedPlantation = plantations.find((p) => p.id === plantationId) || plantations[0];

  const { data: areas = [] } = useQuery({
    queryKey: ["areas-hist", selectedPlantation?.id],
    queryFn: () => api.monitoringAreas.list(selectedPlantation?.id),
    enabled: Boolean(selectedPlantation?.id),
  });
  const primaryArea = areas[0];

  const { data: observations = [], isLoading } = useQuery({
    queryKey: ["obs-history", primaryArea?.id, dateFrom, dateTo],
    queryFn: () =>
      api.analysis.history(primaryArea!.id, {
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      }),
    enabled: Boolean(primaryArea?.id),
  });

  const periodStats = useMemo(() => {
    if (!observations.length) return null;
    const ndvis = observations.map((o) => o.ndvi_mean).filter((v): v is number => v != null);
    const ndmis = observations.map((o) => o.ndmi_mean).filter((v): v is number => v != null);
    const first = observations[0];
    const last = observations[observations.length - 1];
    const netDelta =
      first.ndvi_mean != null && last.ndvi_mean != null ? last.ndvi_mean - first.ndvi_mean : null;
    return {
      avgNdvi: ndvis.length ? ndvis.reduce((a, b) => a + b, 0) / ndvis.length : null,
      avgNdmi: ndmis.length ? ndmis.reduce((a, b) => a + b, 0) / ndmis.length : null,
      netDelta,
      count: observations.length,
    };
  }, [observations]);

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#172334] tracking-tight">
            Historical Vegetation Analysis
          </h1>
          <p className="text-xs text-[#718096]">
            Longitudinal NDVI &amp; NDMI trajectories, period comparisons, and observation timeline.
          </p>
        </div>

        <Card className="p-4">
          <div className="grid md:grid-cols-4 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#172334] mb-1">Plantation</label>
              <Select
                value={selectedPlantation?.id || ""}
                onChange={(e) => setPlantationId(e.target.value)}
              >
                {plantations.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172334] mb-1">From Date</label>
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172334] mb-1">To Date</label>
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
          </div>
        </Card>

        {periodStats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <Card className="p-3.5">
              <div className="text-[11px] font-semibold uppercase text-[#718096]">Period Observations</div>
              <div className="mt-1 text-xl font-bold font-mono-data">{periodStats.count}</div>
            </Card>
            <Card className="p-3.5">
              <div className="text-[11px] font-semibold uppercase text-[#718096]">Mean Period NDVI</div>
              <div className="mt-1 text-xl font-bold font-mono-data text-[#187A5A]">
                {formatNumber(periodStats.avgNdvi, 3)}
              </div>
            </Card>
            <Card className="p-3.5">
              <div className="text-[11px] font-semibold uppercase text-[#718096]">Mean Period NDMI</div>
              <div className="mt-1 text-xl font-bold font-mono-data text-[#142B45]">
                {formatNumber(periodStats.avgNdmi, 3)}
              </div>
            </Card>
            <Card className="p-3.5">
              <div className="text-[11px] font-semibold uppercase text-[#718096]">Start → End ΔNDVI</div>
              <div
                className={`mt-1 text-xl font-bold font-mono-data ${
                  (periodStats.netDelta ?? 0) >= 0 ? "text-[#187A5A]" : "text-[#D9534F]"
                }`}
              >
                {periodStats.netDelta != null
                  ? `${periodStats.netDelta >= 0 ? "+" : ""}${periodStats.netDelta.toFixed(3)}`
                  : "—"}
              </div>
            </Card>
          </div>
        )}

        <Card>
          <CardHeader
            title="Monthly NDVI & NDMI Comparison Chart"
            subtitle={selectedPlantation ? `${selectedPlantation.name} (${selectedPlantation.commodity_name})` : ""}
            action={<History className="h-4 w-4 text-[#21B58A]" />}
          />
          <div className="h-80 p-4">
            {isLoading ? (
              <div className="flex h-full items-center justify-center text-xs text-[#718096]">
                Loading historical series...
              </div>
            ) : observations.length === 0 ? (
              <EmptyState
                icon={<Calendar className="h-7 w-7" />}
                title="No Observations in Selected Range"
                description="Expand the date range or run satellite analysis in Satellite Explorer."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={observations}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E1E6EC" />
                  <XAxis dataKey="observation_date" tick={{ fontSize: 11 }} />
                  <YAxis domain={[-0.2, 1.0]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="ndvi_mean"
                    name="NDVI Mean"
                    stroke="#21B58A"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="ndmi_mean"
                    name="NDMI Mean"
                    stroke="#142B45"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        {observations.length > 0 && (
          <Card className="overflow-hidden">
            <CardHeader title="Observation Timeline" subtitle="Audit-grade record of stored satellite metrics" />
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-[#E1E6EC] bg-[#F4F6F8] text-left text-[#718096]">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Source</th>
                    <th className="px-4 py-2.5 text-right">NDVI Mean</th>
                    <th className="px-4 py-2.5 text-right">NDMI Mean</th>
                    <th className="px-4 py-2.5 text-right">Cloud %</th>
                    <th className="px-4 py-2.5">Quality</th>
                    <th className="px-4 py-2.5">Mode</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E1E6EC]">
                  {[...observations].reverse().map((obs) => (
                    <tr key={obs.id} className="hover:bg-[#F4F6F8]/60">
                      <td className="px-4 py-2.5 font-mono-data font-semibold">{obs.observation_date}</td>
                      <td className="px-4 py-2.5 text-[#718096]">{obs.source}</td>
                      <td className="px-4 py-2.5 text-right font-mono-data text-[#187A5A] font-semibold">
                        {formatNumber(obs.ndvi_mean, 3)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-data">
                        {formatNumber(obs.ndmi_mean, 3)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-data">
                        {obs.cloud_cover_pct.toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge className={getStatusBadgeClasses(obs.data_quality)}>{obs.data_quality}</Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono-data">{obs.data_mode}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
