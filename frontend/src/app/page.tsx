"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  MapPin,
  Trees,
  Activity,
  Droplets,
  TrendingUp,
  TrendingDown,
  Satellite,
  Plus,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { IndonesiaOverviewMap } from "@/components/maps/IndonesiaOverviewMap";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DemoModeBanner,
  EmptyState,
  ErrorBanner,
} from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatHectares, formatNumber, getStatusBadgeClasses } from "@/lib/utils";

export default function OverviewDashboardPage() {
  const router = useRouter();
  const { user, demoModeEnabled } = useAuth();
  const [basemap, setBasemap] = useState<"dark" | "satellite">("dark");

  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-overview"],
    queryFn: api.dashboard.overview,
    enabled: Boolean(user),
  });

  const vegDistData = data
    ? [
        { name: "High", ha: data.vegetation_distribution.high_veg_ha, fill: "#21B58A" },
        { name: "Moderate", ha: data.vegetation_distribution.moderate_veg_ha, fill: "#E4B84A" },
        { name: "Low", ha: data.vegetation_distribution.low_veg_ha, fill: "#E58B45" },
        { name: "Non-Veg", ha: data.vegetation_distribution.non_veg_ha, fill: "#D9534F" },
      ]
    : [];

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#172334] tracking-tight">
              Executive Plantation Overview
            </h1>
            <p className="text-xs text-[#718096]">
              Indonesia Sentinel-2 vegetation intelligence across Coconut and Coffee estates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/explorer">
              <Button variant="secondary" size="sm">
                <Satellite className="h-3.5 w-3.5" />
                Open Satellite Explorer
              </Button>
            </Link>
            <Link href="/plantations">
              <Button size="sm">
                <Plus className="h-3.5 w-3.5" />
                Register Plantation
              </Button>
            </Link>
          </div>
        </div>

        <DemoModeBanner demoMode={demoModeEnabled || data?.data_mode === "DEMO"} />
        {error && <ErrorBanner message="Failed to load dashboard overview from backend API." />}

        {/* 6 KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
          <KpiCard
            label="Total Monitored Area"
            value={isLoading ? "..." : formatHectares(data?.total_monitored_area_ha)}
            icon={<MapPin className="h-4 w-4 text-[#21B58A]" />}
            sub="Geodesic WGS84"
          />
          <KpiCard
            label="Total Plantations"
            value={isLoading ? "..." : String(data?.total_plantations ?? 0)}
            icon={<Trees className="h-4 w-4 text-[#142B45]" />}
            sub="Coconut & Coffee"
          />
          <KpiCard
            label="Average NDVI"
            value={isLoading ? "..." : formatNumber(data?.average_ndvi, 3)}
            icon={<Activity className="h-4 w-4 text-[#21B58A]" />}
            sub="(B08 - B04) / (B08 + B04)"
          />
          <KpiCard
            label="Average NDMI"
            value={isLoading ? "..." : formatNumber(data?.average_ndmi, 3)}
            icon={<Droplets className="h-4 w-4 text-[#142B45]" />}
            sub="(B08 - B11) / (B08 + B11)"
          />
          <KpiCard
            label="Vegetation Improvement"
            value={isLoading ? "..." : formatHectares(data?.vegetation_improvement_ha)}
            icon={<TrendingUp className="h-4 w-4 text-[#21B58A]" />}
            sub="Detected positive shift"
          />
          <KpiCard
            label="Vegetation Decline"
            value={isLoading ? "..." : formatHectares(data?.vegetation_decline_ha)}
            icon={<TrendingDown className="h-4 w-4 text-[#D9534F]" />}
            sub="Requires field review"
          />
        </div>

        {/* Indonesia Overview Map + Monthly Trends */}
        <div className="grid lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-7 flex flex-col overflow-hidden">
            <CardHeader
              title="Indonesia Plantation Spatial Distribution"
              subtitle="Monitored estate polygons, status markers, and latest spectral metrics"
              action={
                <div className="flex items-center gap-1 rounded-md border border-[#E1E6EC] p-0.5 bg-[#F4F6F8]">
                  <button
                    type="button"
                    onClick={() => setBasemap("dark")}
                    className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer ${
                      basemap === "dark" ? "bg-[#0B1424] text-white" : "text-[#718096]"
                    }`}
                  >
                    GIS Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => setBasemap("satellite")}
                    className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer ${
                      basemap === "satellite" ? "bg-[#0B1424] text-white" : "text-[#718096]"
                    }`}
                  >
                    Satellite
                  </button>
                </div>
              }
            />
            <div className="h-[380px] w-full bg-[#0B1424]">
              <IndonesiaOverviewMap
                markers={data?.plantation_markers || []}
                basemap={basemap}
                onSelectPlantation={(id) => router.push(`/plantations/${id}`)}
              />
            </div>
          </Card>

          <div className="lg:col-span-5 flex flex-col gap-4">
            <Card>
              <CardHeader
                title="Monthly NDVI & NDMI Trends"
                subtitle="Chronological canopy density & moisture index"
              />
              <div className="h-52 p-3">
                {data && data.monthly_trends.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.monthly_trends}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E1E6EC" />
                      <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#718096" }} />
                      <YAxis domain={[-0.1, 1.0]} tick={{ fontSize: 11, fill: "#718096" }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="ndvi_mean"
                        name="NDVI Mean"
                        stroke="#21B58A"
                        fill="#21B58A"
                        fillOpacity={0.18}
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="ndmi_mean"
                        name="NDMI Mean"
                        stroke="#142B45"
                        fill="#142B45"
                        fillOpacity={0.1}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-[#718096]">
                    Run satellite NDVI/NDMI analysis to populate monthly trends.
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Vegetation Classification Distribution"
                subtitle="Latest hectare allocation across 4 canopy density classes"
              />
              <div className="h-44 p-3">
                {vegDistData.some((d) => d.ha > 0) ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={vegDistData} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#E1E6EC" />
                      <XAxis type="number" tick={{ fontSize: 11, fill: "#718096" }} />
                      <YAxis dataKey="name" type="category" width={72} tick={{ fontSize: 11, fill: "#172334" }} />
                      <Tooltip />
                      <Bar dataKey="ha" name="Area (ha)" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-[#718096]">
                    No classified raster areas recorded yet.
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>

        {/* Bottom Feeds: Recent Activity & Recent Detected Changes */}
        <div className="grid lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader title="Recent Monitoring Activity" subtitle="Latest Sentinel-2 observations processed" />
            <div className="divide-y divide-[#E1E6EC]">
              {!data || data.recent_activity.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No Observations Yet"
                    description="Create a plantation polygon and run NDVI or NDMI processing in Satellite Explorer."
                  />
                </div>
              ) : (
                data.recent_activity.map((item) => (
                  <div key={item.id} className="flex items-center justify-between px-4 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#172334]">{item.title}</p>
                      <p className="text-[#718096] mt-0.5">{item.subtitle}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {item.data_mode === "DEMO" && (
                        <Badge className="bg-[#E4B84A]/15 text-[#8A6510] border-[#E4B84A]/40">DEMO</Badge>
                      )}
                      <Badge className={getStatusBadgeClasses(item.status)}>{item.status}</Badge>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Recent Detected Changes"
              subtitle="Temporal NDVI deltas requiring agronomic review"
              action={
                <Link href="/change-detection" className="text-xs font-semibold text-[#187A5A] hover:underline">
                  Compare Dates →
                </Link>
              }
            />
            <div className="divide-y divide-[#E1E6EC]">
              {!data || data.recent_changes.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No Change Detections Run"
                    description="Compare two observation dates on any plantation to identify canopy decline or recovery."
                  />
                </div>
              ) : (
                data.recent_changes.map((item) => (
                  <div key={item.id} className="flex items-center justify-between px-4 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#172334]">{item.title}</p>
                      <p className="text-[#718096] mt-0.5 font-mono-data">{item.subtitle}</p>
                    </div>
                    <Badge className={getStatusBadgeClasses(item.status)}>{item.status}</Badge>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

function KpiCard({
  label,
  value,
  icon,
  sub,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  sub: string;
}) {
  return (
    <Card className="p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
          {label}
        </span>
        {icon}
      </div>
      <div className="mt-2 text-xl font-bold text-[#172334] font-mono-data">{value}</div>
      <div className="mt-1 text-[11px] text-[#718096] truncate">{sub}</div>
    </Card>
  );
}
