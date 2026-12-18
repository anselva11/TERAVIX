"use client";

import React, { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Layers,
  PenTool,
  Trash2,
  Upload,
  Search,
  Play,
  Calendar,
  Cloud,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  SlidersHorizontal,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  SatelliteExplorerMap,
  type ExplorerLayerType,
} from "@/components/maps/SatelliteExplorerMap";
import { Badge, Button, DemoModeBanner } from "@/components/ui/primitives";
import { ToastViewport, type ToastMessage } from "@/components/ui/toast";
import { api, ApiError, fetchAuthorizedBlobUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { geocodeIndonesiaPlace } from "@/lib/indonesia-geocode";
import type { GeoJSONPolygon, SatelliteScene, VegetationObservation } from "@/types/api";
import { formatHectares, formatNumber } from "@/lib/utils";

const LAYER_OPTIONS: Array<{
  id: ExplorerLayerType;
  label: string;
  desc: string;
}> = [
  { id: "SATELLITE_RGB", label: "Satellite RGB", desc: "True-color Sentinel-2 / high-res optical basemap" },
  { id: "NDVI", label: "NDVI", desc: "(B08 - B04) / (B08 + B04) canopy density index" },
  { id: "NDMI", label: "NDMI", desc: "(B08 - B11) / (B08 + B11) canopy moisture index" },
  { id: "CLASSIFICATION", label: "Vegetation Classification", desc: "4-class density segmentation" },
  { id: "BOUNDARIES", label: "Plantation Boundaries", desc: "Verified WGS84 estate polygon outlines" },
  { id: "CHANGE_DETECTION", label: "Change Detection", desc: "Temporal NDVI overlay comparison" },
];

export default function SatelliteExplorerPage() {
  const { user, demoModeEnabled } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<"discover" | "visualize" | "compare">("visualize");
  const [selectedPlantationId, setSelectedPlantationId] = useState<string>("");
  const [activeLayer, setActiveLayer] = useState<ExplorerLayerType>("NDVI");
  const [basemap, setBasemap] = useState<"satellite" | "dark">("satellite");
  const [drawMode, setDrawMode] = useState(false);
  const [drawnPolygon, setDrawnPolygon] = useState<GeoJSONPolygon | null>(null);
  const [drawnAreaHa, setDrawnAreaHa] = useState<number | null>(null);
  const [dateFrom, setDateFrom] = useState("2026-09-01");
  const [dateTo, setDateTo] = useState("2026-12-15");
  const [observationDate, setObservationDate] = useState("2026-12-01");
  const [maxCloud, setMaxCloud] = useState(30);
  const [scenes, setScenes] = useState<SatelliteScene[]>([]);
  const [latestObs, setLatestObs] = useState<VegetationObservation | null>(null);
  const [rasterBlobUrl, setRasterBlobUrl] = useState<string | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [placeQuery, setPlaceQuery] = useState("");
  const [flyToLocation, setFlyToLocation] = useState<{
    lon: number;
    lat: number;
    zoom?: number;
    seq: number;
  } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = (type: "success" | "error", text: string) =>
    setToasts((prev) => [...prev, { id: String(Date.now() + Math.random()), type, text }]);

  const { data: plantationsResp } = useQuery({
    queryKey: ["plantations-list-explorer"],
    queryFn: () => api.plantations.list({ page_size: 50 }),
    enabled: Boolean(user),
  });

  const plantations = plantationsResp?.items || [];
  const activePlantation = useMemo(() => {
    if (!plantations.length) return null;
    return plantations.find((p) => p.id === selectedPlantationId) || plantations[0];
  }, [plantations, selectedPlantationId]);

  const { data: areas = [] } = useQuery({
    queryKey: ["monitoring-areas", activePlantation?.id],
    queryFn: () => api.monitoringAreas.list(activePlantation?.id),
    enabled: Boolean(activePlantation?.id),
  });

  const activeArea = areas[0] || null;
  const displayedGeojson = drawnPolygon || activeArea?.geojson_raw || activePlantation?.geojson || null;

  const searchMutation = useMutation({
    mutationFn: () =>
      api.satellite.search({
        area_id: activeArea?.id,
        geojson: !activeArea?.id ? displayedGeojson || undefined : undefined,
        date_from: dateFrom,
        date_to: dateTo,
        max_cloud_cover_pct: maxCloud,
        limit: 12,
      }),
    onSuccess: (data) => {
      setScenes(data);
      pushToast("success", `Found ${data.length} Sentinel-2 L2A scene(s).`);
    },
    onError: (err) => pushToast("error", err instanceof ApiError ? err.message : "Scene search failed."),
  });

  const processMutation = useMutation({
    mutationFn: async () => {
      if (!activeArea) throw new Error("Select a plantation with a polygon monitoring area first.");
      const obs =
        activeLayer === "NDMI"
          ? await api.analysis.ndmi({
              area_id: activeArea.id,
              observation_date: observationDate,
              max_cloud_cover_pct: maxCloud,
            })
          : await api.analysis.ndvi({
              area_id: activeArea.id,
              observation_date: observationDate,
              max_cloud_cover_pct: maxCloud,
            });
      let blobUrl: string | null = null;
      if (obs.preview_url) {
        blobUrl = await fetchAuthorizedBlobUrl(obs.preview_url);
      }
      return { obs, blobUrl };
    },
    onSuccess: ({ obs, blobUrl }) => {
      setLatestObs(obs);
      if (blobUrl) setRasterBlobUrl(blobUrl);
      queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
      pushToast(
        "success",
        `Processed ${activeLayer} for ${obs.observation_date} (NDVI mean: ${obs.ndvi_mean?.toFixed(3)})`
      );
    },
    onError: (err) => pushToast("error", err instanceof Error ? err.message : "Processing failed."),
  });

  const savePolygonMutation = useMutation({
    mutationFn: async (geojson: GeoJSONPolygon) => {
      if (!activeArea) {
        if (!activePlantation) throw new Error("Select a plantation first.");
        return api.monitoringAreas.create({
          plantation_id: activePlantation.id,
          name: `${activePlantation.name} — Custom Polygon`,
          geojson,
        });
      }
      return api.monitoringAreas.uploadGeojson(activeArea.id, { geojson });
    },
    onSuccess: (updated) => {
      setDrawnPolygon(null);
      setDrawnAreaHa(null);
      setFocusTrigger((v) => v + 1);
      queryClient.invalidateQueries({ queryKey: ["monitoring-areas"] });
      queryClient.invalidateQueries({ queryKey: ["plantations-list-explorer"] });
      queryClient.invalidateQueries({ queryKey: ["plantations"] });
      queryClient.invalidateQueries({ queryKey: ["plantation-detail"] });
      queryClient.invalidateQueries({ queryKey: ["plantation-areas"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
      pushToast("success", `Saved polygon boundary (${updated.area_hectares.toFixed(2)} ha).`);
    },
    onError: (err) => pushToast("error", err instanceof ApiError ? err.message : "GeoJSON upload failed."),
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as GeoJSONPolygon;
      setDrawnPolygon(parsed);
      await savePolygonMutation.mutateAsync(parsed);
    } catch {
      pushToast("error", "Invalid GeoJSON file. Provide a Polygon, MultiPolygon, Feature, or FeatureCollection.");
    } finally {
      e.target.value = "";
    }
  };

  const handleGoToPlace = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = placeQuery.trim();
    if (!q) return;
    // Allow direct "lat, lon" input
    const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lon = Number(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        setFlyToLocation({ lon, lat, zoom: 13, seq: Date.now() });
        return;
      }
    }
    const hit = await geocodeIndonesiaPlace(q);
    if (hit) {
      setFlyToLocation({
        lon: hit.lon,
        lat: hit.lat,
        zoom: 12,
        seq: Date.now(),
      });
      pushToast("success", `Moved map to ${hit.label}`);
    } else {
      pushToast("error", `Location "${q}" not found.`);
    }
  };

  return (
    <AppShell fullBleed>
      <div className="relative h-[calc(100vh-3.5rem)] w-full overflow-hidden bg-[#0B1424]">
        {/* MapLibre Full-Bleed Canvas */}
        <SatelliteExplorerMap
          areaGeojson={displayedGeojson}
          rasterPreviewUrl={rasterBlobUrl}
          activeLayer={activeLayer}
          basemap={basemap}
          drawMode={drawMode}
          focusTrigger={focusTrigger}
          flyToLocation={flyToLocation}
          onPolygonDrawn={(poly, ha) => {
            setDrawMode(false);
            setDrawnPolygon(poly);
            setDrawnAreaHa(ha);
            pushToast("success", `Polygon drawn (${ha} ha). Click "Save Drawn Boundary" to persist.`);
          }}
        />

        {/* Go to Place Search Bar (Planet Insights Style) */}
        <form
          onSubmit={handleGoToPlace}
          className="absolute top-3 right-16 z-20 flex items-center gap-1.5 rounded-lg border border-[#142B45] bg-[#0B1424]/95 px-2.5 py-1.5 shadow-xl"
        >
          <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <input
            type="text"
            value={placeQuery}
            onChange={(e) => setPlaceQuery(e.target.value)}
            placeholder="Go to Place (e.g. Toraja, -3.05, 119.85)"
            className="w-56 bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded bg-[#142B45] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#21B58A] cursor-pointer"
          >
            Go
          </button>
        </form>

        {/* Top Floating Demo Indicator */}
        {demoModeEnabled && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
            <div className="pointer-events-auto">
              <DemoModeBanner demoMode={demoModeEnabled} />
            </div>
          </div>
        )}

        {/* Left Collapsible Dark GIS Workbench Panel (Planet Insights Style) */}
        <div
          className={`absolute top-3 left-3 bottom-10 z-20 flex transition-all duration-200 ${
            panelOpen ? "w-[355px]" : "w-10"
          }`}
        >
          {panelOpen ? (
            <div className="flex h-full w-full flex-col rounded-lg border border-[#142B45] bg-[#0B1424]/95 text-slate-100 shadow-2xl backdrop-blur">
              {/* Panel Tabs */}
              <div className="flex items-center justify-between border-b border-[#142B45] px-2 pt-2">
                <div className="flex gap-1">
                  {(["discover", "visualize", "compare"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setPanelTab(tab)}
                      className={`px-3 py-2 text-xs font-semibold capitalize border-b-2 cursor-pointer ${
                        panelTab === tab
                          ? "border-[#21B58A] text-white"
                          : "border-transparent text-slate-400 hover:text-white"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  className="rounded p-1 text-slate-400 hover:bg-[#142B45] hover:text-white cursor-pointer"
                  title="Collapse panel"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Workbench Content */}
              <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
                {/* Plantation Selector */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Active Plantation / AOI
                  </label>
                  <select
                    value={activePlantation?.id || ""}
                    onChange={(e) => {
                      setSelectedPlantationId(e.target.value);
                      setDrawnPolygon(null);
                      setDrawnAreaHa(null);
                      setRasterBlobUrl(null);
                      setLatestObs(null);
                      setFocusTrigger((v) => v + 1);
                    }}
                    className="h-9 w-full rounded border border-[#142B45] bg-[#142B45] px-2.5 text-xs text-white focus:border-[#21B58A] focus:outline-none"
                  >
                    {plantations.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name} ({p.area_hectares.toFixed(1)} ha)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Polygon Area Readout & Save Draft */}
                {(drawnPolygon || activeArea) && (
                  <div className="rounded-md border border-[#142B45] bg-[#142B45]/60 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-300">Calculated Polygon Area</span>
                      <span className="font-mono-data font-bold text-[#21B58A]">
                        {formatHectares(drawnAreaHa ?? activeArea?.area_hectares)}
                      </span>
                    </div>
                    {drawnPolygon && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          className="flex-1"
                          onClick={() => savePolygonMutation.mutate(drawnPolygon)}
                          disabled={savePolygonMutation.isPending}
                        >
                          Save Drawn Boundary
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setDrawnPolygon(null);
                            setDrawnAreaHa(null);
                          }}
                        >
                          Discard
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {panelTab === "discover" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-slate-400">From Date</label>
                        <input
                          type="date"
                          value={dateFrom}
                          onChange={(e) => setDateFrom(e.target.value)}
                          className="mt-1 h-8 w-full rounded border border-[#142B45] bg-[#142B45] px-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-400">To Date</label>
                        <input
                          type="date"
                          value={dateTo}
                          onChange={(e) => setDateTo(e.target.value)}
                          className="mt-1 h-8 w-full rounded border border-[#142B45] bg-[#142B45] px-2 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <Cloud className="h-3 w-3" /> Max Cloud Coverage
                        </span>
                        <span className="font-mono-data text-white">{maxCloud}%</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={80}
                        step={5}
                        value={maxCloud}
                        onChange={(e) => setMaxCloud(Number(e.target.value))}
                        className="mt-1 w-full accent-[#21B58A]"
                      />
                    </div>

                    <Button
                      className="w-full"
                      onClick={() => searchMutation.mutate()}
                      disabled={searchMutation.isPending}
                    >
                      <Search className="h-3.5 w-3.5" />
                      {searchMutation.isPending ? "Querying Sentinel-2..." : "Search Sentinel-2 Scenes"}
                    </Button>

                    <div className="space-y-2 pt-1">
                      {scenes.map((sc) => (
                        <div
                          key={sc.id}
                          onClick={() => setObservationDate(sc.acquisition_date.slice(0, 10))}
                          className="rounded border border-[#142B45] bg-[#142B45]/50 p-2.5 cursor-pointer hover:border-[#21B58A]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-data text-[11px] font-semibold text-white truncate">
                              {sc.scene_id}
                            </span>
                            <Badge className="bg-[#21B58A]/15 text-[#21B58A] border-[#21B58A]/40">
                              {sc.data_mode}
                            </Badge>
                          </div>
                          <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                            <span>{sc.acquisition_date.slice(0, 10)}</span>
                            <span>Cloud: {sc.cloud_cover_pct.toFixed(1)}%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {panelTab === "visualize" && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> Observation Date (UTC)
                      </label>
                      <input
                        type="date"
                        value={observationDate}
                        onChange={(e) => setObservationDate(e.target.value)}
                        className="mt-1 h-8 w-full rounded border border-[#142B45] bg-[#142B45] px-2 text-xs text-white"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Satellite Layers
                      </p>
                      {LAYER_OPTIONS.map((layer) => (
                        <button
                          key={layer.id}
                          type="button"
                          onClick={() => setActiveLayer(layer.id)}
                          className={`w-full rounded border px-3 py-2 text-left transition-colors cursor-pointer ${
                            activeLayer === layer.id
                              ? "border-[#21B58A] bg-[#142B45] text-white"
                              : "border-[#142B45] bg-[#0B1424] text-slate-300 hover:bg-[#142B45]/50"
                          }`}
                        >
                          <div className="font-semibold text-xs">{layer.label}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{layer.desc}</div>
                        </button>
                      ))}
                    </div>

                    <Button
                      className="w-full"
                      onClick={() => processMutation.mutate()}
                      disabled={processMutation.isPending || !activeArea}
                    >
                      <Play className="h-3.5 w-3.5" />
                      {processMutation.isPending ? "Computing Raster..." : `Compute ${activeLayer} Overlay`}
                    </Button>

                    {/* Spectral Index Legend */}
                    <div className="rounded-md border border-[#142B45] bg-[#142B45]/60 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">
                          {activeLayer === "NDMI" ? "NDMI Moisture Scale" : "NDVI Canopy Scale"}
                        </span>
                        <span className="font-mono-data text-[10px] text-[#21B58A]">Sentinel-2 L2A</span>
                      </div>
                      <div className="h-2.5 w-full rounded bg-gradient-to-r from-[#D9534F] via-[#E4B84A] to-[#187A5A]" />
                      <div className="flex justify-between font-mono-data text-[10px] text-slate-300">
                        <span>-0.1 Bare/Water</span>
                        <span>0.4 Moderate</span>
                        <span>0.8+ Dense</span>
                      </div>
                      {latestObs && (
                        <div className="pt-2 border-t border-[#142B45] grid grid-cols-2 gap-2 text-[11px]">
                          <div>
                            <span className="text-slate-400">NDVI Mean:</span>{" "}
                            <span className="font-mono-data font-bold text-[#21B58A]">
                              {formatNumber(latestObs.ndvi_mean, 3)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400">NDMI Mean:</span>{" "}
                            <span className="font-mono-data font-bold text-white">
                              {formatNumber(latestObs.ndmi_mean, 3)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400">Cloud:</span>{" "}
                            <span className="font-mono-data">{latestObs.cloud_cover_pct.toFixed(1)}%</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Quality:</span>{" "}
                            <span className="font-mono-data text-[#E4B84A]">{latestObs.data_quality}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {panelTab === "compare" && (
                  <div className="space-y-3 text-slate-300">
                    <p>
                      Compare two observation dates side-by-side or inspect pixel-level NDVI shifts on{" "}
                      <span className="text-white font-semibold">{activePlantation?.name}</span>.
                    </p>
                    <a
                      href="/change-detection"
                      className="inline-flex w-full items-center justify-center rounded-md bg-[#21B58A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#187A5A]"
                    >
                      Open Side-by-Side Change Detection →
                    </a>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#142B45] bg-[#0B1424]/95 text-white shadow-lg cursor-pointer"
              title="Expand Explorer Panel"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Right Vertical GIS Toolbar (Planet EO Browser Style) */}
        <div className="absolute top-3 right-3 z-20 flex flex-col gap-1.5 rounded-lg border border-[#142B45] bg-[#0B1424]/95 p-1.5 text-slate-200 shadow-xl">
          <ToolbarBtn
            active={basemap === "satellite"}
            title="Toggle Satellite / Dark Basemap"
            onClick={() => setBasemap((b) => (b === "satellite" ? "dark" : "satellite"))}
          >
            <Layers className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={drawMode}
            title="Draw Plantation Polygon"
            onClick={() => setDrawMode((d) => !d)}
          >
            <PenTool className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={false}
            title="Upload GeoJSON File"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={false}
            title="Focus Selected Plantation"
            onClick={() => setFocusTrigger((v) => v + 1)}
          >
            <Crosshair className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={false}
            title="Clear Draft Polygon & Overlay"
            onClick={() => {
              setDrawMode(false);
              setDrawnPolygon(null);
              setDrawnAreaHa(null);
              setRasterBlobUrl(null);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={panelOpen}
            title="Toggle Layer Controls"
            onClick={() => setPanelOpen((o) => !o)}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </ToolbarBtn>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".geojson,.json"
          className="hidden"
          onChange={handleFileUpload}
        />
        <ToastViewport
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
      </div>
    </AppShell>
  );
}

function ToolbarBtn({
  children,
  active,
  title,
  onClick,
}: {
  children: React.ReactNode;
  active: boolean;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`flex h-9 w-9 items-center justify-center rounded transition-colors cursor-pointer ${
        active
          ? "bg-[#21B58A] text-white"
          : "text-slate-300 hover:bg-[#142B45] hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}
