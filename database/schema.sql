-- =============================================================================
-- TERAVIX — Enterprise Vegetation & Plantation Monitoring Platform
-- PostgreSQL 15+ / PostGIS Schema (Supabase Compatible)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis";

CREATE SCHEMA IF NOT EXISTS private;

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. organizations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    industry TEXT NOT NULL DEFAULT 'Plantation & Agriculture',
    country TEXT NOT NULL DEFAULT 'Indonesia',
    subscription_tier TEXT NOT NULL DEFAULT 'MVP_FREE',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. users
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    auth_user_id UUID UNIQUE, -- Maps to Supabase auth.users.id
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT, -- Used for local JWT auth when Supabase Auth is not active
    role TEXT NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'ANALYST', 'VIEWER')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_org_id ON public.users(organization_id);
CREATE INDEX IF NOT EXISTS idx_users_auth_user_id ON public.users(auth_user_id);

-- -----------------------------------------------------------------------------
-- 3. commodities (Initial focus: Coconut & Coffee)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.commodities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    scientific_name TEXT NOT NULL,
    description TEXT NOT NULL,
    optimal_ndvi_min DOUBLE PRECISION NOT NULL DEFAULT 0.55,
    optimal_ndvi_max DOUBLE PRECISION NOT NULL DEFAULT 0.85,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 4. monitoring_projects
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monitoring_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    region TEXT NOT NULL DEFAULT 'Indonesia',
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'ARCHIVED')),
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_projects_org_id ON public.monitoring_projects(organization_id);

-- -----------------------------------------------------------------------------
-- 5. plantations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plantations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    project_id UUID REFERENCES public.monitoring_projects(id) ON DELETE SET NULL,
    commodity_id UUID NOT NULL REFERENCES public.commodities(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    province TEXT NOT NULL,
    regency TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT 'Indonesia',
    centroid geometry(Point, 4326),
    boundary geometry(MultiPolygon, 4326),
    area_hectares DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    status TEXT NOT NULL DEFAULT 'HEALTHY' CHECK (status IN ('HEALTHY', 'MODERATE', 'WARNING', 'CRITICAL')),
    notes TEXT,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, code)
);

CREATE INDEX IF NOT EXISTS idx_plantations_org_id ON public.plantations(organization_id);
CREATE INDEX IF NOT EXISTS idx_plantations_project_id ON public.plantations(project_id);
CREATE INDEX IF NOT EXISTS idx_plantations_commodity_id ON public.plantations(commodity_id);
CREATE INDEX IF NOT EXISTS idx_plantations_boundary_gist ON public.plantations USING GIST (boundary);
CREATE INDEX IF NOT EXISTS idx_plantations_centroid_gist ON public.plantations USING GIST (centroid);

-- -----------------------------------------------------------------------------
-- 6. monitoring_areas
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monitoring_areas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    plantation_id UUID NOT NULL REFERENCES public.plantations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    block_code TEXT,
    geometry geometry(MultiPolygon, 4326) NOT NULL,
    area_hectares DOUBLE PRECISION NOT NULL,
    geojson_raw JSONB NOT NULL,
    thresholds_json JSONB NOT NULL DEFAULT '{"high_min": 0.60, "moderate_min": 0.40, "low_min": 0.20}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_monitoring_areas_org_id ON public.monitoring_areas(organization_id);
CREATE INDEX IF NOT EXISTS idx_monitoring_areas_plantation_id ON public.monitoring_areas(plantation_id);
CREATE INDEX IF NOT EXISTS idx_monitoring_areas_geom_gist ON public.monitoring_areas USING GIST (geometry);

-- -----------------------------------------------------------------------------
-- 7. satellite_scenes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.satellite_scenes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    provider TEXT NOT NULL DEFAULT 'SENTINEL_HUB',
    collection TEXT NOT NULL DEFAULT 'sentinel-2-l2a',
    scene_id TEXT NOT NULL,
    acquisition_date TIMESTAMPTZ NOT NULL,
    cloud_cover_pct DOUBLE PRECISION NOT NULL,
    footprint geometry(MultiPolygon, 4326),
    bbox_json JSONB NOT NULL,
    data_mode TEXT NOT NULL DEFAULT 'LIVE' CHECK (data_mode IN ('LIVE', 'DEMO')),
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, scene_id)
);

CREATE INDEX IF NOT EXISTS idx_satellite_scenes_org_date ON public.satellite_scenes(organization_id, acquisition_date DESC);
CREATE INDEX IF NOT EXISTS idx_satellite_scenes_footprint_gist ON public.satellite_scenes USING GIST (footprint);

-- -----------------------------------------------------------------------------
-- 8. satellite_assets
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.satellite_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    scene_id UUID NOT NULL REFERENCES public.satellite_scenes(id) ON DELETE CASCADE,
    area_id UUID REFERENCES public.monitoring_areas(id) ON DELETE SET NULL,
    asset_type TEXT NOT NULL CHECK (asset_type IN ('RGB', 'NDVI_GEOTIFF', 'NDMI_GEOTIFF', 'NDVI_PREVIEW', 'NDMI_PREVIEW', 'CLASSIFICATION')),
    storage_backend TEXT NOT NULL DEFAULT 'LOCAL' CHECK (storage_backend IN ('LOCAL', 'SUPABASE_STORAGE', 'S3')),
    storage_path TEXT NOT NULL,
    content_type TEXT NOT NULL DEFAULT 'image/tiff',
    file_size_bytes BIGINT NOT NULL DEFAULT 0,
    data_mode TEXT NOT NULL DEFAULT 'LIVE' CHECK (data_mode IN ('LIVE', 'DEMO')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_satellite_assets_org_id ON public.satellite_assets(organization_id);
CREATE INDEX IF NOT EXISTS idx_satellite_assets_scene_id ON public.satellite_assets(scene_id);

-- -----------------------------------------------------------------------------
-- 9. vegetation_indices
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vegetation_indices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    formula TEXT NOT NULL,
    description TEXT NOT NULL,
    value_min DOUBLE PRECISION NOT NULL DEFAULT -1.0,
    value_max DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 10. vegetation_observations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vegetation_observations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    plantation_id UUID NOT NULL REFERENCES public.plantations(id) ON DELETE CASCADE,
    area_id UUID NOT NULL REFERENCES public.monitoring_areas(id) ON DELETE CASCADE,
    scene_id UUID REFERENCES public.satellite_scenes(id) ON DELETE SET NULL,
    index_id UUID REFERENCES public.vegetation_indices(id) ON DELETE SET NULL,
    observation_date DATE NOT NULL,
    source TEXT NOT NULL DEFAULT 'Sentinel-2 L2A',
    processing_version TEXT NOT NULL DEFAULT 'teravix-geo-1.0.0',
    data_mode TEXT NOT NULL DEFAULT 'LIVE' CHECK (data_mode IN ('LIVE', 'DEMO')),
    data_quality TEXT NOT NULL DEFAULT 'GOOD' CHECK (data_quality IN ('HIGH', 'GOOD', 'MODERATE', 'LOW_CLOUD_AFFECTED', 'DEMO_SYNTHETIC')),
    cloud_cover_pct DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    valid_pixel_pct DOUBLE PRECISION NOT NULL DEFAULT 100.0,
    ndvi_mean DOUBLE PRECISION,
    ndvi_min DOUBLE PRECISION,
    ndvi_max DOUBLE PRECISION,
    ndvi_std DOUBLE PRECISION,
    ndmi_mean DOUBLE PRECISION,
    ndmi_min DOUBLE PRECISION,
    ndmi_max DOUBLE PRECISION,
    high_veg_ha DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    moderate_veg_ha DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    low_veg_ha DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    non_veg_ha DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    thresholds_json JSONB NOT NULL DEFAULT '{"high_min": 0.60, "moderate_min": 0.40, "low_min": 0.20}'::jsonb,
    raster_asset_id UUID REFERENCES public.satellite_assets(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_veg_obs_org_date ON public.vegetation_observations(organization_id, observation_date DESC);
CREATE INDEX IF NOT EXISTS idx_veg_obs_area_date ON public.vegetation_observations(area_id, observation_date DESC);
CREATE INDEX IF NOT EXISTS idx_veg_obs_plantation ON public.vegetation_observations(plantation_id, observation_date DESC);

-- -----------------------------------------------------------------------------
-- 11. change_detection_jobs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.change_detection_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    plantation_id UUID NOT NULL REFERENCES public.plantations(id) ON DELETE CASCADE,
    area_id UUID NOT NULL REFERENCES public.monitoring_areas(id) ON DELETE CASCADE,
    baseline_observation_id UUID REFERENCES public.vegetation_observations(id) ON DELETE SET NULL,
    comparison_observation_id UUID REFERENCES public.vegetation_observations(id) ON DELETE SET NULL,
    baseline_date DATE NOT NULL,
    comparison_date DATE NOT NULL,
    decline_threshold DOUBLE PRECISION NOT NULL DEFAULT -0.10,
    improvement_threshold DOUBLE PRECISION NOT NULL DEFAULT 0.10,
    status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED')),
    data_mode TEXT NOT NULL DEFAULT 'LIVE' CHECK (data_mode IN ('LIVE', 'DEMO')),
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cd_jobs_org_id ON public.change_detection_jobs(organization_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 12. change_detection_results
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.change_detection_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    job_id UUID NOT NULL UNIQUE REFERENCES public.change_detection_jobs(id) ON DELETE CASCADE,
    baseline_ndvi_mean DOUBLE PRECISION NOT NULL,
    comparison_ndvi_mean DOUBLE PRECISION NOT NULL,
    ndvi_delta_mean DOUBLE PRECISION NOT NULL,
    percentage_change DOUBLE PRECISION NOT NULL,
    improved_area_ha DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    stable_area_ha DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    declined_area_ha DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    change_direction TEXT NOT NULL CHECK (change_direction IN ('IMPROVEMENT', 'DECLINE', 'STABLE', 'MIXED')),
    summary_note TEXT NOT NULL,
    spatial_diff_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cd_results_org_id ON public.change_detection_results(organization_id);

-- -----------------------------------------------------------------------------
-- 13. monitoring_alerts
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monitoring_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    plantation_id UUID REFERENCES public.plantations(id) ON DELETE CASCADE,
    area_id UUID REFERENCES public.monitoring_areas(id) ON DELETE CASCADE,
    severity TEXT NOT NULL CHECK (severity IN ('INFO', 'MODERATE', 'WARNING', 'CRITICAL')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alerts_org_read ON public.monitoring_alerts(organization_id, is_read, created_at DESC);

-- -----------------------------------------------------------------------------
-- 14. reports
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    plantation_id UUID NOT NULL REFERENCES public.plantations(id) ON DELETE CASCADE,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    report_format TEXT NOT NULL CHECK (report_format IN ('PDF', 'CSV')),
    date_from DATE NOT NULL,
    date_to DATE NOT NULL,
    file_path TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL DEFAULT 0,
    data_mode TEXT NOT NULL DEFAULT 'LIVE' CHECK (data_mode IN ('LIVE', 'DEMO')),
    summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reports_org_id ON public.reports(organization_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 15. audit_logs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created ON public.audit_logs(organization_id, created_at DESC);

-- Attach updated_at triggers to all tables
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'organizations', 'users', 'commodities', 'monitoring_projects',
        'plantations', 'monitoring_areas', 'satellite_scenes', 'satellite_assets',
        'vegetation_indices', 'vegetation_observations', 'change_detection_jobs',
        'change_detection_results', 'monitoring_alerts', 'reports', 'audit_logs'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
        EXECUTE format(
            'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();',
            t, t
        );
    END LOOP;
END;
$$;
