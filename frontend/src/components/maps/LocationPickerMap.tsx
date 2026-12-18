"use client";

import React, { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import area from "@turf/area";
import { polygon as turfPolygon } from "@turf/helpers";
import { Search, PenTool, Square, RotateCcw, MapPin } from "lucide-react";
import type { GeoJSONPolygon } from "@/types/api";
import { geocodeIndonesiaPlace, makeBlockPolygon, polygonAreaHa } from "@/lib/indonesia-geocode";

interface LocationPickerMapProps {
  geojsonValue: GeoJSONPolygon | null;
  suggestedQuery?: string;
  onChange: (geojson: GeoJSONPolygon | null, areaHectares: number | null) => void;
}

function extractBbox(geojson: GeoJSONPolygon): [number, number, number, number] | null {
  const coords: number[][] = [];
  const walk = (node: unknown) => {
    if (!Array.isArray(node)) return;
    if (node.length >= 2 && typeof node[0] === "number" && typeof node[1] === "number") {
      coords.push([node[0], node[1]]);
    } else {
      node.forEach(walk);
    }
  };
  if (geojson.type === "Feature") walk(geojson.geometry?.coordinates);
  else if (geojson.type === "FeatureCollection") {
    geojson.features?.forEach((f: { geometry?: { coordinates?: unknown } }) =>
      walk(f.geometry?.coordinates)
    );
  } else walk(geojson.coordinates);
  if (!coords.length) return null;
  const lons = coords.map((c) => c[0]);
  const lats = coords.map((c) => c[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

export function LocationPickerMap({
  geojsonValue,
  suggestedQuery,
  onChange,
}: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const drawPtsRef = useRef<number[][]>([]);

  const [mode, setMode] = useState<"pin" | "draw">("pin");
  const [searchText, setSearchText] = useState("");
  const [latInput, setLatInput] = useState("");
  const [lonInput, setLonInput] = useState("");
  const [searching, setSearching] = useState(false);
  const [statusNote, setStatusNote] = useState(
    "Click on the map to place a plantation block, or switch to Draw Polygon."
  );
  const [vertexCount, setVertexCount] = useState(0);

  // Initialize MapLibre
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          satellite: {
            type: "raster",
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
            attribution: "Esri World Imagery",
          },
        },
        layers: [{ id: "sat", type: "raster", source: "satellite" }],
      },
      center: [115.0, -2.0],
      zoom: 4.1,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

    map.on("load", () => {
      map.addSource("picker-poly", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "picker-poly-fill",
        type: "fill",
        source: "picker-poly",
        paint: { "fill-color": "#21B58A", "fill-opacity": 0.28 },
      });
      map.addLayer({
        id: "picker-poly-line",
        type: "line",
        source: "picker-poly",
        paint: { "line-color": "#21B58A", "line-width": 2.5 },
      });

      map.addSource("picker-draft", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "picker-draft-fill",
        type: "fill",
        source: "picker-draft",
        paint: { "fill-color": "#E4B84A", "fill-opacity": 0.25 },
      });
      map.addLayer({
        id: "picker-draft-line",
        type: "line",
        source: "picker-draft",
        paint: { "line-color": "#E4B84A", "line-width": 2, "line-dasharray": [2, 2] },
      });
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Sync incoming geojsonValue to map preview
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const sync = () => {
      const src = map.getSource("picker-poly") as maplibregl.GeoJSONSource | undefined;
      if (!src) return;
      if (!geojsonValue) {
        src.setData({ type: "FeatureCollection", features: [] });
        return;
      }
      const feature: GeoJSON.Feature =
        geojsonValue.type === "Feature"
          ? (geojsonValue as unknown as GeoJSON.Feature)
          : {
              type: "Feature",
              properties: {},
              geometry: geojsonValue as unknown as GeoJSON.Geometry,
            };
      src.setData({ type: "FeatureCollection", features: [feature] });
      const bbox = extractBbox(geojsonValue);
      if (bbox) {
        map.fitBounds(
          [
            [bbox[0], bbox[1]],
            [bbox[2], bbox[3]],
          ],
          { padding: 45, duration: 600, maxZoom: 13.5 }
        );
      }
    };

    if (map.isStyleLoaded()) sync();
    else map.once("load", sync);
  }, [geojsonValue]);

  // Handle click interactions (Pin 1-click block vs multi-vertex Draw)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = "crosshair";

    const updateDraft = (pts: number[][]) => {
      const src = map.getSource("picker-draft") as maplibregl.GeoJSONSource | undefined;
      if (!src) return;
      if (!pts.length) {
        src.setData({ type: "FeatureCollection", features: [] });
        return;
      }
      const features: GeoJSON.Feature[] = pts.map((p) => ({
        type: "Feature",
        properties: {},
        geometry: { type: "Point", coordinates: p },
      }));
      if (pts.length >= 2) {
        features.push({
          type: "Feature",
          properties: {},
          geometry: {
            type: pts.length >= 3 ? "Polygon" : "LineString",
            coordinates: pts.length >= 3 ? [[...pts, pts[0]]] : pts,
          } as GeoJSON.Geometry,
        });
      }
      src.setData({ type: "FeatureCollection", features });
    };

    const handleClick = (e: maplibregl.MapMouseEvent) => {
      const lon = Number(e.lngLat.lng.toFixed(6));
      const lat = Number(e.lngLat.lat.toFixed(6));
      setLatInput(String(lat));
      setLonInput(String(lon));

      if (mode === "pin") {
        const poly = makeBlockPolygon(lon, lat);
        const ha = polygonAreaHa(poly);
        onChange(poly, ha);
        setStatusNote(`Block placed at ${lat.toFixed(4)}°, ${lon.toFixed(4)}° (${ha} ha).`);
      } else {
        const next = [...drawPtsRef.current, [lon, lat]];
        drawPtsRef.current = next;
        setVertexCount(next.length);
        updateDraft(next);
      }
    };

    const finishDraw = () => {
      if (mode !== "draw" || drawPtsRef.current.length < 3) return;
      const ring = [...drawPtsRef.current, drawPtsRef.current[0]];
      const poly: GeoJSONPolygon = { type: "Polygon", coordinates: [ring] };
      const ha = Number((area(turfPolygon([ring])) / 10_000).toFixed(2));
      drawPtsRef.current = [];
      setVertexCount(0);
      updateDraft([]);
      onChange(poly, ha);
      setStatusNote(`Custom polygon created (${ha} ha).`);
    };

    map.on("click", handleClick);
    map.on("dblclick", finishDraw);
    return () => {
      map.off("click", handleClick);
      map.off("dblclick", finishDraw);
    };
  }, [mode, onChange]);

  const handleGeocodeSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? searchText).trim();
    if (!q) return;
    setSearching(true);
    setStatusNote(`Searching "${q}" in Indonesia...`);
    try {
      const hit = await geocodeIndonesiaPlace(q);
      if (hit) {
        setLatInput(String(hit.lat));
        setLonInput(String(hit.lon));
        mapRef.current?.flyTo({ center: [hit.lon, hit.lat], zoom: 12, duration: 800 });
        const poly = makeBlockPolygon(hit.lon, hit.lat);
        const ha = polygonAreaHa(poly);
        onChange(poly, ha);
        setStatusNote(`Located: ${hit.label} (${ha} ha)`);
      } else {
        setStatusNote(`Location "${q}" not found. Click directly on the map or enter Lat/Lon.`);
      }
    } finally {
      setSearching(false);
    }
  };

  const applyManualCoords = () => {
    const lat = Number(latInput);
    const lon = Number(lonInput);
    if (
      Number.isNaN(lat) ||
      Number.isNaN(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      setStatusNote("Enter valid WGS84 coordinates (Latitude -90..90, Longitude -180..180).");
      return;
    }
    mapRef.current?.flyTo({ center: [lon, lat], zoom: 12.5, duration: 750 });
    const poly = makeBlockPolygon(lon, lat);
    const ha = polygonAreaHa(poly);
    onChange(poly, ha);
    setStatusNote(`Block placed at ${lat.toFixed(4)}°, ${lon.toFixed(4)}° (${ha} ha).`);
  };

  return (
    <div className="space-y-2 rounded-md border border-[#E1E6EC] bg-[#F4F6F8] p-2.5">
      {/* Search + Coordinate Bar */}
      <div className="flex flex-wrap gap-1.5">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[#718096]" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleGeocodeSearch();
              }
            }}
            placeholder="Search Indonesian city/regency (e.g. Banyuwangi, Gayo)..."
            className="h-8 w-full rounded border border-[#E1E6EC] bg-white pl-7 pr-2 text-xs text-[#172334] focus:border-[#21B58A] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleGeocodeSearch()}
          disabled={searching}
          className="h-8 rounded bg-[#142B45] px-2.5 text-xs font-semibold text-white hover:bg-[#0B1424] cursor-pointer"
        >
          {searching ? "..." : "Find"}
        </button>
        {suggestedQuery && suggestedQuery.trim().length > 2 && (
          <button
            type="button"
            onClick={() => {
              setSearchText(suggestedQuery);
              void handleGeocodeSearch(suggestedQuery);
            }}
            className="h-8 rounded border border-[#21B58A]/50 bg-white px-2.5 text-[11px] font-semibold text-[#187A5A] hover:bg-[#21B58A]/10 cursor-pointer flex items-center gap-1"
            title="Locate the Regency & Province entered above"
          >
            <MapPin className="h-3 w-3" />
            Use Regency/Province
          </button>
        )}
      </div>

      {/* Lat/Lon Direct Input + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            step="any"
            value={latInput}
            onChange={(e) => setLatInput(e.target.value)}
            placeholder="Lat (e.g. -8.21)"
            className="h-7 w-28 rounded border border-[#E1E6EC] bg-white px-2 font-mono-data text-[11px]"
          />
          <input
            type="number"
            step="any"
            value={lonInput}
            onChange={(e) => setLonInput(e.target.value)}
            placeholder="Lon (e.g. 114.36)"
            className="h-7 w-28 rounded border border-[#E1E6EC] bg-white px-2 font-mono-data text-[11px]"
          />
          <button
            type="button"
            onClick={applyManualCoords}
            className="h-7 rounded border border-[#E1E6EC] bg-white px-2 text-[11px] font-semibold text-[#172334] hover:bg-slate-100 cursor-pointer"
          >
            Set Pin
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setMode("pin");
              drawPtsRef.current = [];
              setVertexCount(0);
            }}
            className={`h-7 rounded px-2 text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
              mode === "pin" ? "bg-[#21B58A] text-white" : "bg-white border border-[#E1E6EC] text-[#172334]"
            }`}
          >
            <Square className="h-3 w-3" /> 1-Click Block
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("draw");
              setStatusNote("Click map corners to draw polygon; double-click to finish.");
            }}
            className={`h-7 rounded px-2 text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
              mode === "draw" ? "bg-[#21B58A] text-white" : "bg-white border border-[#E1E6EC] text-[#172334]"
            }`}
          >
            <PenTool className="h-3 w-3" /> Draw ({vertexCount})
          </button>
          <button
            type="button"
            onClick={() => {
              drawPtsRef.current = [];
              setVertexCount(0);
              onChange(null, null);
              setStatusNote("Polygon cleared. Click map to set new plantation location.");
            }}
            className="h-7 rounded border border-[#E1E6EC] bg-white px-2 text-[11px] text-[#718096] hover:text-[#D9534F] cursor-pointer"
            title="Clear polygon"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Interactive MapLibre Canvas */}
      <div className="relative h-56 w-full overflow-hidden rounded border border-[#E1E6EC] bg-[#0B1424]">
        <div ref={containerRef} className="h-full w-full" />
        {mode === "draw" && vertexCount >= 3 && (
          <button
            type="button"
            onClick={() => {
              const ring = [...drawPtsRef.current, drawPtsRef.current[0]];
              const poly: GeoJSONPolygon = { type: "Polygon", coordinates: [ring] };
              const ha = Number((area(turfPolygon([ring])) / 10_000).toFixed(2));
              drawPtsRef.current = [];
              setVertexCount(0);
              const draftSrc = mapRef.current?.getSource("picker-draft") as
                | maplibregl.GeoJSONSource
                | undefined;
              draftSrc?.setData({ type: "FeatureCollection", features: [] });
              onChange(poly, ha);
              setStatusNote(`Custom polygon created (${ha} ha).`);
            }}
            className="absolute top-2 right-2 z-10 rounded bg-[#21B58A] px-2.5 py-1 text-[11px] font-semibold text-white shadow cursor-pointer"
          >
            Finish Polygon ({vertexCount})
          </button>
        )}
      </div>

      <p className="text-[11px] text-[#718096]">{statusNote}</p>
    </div>
  );
}
