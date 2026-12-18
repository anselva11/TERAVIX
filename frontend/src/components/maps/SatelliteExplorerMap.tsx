"use client";

import React, { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import area from "@turf/area";
import { polygon as turfPolygon } from "@turf/helpers";
import type { GeoJSONPolygon } from "@/types/api";

export type ExplorerLayerType =
  | "SATELLITE_RGB"
  | "NDVI"
  | "NDMI"
  | "CLASSIFICATION"
  | "BOUNDARIES"
  | "CHANGE_DETECTION";

interface SatelliteExplorerMapProps {
  areaGeojson?: GeoJSONPolygon | null;
  rasterPreviewUrl?: string | null;
  activeLayer: ExplorerLayerType;
  basemap: "satellite" | "dark";
  drawMode: boolean;
  onPolygonDrawn?: (geojson: GeoJSONPolygon, areaHectares: number) => void;
  focusTrigger?: number;
  flyToLocation?: { lon: number; lat: number; zoom?: number; seq: number } | null;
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
  if (geojson.type === "Feature") {
    walk(geojson.geometry?.coordinates);
  } else if (geojson.type === "FeatureCollection") {
    geojson.features?.forEach((f: { geometry?: { coordinates?: unknown } }) =>
      walk(f.geometry?.coordinates)
    );
  } else {
    walk(geojson.coordinates);
  }
  if (!coords.length) return null;
  const lons = coords.map((c) => c[0]);
  const lats = coords.map((c) => c[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

export function SatelliteExplorerMap({
  areaGeojson,
  rasterPreviewUrl,
  activeLayer,
  basemap,
  drawMode,
  onPolygonDrawn,
  focusTrigger = 0,
  flyToLocation = null,
}: SatelliteExplorerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const drawPointsRef = useRef<number[][]>([]);
  const [cursorCoords, setCursorCoords] = useState<{ lon: number; lat: number }>({
    lon: 115.0,
    lat: -2.0,
  });
  const [zoomLevel, setZoomLevel] = useState<number>(4.5);
  const [draftVertices, setDraftVertices] = useState<number>(0);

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
          dark: {
            type: "raster",
            tiles: ["https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "CARTO Dark",
          },
        },
        layers: [
          {
            id: "base-satellite",
            type: "raster",
            source: "satellite",
            layout: { visibility: "visible" },
          },
          {
            id: "base-dark",
            type: "raster",
            source: "dark",
            layout: { visibility: "none" },
          },
        ],
      },
      center: [115.0, -2.0],
      zoom: 4.5,
    });

    map.addControl(new maplibregl.NavigationControl(), "bottom-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

    map.on("load", () => {
      map.addSource("aoi-polygon", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "aoi-fill",
        type: "fill",
        source: "aoi-polygon",
        paint: {
          "fill-color": "#21B58A",
          "fill-opacity": 0.14,
        },
      });
      map.addLayer({
        id: "aoi-outline",
        type: "line",
        source: "aoi-polygon",
        paint: {
          "line-color": "#21B58A",
          "line-width": 2.5,
        },
      });

      map.addSource("draw-draft", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "draw-draft-fill",
        type: "fill",
        source: "draw-draft",
        paint: { "fill-color": "#E4B84A", "fill-opacity": 0.25 },
      });
      map.addLayer({
        id: "draw-draft-line",
        type: "line",
        source: "draw-draft",
        paint: { "line-color": "#E4B84A", "line-width": 2, "line-dasharray": [2, 2] },
      });
    });

    map.on("mousemove", (e) => {
      setCursorCoords({ lon: e.lngLat.lng, lat: e.lngLat.lat });
    });
    map.on("zoomend", () => {
      setZoomLevel(Number(map.getZoom().toFixed(1)));
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Toggle basemap
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    if (map.getLayer("base-satellite") && map.getLayer("base-dark")) {
      map.setLayoutProperty("base-satellite", "visibility", basemap === "satellite" ? "visible" : "none");
      map.setLayoutProperty("base-dark", "visibility", basemap === "dark" ? "visible" : "none");
    }
  }, [basemap]);

  // Update AOI polygon and zoom to it
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const syncAoi = () => {
      const src = map.getSource("aoi-polygon") as maplibregl.GeoJSONSource | undefined;
      if (!src) return;
      if (!areaGeojson) {
        src.setData({ type: "FeatureCollection", features: [] });
        return;
      }
      const feature: GeoJSON.Feature =
        areaGeojson.type === "Feature"
          ? (areaGeojson as unknown as GeoJSON.Feature)
          : {
              type: "Feature",
              properties: {},
              geometry: areaGeojson as unknown as GeoJSON.Geometry,
            };
      src.setData({ type: "FeatureCollection", features: [feature] });

      const bbox = extractBbox(areaGeojson);
      if (bbox) {
        map.fitBounds(
          [
            [bbox[0], bbox[1]],
            [bbox[2], bbox[3]],
          ],
          { padding: 70, duration: 750, maxZoom: 14.5 }
        );
      }
    };

    if (map.isStyleLoaded()) syncAoi();
    else map.once("load", syncAoi);
  }, [areaGeojson, focusTrigger]);

  // Fly camera to searched Indonesian location
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToLocation) return;
    map.flyTo({
      center: [flyToLocation.lon, flyToLocation.lat],
      zoom: flyToLocation.zoom ?? 12.5,
      duration: 850,
    });
  }, [flyToLocation]);

  // Raster overlay image layer (NDVI / NDMI / Classification)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const syncRaster = () => {
      if (map.getLayer("raster-overlay-layer")) {
        map.removeLayer("raster-overlay-layer");
      }
      if (map.getSource("raster-overlay")) {
        map.removeSource("raster-overlay");
      }

      const showOverlay =
        rasterPreviewUrl &&
        areaGeojson &&
        ["NDVI", "NDMI", "CLASSIFICATION", "CHANGE_DETECTION"].includes(activeLayer);

      if (!showOverlay || !rasterPreviewUrl || !areaGeojson) return;
      const bbox = extractBbox(areaGeojson);
      if (!bbox) return;

      const [minLon, minLat, maxLon, maxLat] = bbox;
      map.addSource("raster-overlay", {
        type: "image",
        url: rasterPreviewUrl,
        coordinates: [
          [minLon, maxLat],
          [maxLon, maxLat],
          [maxLon, minLat],
          [minLon, minLat],
        ],
      });

      const beforeLayer = map.getLayer("aoi-outline") ? "aoi-outline" : undefined;
      map.addLayer(
        {
          id: "raster-overlay-layer",
          type: "raster",
          source: "raster-overlay",
          paint: { "raster-opacity": 0.86 },
        },
        beforeLayer
      );
    };

    if (map.isStyleLoaded()) syncRaster();
    else map.once("load", syncRaster);
  }, [rasterPreviewUrl, areaGeojson, activeLayer]);

  // Interactive polygon drawing mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = drawMode ? "crosshair" : "";

    if (!drawMode) {
      drawPointsRef.current = [];
      setDraftVertices(0);
      const draftSrc = map.getSource("draw-draft") as maplibregl.GeoJSONSource | undefined;
      draftSrc?.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    const updateDraft = (pts: number[][]) => {
      const draftSrc = map.getSource("draw-draft") as maplibregl.GeoJSONSource | undefined;
      if (!draftSrc) return;
      if (pts.length === 0) {
        draftSrc.setData({ type: "FeatureCollection", features: [] });
        return;
      }
      const features: GeoJSON.Feature[] = pts.map((pt) => ({
        type: "Feature",
        properties: {},
        geometry: { type: "Point", coordinates: pt },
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
      draftSrc.setData({ type: "FeatureCollection", features });
    };

    const handleClick = (e: maplibregl.MapMouseEvent) => {
      const pt = [Number(e.lngLat.lng.toFixed(6)), Number(e.lngLat.lat.toFixed(6))];
      const next = [...drawPointsRef.current, pt];
      drawPointsRef.current = next;
      setDraftVertices(next.length);
      updateDraft(next);
    };

    const finishDrawing = () => {
      const pts = drawPointsRef.current;
      if (pts.length < 3) return;
      const closedRing = [...pts, pts[0]];
      const poly: GeoJSONPolygon = {
        type: "Polygon",
        coordinates: [closedRing],
      };
      const areaHa = Number((area(turfPolygon([closedRing])) / 10_000).toFixed(2));
      drawPointsRef.current = [];
      setDraftVertices(0);
      updateDraft([]);
      onPolygonDrawn?.(poly, areaHa);
    };

    map.on("click", handleClick);
    map.on("dblclick", finishDrawing);
    return () => {
      map.off("click", handleClick);
      map.off("dblclick", finishDrawing);
    };
  }, [drawMode, onPolygonDrawn]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />

      {drawMode && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-3 rounded-md border border-[#E4B84A]/60 bg-[#0B1424]/95 px-3.5 py-2 text-xs text-white shadow-lg">
          <span className="h-2 w-2 rounded-full bg-[#E4B84A] animate-pulse" />
          <span>
            Drawing Polygon ({draftVertices} vertices) — Click map to add points, double-click to finish.
          </span>
          {draftVertices >= 3 && (
            <button
              type="button"
              onClick={() => {
                const pts = drawPointsRef.current;
                const closedRing = [...pts, pts[0]];
                const poly: GeoJSONPolygon = { type: "Polygon", coordinates: [closedRing] };
                const areaHa = Number((area(turfPolygon([closedRing])) / 10_000).toFixed(2));
                drawPointsRef.current = [];
                setDraftVertices(0);
                const draftSrc = mapRef.current?.getSource("draw-draft") as
                  | maplibregl.GeoJSONSource
                  | undefined;
                draftSrc?.setData({ type: "FeatureCollection", features: [] });
                onPolygonDrawn?.(poly, areaHa);
              }}
              className="rounded bg-[#21B58A] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#187A5A] cursor-pointer"
            >
              Finish ({draftVertices})
            </button>
          )}
        </div>
      )}

      {/* Bottom coordinate & zoom status bar inspired by Planet Insights Platform */}
      <div className="pointer-events-none absolute bottom-2 right-12 z-10 flex items-center gap-3 rounded bg-[#0B1424]/85 px-2.5 py-1 text-[11px] font-mono-data text-slate-200 border border-[#142B45]">
        <span>
          {cursorCoords.lat.toFixed(5)}°, {cursorCoords.lon.toFixed(5)}°
        </span>
        <span className="text-slate-400">|</span>
        <span>Z {zoomLevel}</span>
      </div>
    </div>
  );
}
