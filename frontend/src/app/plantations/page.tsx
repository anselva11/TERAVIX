"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, Search, Trash2, ArrowUpRight, Upload, Trees, X, Pencil } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { LocationPickerMap } from "@/components/maps/LocationPickerMap";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Input,
  Select,
} from "@/components/ui/primitives";
import { ToastViewport, type ToastMessage } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { geocodeIndonesiaPlace, makeBlockPolygon } from "@/lib/indonesia-geocode";
import { formatHectares, formatNumber, getStatusBadgeClasses } from "@/lib/utils";
import type { GeoJSONPolygon, Plantation } from "@/types/api";

const plantationSchema = z.object({
  name: z.string().min(2, "Plantation name is required"),
  code: z.string().min(2, "Estate code is required"),
  commodity_code: z.enum(["COCONUT", "COFFEE"]),
  province: z.string().min(2, "Province is required"),
  regency: z.string().min(2, "Regency is required"),
  notes: z.string().optional(),
  geojson_text: z.string().optional(),
});

type PlantationFormValues = z.infer<typeof plantationSchema>;

function PlantationsContent() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("search") || "";
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState(initialSearch);
  const [commodityFilter, setCommodityFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlantation, setEditingPlantation] = useState<Plantation | null>(null);
  const [pickedGeojson, setPickedGeojson] = useState<GeoJSONPolygon | null>(null);
  const [pickedAreaHa, setPickedAreaHa] = useState<number | null>(null);
  const [showRawGeojson, setShowRawGeojson] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = (type: "success" | "error", text: string) =>
    setToasts((p) => [...p, { id: String(Date.now() + Math.random()), type, text }]);

  const invalidateAllPlantationQueries = () => {
    const keys = [
      "plantations",
      "plantations-list-explorer",
      "plantations-veg",
      "plantations-cd",
      "plantations-hist",
      "plantations-reports",
      "monitoring-areas",
      "areas-veg",
      "areas-cd",
      "areas-hist",
      "latest-obs",
      "plantation-detail",
      "plantation-areas",
      "dashboard-overview",
    ];
    keys.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ["plantations", search, commodityFilter],
    queryFn: () =>
      api.plantations.list({
        search: search || undefined,
        commodity_code: commodityFilter || undefined,
        page_size: 50,
      }),
    enabled: Boolean(user),
  });

  const form = useForm<PlantationFormValues>({
    resolver: zodResolver(plantationSchema),
    defaultValues: {
      name: "",
      code: "",
      commodity_code: "COCONUT",
      province: "",
      regency: "",
      notes: "",
      geojson_text: "",
    },
  });

  const watchedRegency = form.watch("regency");
  const watchedProvince = form.watch("province");

  const saveMutation = useMutation({
    mutationFn: async (values: PlantationFormValues) => {
      let geojson: GeoJSONPolygon | undefined = pickedGeojson || undefined;
      if (!geojson && values.geojson_text && values.geojson_text.trim()) {
        geojson = JSON.parse(values.geojson_text) as GeoJSONPolygon;
      }
      if (!geojson) {
        const hit = await geocodeIndonesiaPlace(`${values.regency}, ${values.province}`);
        if (hit) {
          geojson = makeBlockPolygon(hit.lon, hit.lat);
        }
      }
      if (editingPlantation) {
        return api.plantations.update(editingPlantation.id, {
          name: values.name,
          commodity_code: values.commodity_code,
          province: values.province,
          regency: values.regency,
          notes: values.notes,
          geojson,
        });
      }
      return api.plantations.create({
        name: values.name,
        code: values.code,
        commodity_code: values.commodity_code,
        province: values.province,
        regency: values.regency,
        notes: values.notes,
        geojson,
      });
    },
    onSuccess: (saved) => {
      setModalOpen(false);
      setEditingPlantation(null);
      setPickedGeojson(null);
      setPickedAreaHa(null);
      form.reset();
      invalidateAllPlantationQueries();
      pushToast(
        "success",
        `${editingPlantation ? "Updated" : "Created"} plantation ${saved.code} (${saved.area_hectares.toFixed(1)} ha).`
      );
    },
    onError: (err) => {
      pushToast(
        "error",
        err instanceof ApiError ? err.message : "Invalid GeoJSON or plantation details."
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.plantations.delete(id),
    onSuccess: () => {
      invalidateAllPlantationQueries();
      pushToast("success", "Plantation deleted.");
    },
    onError: (err) => pushToast("error", err instanceof ApiError ? err.message : "Delete failed."),
  });

  const openCreateModal = () => {
    setEditingPlantation(null);
    setPickedGeojson(null);
    setPickedAreaHa(null);
    form.reset({
      name: "",
      code: "",
      commodity_code: "COCONUT",
      province: "",
      regency: "",
      notes: "",
      geojson_text: "",
    });
    setModalOpen(true);
  };

  const openEditModal = (p: Plantation) => {
    setEditingPlantation(p);
    setPickedGeojson(p.geojson || null);
    setPickedAreaHa(p.area_hectares || null);
    form.reset({
      name: p.name,
      code: p.code,
      commodity_code: (p.commodity_code as "COCONUT" | "COFFEE") || "COCONUT",
      province: p.province,
      regency: p.regency,
      notes: p.notes || "",
      geojson_text: p.geojson ? JSON.stringify(p.geojson, null, 2) : "",
    });
    setModalOpen(true);
  };

  const handleGeojsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as GeoJSONPolygon;
      setPickedGeojson(parsed);
      form.setValue("geojson_text", JSON.stringify(parsed, null, 2));
    } catch {
      pushToast("error", "Invalid GeoJSON file.");
    } finally {
      e.target.value = "";
    }
  };

  const canWrite = user?.role !== "VIEWER";
  const canDelete = user?.role === "OWNER" || user?.role === "ADMIN";
  const items = data?.items || [];

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#172334] tracking-tight">
              Plantation Monitoring Registry
            </h1>
            <p className="text-xs text-[#718096]">
              Manage Indonesian Coconut and Coffee plantation polygons, area accounting, and monitoring blocks.
            </p>
          </div>
          {canWrite && (
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              New Plantation
            </Button>
          )}
        </div>

        <Card className="p-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#718096]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by plantation name, code, province, or regency..."
                className="pl-9"
              />
            </div>
            <div className="w-48">
              <Select value={commodityFilter} onChange={(e) => setCommodityFilter(e.target.value)}>
                <option value="">All Commodities</option>
                <option value="COCONUT">Coconut (Cocos nucifera)</option>
                <option value="COFFEE">Coffee (Arabica / Robusta)</option>
              </Select>
            </div>
          </div>
        </Card>

        {error && <ErrorBanner message="Failed to load plantations from backend API." />}

        {isLoading ? (
          <Card className="p-8 text-center text-xs text-[#718096]">Loading plantation registry...</Card>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Trees className="h-8 w-8" />}
            title="No Plantations Found"
            description="Register an Indonesian Coconut or Coffee estate and upload or draw its GeoJSON polygon."
            action={
              canWrite && (
                <Button onClick={openCreateModal}>
                  <Plus className="h-4 w-4" /> Add First Plantation
                </Button>
              )
            }
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-[#E1E6EC] bg-[#F4F6F8] text-left text-[#718096]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Code &amp; Name</th>
                    <th className="px-4 py-3 font-semibold">Commodity</th>
                    <th className="px-4 py-3 font-semibold">Location (Indonesia)</th>
                    <th className="px-4 py-3 font-semibold text-right">Area (ha)</th>
                    <th className="px-4 py-3 font-semibold text-right">Latest NDVI</th>
                    <th className="px-4 py-3 font-semibold text-right">Latest NDMI</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E1E6EC]">
                  {items.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F4F6F8]/60">
                      <td className="px-4 py-3">
                        <Link
                          href={`/plantations/${p.id}`}
                          className="font-semibold text-[#142B45] hover:text-[#21B58A] flex items-center gap-1"
                        >
                          {p.name}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                        <div className="font-mono-data text-[11px] text-[#718096]">{p.code}</div>
                      </td>
                      <td className="px-4 py-3 font-medium">{p.commodity_name || p.commodity_code}</td>
                      <td className="px-4 py-3 text-[#718096]">
                        {p.regency}, {p.province}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data font-semibold">
                        {formatHectares(p.area_hectares)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data font-semibold text-[#187A5A]">
                        {formatNumber(p.latest_ndvi, 3)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-data">
                        {formatNumber(p.latest_ndmi, 3)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge className={getStatusBadgeClasses(p.status)}>{p.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link href={`/plantations/${p.id}`}>
                            <Button variant="outline" size="sm">
                              Inspect
                            </Button>
                          </Link>
                          {canWrite && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openEditModal(p)}
                              title="Edit plantation & location"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canDelete && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                if (window.confirm(`Delete plantation ${p.name}?`)) {
                                  deleteMutation.mutate(p.id);
                                }
                              }}
                              title="Delete plantation"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {/* Create / Edit Plantation Modal */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
            <div className="w-full max-w-2xl rounded-lg border border-[#E1E6EC] bg-white shadow-2xl my-auto">
              <div className="flex items-center justify-between border-b border-[#E1E6EC] px-5 py-3.5">
                <h3 className="text-sm font-semibold text-[#172334]">
                  {editingPlantation
                    ? `Edit Plantation & Location — ${editingPlantation.code}`
                    : "Register New Plantation"}
                </h3>
                <button
                  onClick={() => {
                    setModalOpen(false);
                    setEditingPlantation(null);
                  }}
                  className="text-[#718096] hover:text-[#172334] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form
                onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))}
                className="p-5 space-y-3.5 text-xs max-h-[85vh] overflow-y-auto"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-[#172334]">Plantation Name</label>
                    <Input className="mt-1" placeholder="e.g. Banyuwangi Robusta Estate" {...form.register("name")} />
                  </div>
                  <div>
                    <label className="font-semibold text-[#172334]">Estate Code</label>
                    <Input
                      className="mt-1"
                      placeholder="e.g. JTM-COF-01"
                      disabled={Boolean(editingPlantation)}
                      {...form.register("code")}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-[#172334]">Commodity</label>
                    <Select className="mt-1" {...form.register("commodity_code")}>
                      <option value="COCONUT">Coconut</option>
                      <option value="COFFEE">Coffee</option>
                    </Select>
                  </div>
                  <div>
                    <label className="font-semibold text-[#172334]">Province</label>
                    <Input className="mt-1" placeholder="e.g. Jawa Timur" {...form.register("province")} />
                  </div>
                  <div>
                    <label className="font-semibold text-[#172334]">Regency</label>
                    <Input className="mt-1" placeholder="e.g. Banyuwangi" {...form.register("regency")} />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-[#172334]">
                      Geographic Location &amp; Boundary (EPSG:4326)
                      {pickedAreaHa != null && (
                        <span className="ml-2 font-mono-data text-[#187A5A]">
                          ({pickedAreaHa.toFixed(2)} ha selected)
                        </span>
                      )}
                    </label>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setShowRawGeojson((v) => !v)}
                        className="text-[#718096] hover:text-[#172334] underline cursor-pointer"
                      >
                        {showRawGeojson ? "Hide JSON" : "Edit Raw JSON"}
                      </button>
                      <label className="inline-flex items-center gap-1 text-[#187A5A] font-semibold cursor-pointer hover:underline">
                        <Upload className="h-3.5 w-3.5" />
                        Upload .geojson
                        <input type="file" accept=".geojson,.json" className="hidden" onChange={handleGeojsonFile} />
                      </label>
                    </div>
                  </div>

                  <LocationPickerMap
                    geojsonValue={pickedGeojson}
                    suggestedQuery={[watchedRegency, watchedProvince].filter(Boolean).join(", ")}
                    onChange={(poly, ha) => {
                      setPickedGeojson(poly);
                      setPickedAreaHa(ha);
                      form.setValue("geojson_text", poly ? JSON.stringify(poly, null, 2) : "");
                    }}
                  />

                  {showRawGeojson && (
                    <textarea
                      rows={5}
                      value={form.watch("geojson_text") || ""}
                      onChange={(e) => {
                        form.setValue("geojson_text", e.target.value);
                        try {
                          const parsed = JSON.parse(e.target.value) as GeoJSONPolygon;
                          setPickedGeojson(parsed);
                        } catch {
                          // wait until valid json
                        }
                      }}
                      placeholder="Paste GeoJSON Polygon / Feature / FeatureCollection here..."
                      className="mt-2 w-full rounded-md border border-[#E1E6EC] bg-[#F4F6F8] p-2.5 font-mono-data text-[11px] text-[#172334] focus:border-[#21B58A] focus:bg-white focus:outline-none"
                    />
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setModalOpen(false);
                      setEditingPlantation(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={saveMutation.isPending}>
                    {saveMutation.isPending
                      ? "Saving..."
                      : editingPlantation
                      ? "Save Changes"
                      : "Create Plantation"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        <ToastViewport
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
      </div>
    </AppShell>
  );
}

export default function PlantationsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-[#718096]">Loading plantations...</div>}>
      <PlantationsContent />
    </Suspense>
  );
}
