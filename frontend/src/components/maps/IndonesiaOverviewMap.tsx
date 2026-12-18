"use client";

import React, { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import type { DashboardOverview } from "@/types/api";
import { getStatusColor } from "@/lib/utils";

type MarkerItem = DashboardOverview["plantation_markers"][number];

const DARK_GIS_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "&copy; OpenStreetMap &copy; CARTO",
    },
    satellite: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      attribution: "Esri World Imagery",
    },
  },
  layers: [
    {
      id: "dark-base",
      type: "raster",
      source: "osm",
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

export function IndonesiaOverviewMap({
  markers,
  onSelectPlantation,
  basemap = "dark",
}: {
  markers: MarkerItem[];
  onSelectPlantation?: (id: string) => void;
  basemap?: "dark" | "satellite";
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapMarkersRef = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: DARK_GIS_STYLE,
      center: [115.0, -2.0], // Indonesia Archipelago Center
      zoom: 4.1,
    });
    map.addControl(new maplibregl.NavigationControl(), "bottom-right");

    map.on("load", () => {
      map.addSource("plantation-polygons", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "plantation-fill",
        type: "fill",
        source: "plantation-polygons",
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": 0.35,
        },
      });
      map.addLayer({
        id: "plantation-outline",
        type: "line",
        source: "plantation-polygons",
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2,
        },
      });
    });

    mapRef.current = map;

    return () => {
      mapMarkersRef.current.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyData = () => {
      if (map.getLayer("dark-base")) {
        map.removeLayer("dark-base");
      }
      if (map.getLayer("sat-base")) {
        map.removeLayer("sat-base");
      }
      const beforeId = map.getLayer("plantation-fill") ? "plantation-fill" : undefined;
      map.addLayer(
        {
          id: basemap === "satellite" ? "sat-base" : "dark-base",
          type: "raster",
          source: basemap === "satellite" ? "satellite" : "osm",
        },
        beforeId
      );

      const features: GeoJSON.Feature[] = markers
        .filter((m) => Boolean(m.geojson))
        .map((m) => ({
          type: "Feature" as const,
          properties: {
            id: m.id,
            name: m.name,
            color: getStatusColor(m.status),
          },
          geometry: m.geojson as unknown as GeoJSON.Geometry,
        }));

      const src = map.getSource("plantation-polygons") as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData({ type: "FeatureCollection", features });
      }

      mapMarkersRef.current.forEach((mk) => mk.remove());
      mapMarkersRef.current = [];

      markers.forEach((m) => {
        if (m.centroid_lon == null || m.centroid_lat == null) return;
        const el = document.createElement("div");
        el.className = "cursor-pointer rounded-full border-2 border-white shadow-md";
        el.style.width = "14px";
        el.style.height = "14px";
        el.style.backgroundColor = getStatusColor(m.status);

        const popupHtml = `
          <div style="font-family:Inter,sans-serif;min-width:185px;color:#172334;">
            <div style="font-size:11px;font-weight:700;color:#142B45;">${m.code} · ${m.commodity_code}</div>
            <div style="font-size:13px;font-weight:700;margin-top:2px;">${m.name}</div>
            <div style="font-size:11px;color:#718096;">${m.regency}, ${m.province}</div>
            <div style="margin-top:6px;display:flex;justify-content:space-between;font-size:11px;border-top:1px solid #E1E6EC;padding-top:4px;">
              <span>Area: <b>${m.area_hectares.toFixed(1)} ha</b></span>
              <span>NDVI: <b>${m.latest_ndvi != null ? m.latest_ndvi.toFixed(2) : "—"}</b></span>
            </div>
          </div>
        `;
        const popup = new maplibregl.Popup({ offset: 12 }).setHTML(popupHtml);
        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([m.centroid_lon, m.centroid_lat])
          .setPopup(popup)
          .addTo(map);

        el.addEventListener("click", () => {
          onSelectPlantation?.(m.id);
        });
        mapMarkersRef.current.push(marker);
      });
    };

    if (map.isStyleLoaded()) {
      applyData();
    } else {
      map.once("load", applyData);
    }
  }, [markers, basemap, onSelectPlantation]);

  return <div ref={containerRef} className="h-full w-full min-h-[360px] rounded-b-lg" />;
}
