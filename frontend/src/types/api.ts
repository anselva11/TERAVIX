export type RoleType = "OWNER" | "ADMIN" | "ANALYST" | "VIEWER";
export type PlantationStatus = "HEALTHY" | "MODERATE" | "WARNING" | "CRITICAL";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  industry: string;
  country: string;
  subscription_tier: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  organization_id: string;
  email: string;
  full_name: string;
  role: RoleType;
  is_active: boolean;
  last_login_at?: string | null;
  created_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: User;
  organization: Organization;
}

export interface AuthMeResponse {
  user: User;
  organization: Organization;
  demo_mode_enabled: boolean;
  sentinel_hub_configured: boolean;
}

export interface Commodity {
  id: string;
  code: "COCONUT" | "COFFEE";
  name: string;
  scientific_name: string;
  description: string;
  optimal_ndvi_min: number;
  optimal_ndvi_max: number;
}

export interface Project {
  id: string;
  organization_id: string;
  name: string;
  description?: string | null;
  region: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface GeoJSONPolygon {
  type: "Polygon" | "MultiPolygon" | "Feature" | "FeatureCollection";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

export interface Plantation {
  id: string;
  organization_id: string;
  project_id?: string | null;
  commodity_id: string;
  commodity_code?: "COCONUT" | "COFFEE" | null;
  commodity_name?: string | null;
  name: string;
  code: string;
  province: string;
  regency: string;
  country: string;
  area_hectares: number;
  status: PlantationStatus;
  notes?: string | null;
  centroid_lon?: number | null;
  centroid_lat?: number | null;
  geojson?: GeoJSONPolygon | null;
  latest_ndvi?: number | null;
  latest_ndmi?: number | null;
  latest_observation_date?: string | null;
  data_mode?: "LIVE" | "DEMO" | null;
  monitoring_areas_count: number;
  created_at: string;
  updated_at: string;
}

export interface MonitoringArea {
  id: string;
  organization_id: string;
  plantation_id: string;
  name: string;
  block_code?: string | null;
  area_hectares: number;
  geojson_raw: GeoJSONPolygon;
  thresholds_json: {
    high_min: number;
    moderate_min: number;
    low_min: number;
  };
  created_at: string;
  updated_at: string;
}

export interface SatelliteScene {
  id: string;
  organization_id: string;
  provider: string;
  collection: string;
  scene_id: string;
  acquisition_date: string;
  cloud_cover_pct: number;
  bbox_json: number[];
  data_mode: "LIVE" | "DEMO";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  metadata_json: Record<string, any>;
  created_at: string;
}

export interface VegetationObservation {
  id: string;
  organization_id: string;
  plantation_id: string;
  area_id: string;
  scene_id?: string | null;
  observation_date: string;
  source: string;
  processing_version: string;
  data_mode: "LIVE" | "DEMO";
  data_quality: string;
  cloud_cover_pct: number;
  valid_pixel_pct: number;
  ndvi_mean?: number | null;
  ndvi_min?: number | null;
  ndvi_max?: number | null;
  ndvi_std?: number | null;
  ndmi_mean?: number | null;
  ndmi_min?: number | null;
  ndmi_max?: number | null;
  high_veg_ha: number;
  moderate_veg_ha: number;
  low_veg_ha: number;
  non_veg_ha: number;
  thresholds_json: {
    high_min: number;
    moderate_min: number;
    low_min: number;
  };
  raster_asset_id?: string | null;
  preview_url?: string | null;
  created_at: string;
}

export interface ChangeDetectionResult {
  id: string;
  job_id: string;
  baseline_ndvi_mean: number;
  comparison_ndvi_mean: number;
  ndvi_delta_mean: number;
  percentage_change: number;
  improved_area_ha: number;
  stable_area_ha: number;
  declined_area_ha: number;
  change_direction: "IMPROVEMENT" | "DECLINE" | "STABLE" | "MIXED";
  summary_note: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  spatial_diff_json: Record<string, any>;
}

export interface ChangeDetectionJob {
  id: string;
  organization_id: string;
  plantation_id: string;
  area_id: string;
  baseline_date: string;
  comparison_date: string;
  decline_threshold: number;
  improvement_threshold: number;
  status: string;
  data_mode: "LIVE" | "DEMO";
  created_at: string;
  result?: ChangeDetectionResult | null;
}

export interface Report {
  id: string;
  organization_id: string;
  plantation_id: string;
  plantation_name?: string | null;
  title: string;
  report_format: "PDF" | "CSV";
  date_from: string;
  date_to: string;
  file_path: string;
  file_size_bytes: number;
  data_mode: "LIVE" | "DEMO";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  summary_json: Record<string, any>;
  download_url: string;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  plantation_id?: string | null;
  area_id?: string | null;
  severity: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface AuditLogItem {
  id: string;
  user_id?: string | null;
  action: string;
  resource_type: string;
  resource_id?: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  details_json: Record<string, any>;
  created_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface DashboardOverview {
  organization_name: string;
  data_mode: "LIVE" | "DEMO";
  total_monitored_area_ha: number;
  total_plantations: number;
  average_ndvi?: number | null;
  average_ndmi?: number | null;
  vegetation_improvement_ha: number;
  vegetation_decline_ha: number;
  monthly_trends: Array<{
    month: string;
    ndvi_mean: number;
    ndmi_mean: number;
    observations: number;
  }>;
  vegetation_distribution: {
    high_veg_ha: number;
    moderate_veg_ha: number;
    low_veg_ha: number;
    non_veg_ha: number;
  };
  plantation_markers: Array<{
    id: string;
    name: string;
    code: string;
    commodity_code: string;
    province: string;
    regency: string;
    area_hectares: number;
    status: PlantationStatus;
    centroid_lon?: number | null;
    centroid_lat?: number | null;
    latest_ndvi?: number | null;
    latest_ndmi?: number | null;
    geojson?: GeoJSONPolygon | null;
  }>;
  recent_activity: Array<{
    id: string;
    kind: string;
    title: string;
    subtitle: string;
    timestamp: string;
    status: string;
    data_mode: "LIVE" | "DEMO";
  }>;
  recent_changes: Array<{
    id: string;
    kind: string;
    title: string;
    subtitle: string;
    timestamp: string;
    status: string;
    data_mode: "LIVE" | "DEMO";
  }>;
}
