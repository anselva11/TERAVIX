"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, FileText, Eye } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Select } from "@/components/ui/primitives";
import { ToastViewport, type ToastMessage } from "@/components/ui/toast";
import { api, ApiError, fetchAuthorizedBlobUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatHectares, formatNumber } from "@/lib/utils";
import type { Report } from "@/types/api";

function ReportsContent() {
  const searchParams = useSearchParams();
  const initialPlantationId = searchParams.get("plantation_id") || "";
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [plantationId, setPlantationId] = useState(initialPlantationId);
  const [format, setFormat] = useState<"PDF" | "CSV">("PDF");
  const [dateFrom, setDateFrom] = useState("2026-06-01");
  const [dateTo, setDateTo] = useState("2026-12-18");
  const [title, setTitle] = useState("");
  const [previewReport, setPreviewReport] = useState<Report | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = (type: "success" | "error", text: string) =>
    setToasts((p) => [...p, { id: String(Date.now() + Math.random()), type, text }]);

  const { data: plantationsResp } = useQuery({
    queryKey: ["plantations-reports"],
    queryFn: () => api.plantations.list({ page_size: 50 }),
    enabled: Boolean(user),
  });
  const plantations = plantationsResp?.items || [];
  const selectedPlantation = plantations.find((p) => p.id === plantationId) || plantations[0];

  const { data: reportsResp, isLoading } = useQuery({
    queryKey: ["reports-list"],
    queryFn: api.reports.list,
    enabled: Boolean(user),
  });
  const reports = reportsResp?.items || [];

  const generateMutation = useMutation({
    mutationFn: () => {
      if (!selectedPlantation) throw new Error("Select a plantation first.");
      return api.reports.generate({
        plantation_id: selectedPlantation.id,
        report_format: format,
        date_from: dateFrom,
        date_to: dateTo,
        title: title.trim() || undefined,
      });
    },
    onSuccess: (rep) => {
      setPreviewReport(rep);
      queryClient.invalidateQueries({ queryKey: ["reports-list"] });
      pushToast("success", `Generated ${rep.report_format} report (${(rep.file_size_bytes / 1024).toFixed(1)} KB).`);
    },
    onError: (err) => pushToast("error", err instanceof ApiError ? err.message : "Report generation failed."),
  });

  const handleDownload = async (rep: Report) => {
    try {
      const blobUrl = await fetchAuthorizedBlobUrl(rep.download_url);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `teravix-report-${rep.id}.${rep.report_format.toLowerCase()}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Download failed.");
    }
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#172334] tracking-tight">
            Monitoring Reports &amp; Exports
          </h1>
          <p className="text-xs text-[#718096]">
            Generate audit-ready PDF reports and CSV datasets containing NDVI/NDMI metrics, distribution, and limitations.
          </p>
        </div>

        {/* Report Builder */}
        <Card className="p-4">
          <div className="grid md:grid-cols-6 gap-3 items-end">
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
              <label className="block text-xs font-semibold text-[#172334] mb-1">Format</label>
              <Select value={format} onChange={(e) => setFormat(e.target.value as "PDF" | "CSV")}>
                <option value="PDF">Institutional PDF</option>
                <option value="CSV">CSV Time-Series</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172334] mb-1">From</label>
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172334] mb-1">To</label>
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
            <div>
              <Button
                className="w-full"
                onClick={() => generateMutation.mutate()}
                disabled={generateMutation.isPending || !selectedPlantation || user?.role === "VIEWER"}
              >
                <FileText className="h-3.5 w-3.5" />
                {generateMutation.isPending ? "Generating..." : "Generate"}
              </Button>
            </div>
          </div>
          <div className="mt-3">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional custom report title (e.g., Q4 2026 Coconut Canopy Assessment)"
            />
          </div>
        </Card>

        <div className="grid lg:grid-cols-12 gap-4">
          {/* Generated Report Preview */}
          <Card className="lg:col-span-5">
            <CardHeader
              title="Report Summary Preview"
              subtitle={previewReport ? previewReport.title : "Select or generate a report to inspect"}
              action={
                previewReport && (
                  <Button size="sm" onClick={() => handleDownload(previewReport)}>
                    <Download className="h-3.5 w-3.5" /> Download {previewReport.report_format}
                  </Button>
                )
              }
            />
            <div className="p-4 text-xs space-y-3">
              {previewReport ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded border border-[#E1E6EC] bg-[#F4F6F8] p-2.5">
                      <span className="text-[#718096]">Plantation</span>
                      <p className="font-semibold mt-0.5">{previewReport.plantation_name}</p>
                    </div>
                    <div className="rounded border border-[#E1E6EC] bg-[#F4F6F8] p-2.5">
                      <span className="text-[#718096]">Area Covered</span>
                      <p className="font-mono-data font-semibold mt-0.5">
                        {formatHectares(previewReport.summary_json?.area_hectares)}
                      </p>
                    </div>
                    <div className="rounded border border-[#E1E6EC] bg-[#F4F6F8] p-2.5">
                      <span className="text-[#718096]">Period Mean NDVI</span>
                      <p className="font-mono-data font-semibold mt-0.5 text-[#187A5A]">
                        {formatNumber(previewReport.summary_json?.period_ndvi_mean, 3)}
                      </p>
                    </div>
                    <div className="rounded border border-[#E1E6EC] bg-[#F4F6F8] p-2.5">
                      <span className="text-[#718096]">Period Mean NDMI</span>
                      <p className="font-mono-data font-semibold mt-0.5">
                        {formatNumber(previewReport.summary_json?.period_ndmi_mean, 3)}
                      </p>
                    </div>
                  </div>
                  <div className="rounded border border-[#E1E6EC] p-3 text-[#718096] space-y-1">
                    <p>
                      <strong className="text-[#172334]">Included Sections:</strong> Plantation profile, geographic
                      bounds, observation dates ({previewReport.summary_json?.observations_count ?? 0}), NDVI/NDMI
                      statistics, vegetation distribution, change detection ({previewReport.summary_json?.change_jobs_count ?? 0}),
                      and Sentinel-2 data limitations.
                    </p>
                    <p>
                      <strong className="text-[#172334]">Data Mode:</strong> {previewReport.data_mode}
                    </p>
                  </div>
                </>
              ) : (
                <EmptyState
                  icon={<FileSpreadsheet className="h-7 w-7" />}
                  title="No Report Selected"
                  description="Generate a PDF or CSV report above or click Preview on a historical report."
                />
              )}
            </div>
          </Card>

          {/* Archive Table */}
          <Card className="lg:col-span-7 overflow-hidden">
            <CardHeader title="Generated Reports Archive" subtitle="Stored reports for your organization" />
            <div className="overflow-x-auto">
              {isLoading ? (
                <p className="p-6 text-xs text-center text-[#718096]">Loading reports...</p>
              ) : reports.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No Reports Generated Yet"
                    description="Create your first PDF or CSV monitoring report using the builder above."
                  />
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="border-b border-[#E1E6EC] bg-[#F4F6F8] text-left text-[#718096]">
                    <tr>
                      <th className="px-4 py-2.5">Report Title</th>
                      <th className="px-4 py-2.5">Format</th>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5">Mode</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E1E6EC]">
                    {reports.map((rep) => (
                      <tr key={rep.id} className="hover:bg-[#F4F6F8]/60">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#172334]">{rep.title}</div>
                          <div className="text-[11px] text-[#718096]">{rep.plantation_name}</div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge className="bg-[#142B45]/10 text-[#142B45] border-[#142B45]/20">
                            {rep.report_format}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono-data text-[#718096]">
                          {rep.date_from} → {rep.date_to}
                        </td>
                        <td className="px-4 py-3 font-mono-data">{rep.data_mode}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setPreviewReport(rep)}
                              title="Preview"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleDownload(rep)}
                              title="Download"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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

export default function ReportsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-[#718096]">Loading reports...</div>}>
      <ReportsContent />
    </Suspense>
  );
}
