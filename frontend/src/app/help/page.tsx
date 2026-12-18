"use client";

import React from "react";
import { Satellite, BookOpen, Server, AlertCircle } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardHeader } from "@/components/ui/primitives";

export default function HelpSupportPage() {
  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[#172334] tracking-tight">
            Scientific Methodology &amp; Free-Tier Architecture Guide
          </h1>
          <p className="text-xs text-[#718096]">
            TERAVIX documentation for spectral vegetation indices, cloud masking, and MVP infrastructure limits.
          </p>
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader
              title="Sentinel-2 Spectral Formulas"
              subtitle="Level-2A bottom-of-atmosphere reflectance"
              action={<Satellite className="h-4 w-4 text-[#21B58A]" />}
            />
            <div className="p-4 space-y-3 text-xs text-[#172334] leading-relaxed">
              <div className="rounded border border-[#E1E6EC] bg-[#F4F6F8] p-3">
                <p className="font-semibold">NDVI — Normalized Difference Vegetation Index</p>
                <p className="font-mono-data text-[#187A5A] mt-1">NDVI = (B08 - B04) / (B08 + B04)</p>
                <p className="text-[#718096] mt-1">
                  Uses 10m NIR (B08, 842 nm) and Red (B04, 665 nm) to quantify green canopy density and chlorophyll scattering.
                </p>
              </div>
              <div className="rounded border border-[#E1E6EC] bg-[#F4F6F8] p-3">
                <p className="font-semibold">NDMI — Normalized Difference Moisture Index</p>
                <p className="font-mono-data text-[#142B45] mt-1">NDMI = (B08 - B11) / (B08 + B11)</p>
                <p className="text-[#718096] mt-1">
                  Uses 10m NIR (B08) and 20m SWIR-1 (B11, 1610 nm) to assess canopy water content and moisture stress.
                </p>
              </div>
              <div className="flex items-start gap-2 text-[#718096]">
                <AlertCircle className="h-4 w-4 text-[#E58B45] shrink-0 mt-0.5" />
                <p>
                  <strong>Scientific Caveat:</strong> Spectral indices alone do not identify crop species (e.g. Coconut vs Coffee)
                  and cannot conclusively diagnose agronomic causes of canopy decline without ground verification.
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Free-Tier MVP Limits & Upgrade Path"
              subtitle="Realistic operational boundaries for pilot deployments"
              action={<Server className="h-4 w-4 text-[#142B45]" />}
            />
            <div className="p-4 space-y-2.5 text-xs text-[#172334]">
              <LimitRow
                service="Vercel Free (Frontend)"
                limit="100 GB bandwidth/mo, hobby non-commercial limits; commercial SaaS requires Vercel Pro."
              />
              <LimitRow
                service="Render Free (FastAPI Backend)"
                limit="512 MB RAM, spins down after 15 min inactivity; Rasterio/GDAL workloads benefit from Starter/Standard RAM."
              />
              <LimitRow
                service="Supabase Free (PostGIS + Auth)"
                limit="500 MB PostgreSQL storage, 1 GB file storage, 50,000 MAU; pauses after 7 days inactivity."
              />
              <LimitRow
                service="Sentinel Hub Processing API"
                limit="Processing Units (PU) & request rate quotas; commercial plantation SaaS requires an Enterprise/Commercial Sentinel Hub plan."
              />
            </div>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="REST API & Swagger Documentation"
            subtitle="FastAPI OpenAPI specification"
            action={<BookOpen className="h-4 w-4 text-[#21B58A]" />}
          />
          <div className="p-4 text-xs text-[#718096]">
            Interactive API documentation is available on the FastAPI backend at{" "}
            <span className="font-mono-data text-[#142B45] font-semibold">/docs</span> (Swagger UI) and{" "}
            <span className="font-mono-data text-[#142B45] font-semibold">/redoc</span>.
          </div>
        </Card>
      </div>
    </AppShell>
  );
}

function LimitRow({ service, limit }: { service: string; limit: string }) {
  return (
    <div className="rounded border border-[#E1E6EC] p-2.5">
      <p className="font-semibold text-[#142B45]">{service}</p>
      <p className="text-[#718096] mt-0.5">{limit}</p>
    </div>
  );
}
