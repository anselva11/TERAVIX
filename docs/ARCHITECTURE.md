# TERAVIX — Architecture Documentation

## 1. High-Level System Architecture

```text
+-----------------------------------+        REST / JSON + JWT        +-----------------------------------+
|  Frontend (Next.js App Router)    | ------------------------------> |  Backend (Python 3.12+ / FastAPI) |
|  React 19 · TypeScript · Tailwind |                                 |  Pydantic v2 · SQLAlchemy · Geo   |
|  MapLibre GL JS · Recharts        | <------------------------------ |  Rasterio · NumPy · Shapely       |
+-----------------------------------+                                 +-----------------+-----------------+
                                                                                        |
                   +--------------------------------------------------------------------+
                   |                                |                                   |
                   v                                v                                   v
      +-------------------------+      +-------------------------+         +-------------------------+
      | Supabase PostgreSQL     |      | Sentinel Hub API        |         | Object Storage          |
      | + PostGIS (SRID 4326)   |      | OAuth2 · Catalog STAC   |         | GeoTIFF Rasters         |
      | + RLS Multi-Tenant      |      | Processing & Statistics |         | PNG Previews & PDF/CSV  |
      +-------------------------+      +-------------------------+         +-------------------------+
```

## 2. Security & Multi-Tenant Isolation

- **Credential Boundary**: `SENTINEL_HUB_CLIENT_ID`, `SENTINEL_HUB_CLIENT_SECRET`, and `SUPABASE_SERVICE_ROLE_KEY` reside exclusively on the FastAPI backend. The frontend only holds `NEXT_PUBLIC_API_URL` and optional public Supabase keys.
- **Role-Based Access Control (RBAC)**:
  - `OWNER`: Full organization control, billing/workspace updates, user provisioning, delete operations.
  - `ADMIN`: Manage team members, projects, plantations, and monitoring operations.
  - `ANALYST`: Create/edit plantations and polygons, run Sentinel-2 processing, NDVI/NDMI analysis, change detection, and generate reports.
  - `VIEWER`: Read-only access to dashboards, maps, historical metrics, and reports.
- **PostgreSQL Row Level Security (RLS)**: `database/rls_policies.sql` enforces tenant isolation via `private.current_org_id()` using `TO authenticated` and `(select auth.uid())`, preventing cross-tenant access even at the SQL layer.

## 3. Geospatial & Satellite Processing Pipeline

1. **Polygon Validation (`app/geospatial/geometry.py`)**: Normalizes GeoJSON (`Polygon`, `MultiPolygon`, `Feature`, `FeatureCollection`) into `MultiPolygon` (SRID 4326), validates ring topology, rejects out-of-bounds WGS84 coordinates, and computes exact ellipsoidal hectares using `pyproj.Geod(ellps="WGS84")`.
2. **Imagery Acquisition (`app/integrations/sentinel_hub.py`)**: Authenticates via OAuth2 `client_credentials`, queries Sentinel-2 L2A scenes via STAC Catalog API, and retrieves 5-band `FLOAT32` GeoTIFFs (`B04`, `B08`, `B11`, `SCL`, `dataMask`) via Processing API.
3. **Raster Engine (`app/geospatial/raster_engine.py`)**: Applies Sen2Cor `SCL` cloud/shadow/cirrus masking (`0, 1, 3, 8, 9, 10`), division-by-zero protection, computes `NDVI = (B08 - B04)/(B08 + B04)` and `NDMI = (B08 - B11)/(B08 + B11)`, classifies vegetation into 4 configurable density classes, and renders georeferenced GeoTIFF + RGBA PNG map overlays.
4. **Demo Mode Isolation**: When Sentinel Hub credentials are absent and `ALLOW_DEMO_MODE=true`, an isolated `DemoSatelliteProvider` generates synthetic multi-band rasters tagged `data_mode="DEMO"` and `data_quality="DEMO_SYNTHETIC"`. When `ALLOW_DEMO_MODE=false`, endpoints explicitly return HTTP `503`.
