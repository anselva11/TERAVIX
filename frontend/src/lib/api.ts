import type {
  AuditLogItem,
  AuthMeResponse,
  AuthTokenResponse,
  ChangeDetectionJob,
  Commodity,
  DashboardOverview,
  GeoJSONPolygon,
  MonitoringArea,
  NotificationItem,
  Organization,
  PaginatedResponse,
  Plantation,
  Project,
  Report,
  RoleType,
  SatelliteScene,
  User,
  VegetationObservation,
} from "@/types/api";

const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
export const API_BASE_URL = rawApiUrl.replace(/\/+$/, "");
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, "");

const TOKEN_STORAGE_KEY = "teravix_access_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (!headers.has("Content-Type") && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        msg = data.detail;
      } else if (Array.isArray(data?.detail)) {
        msg = data.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join("; ");
      }
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(res.status, msg);
  }

  return res.json() as Promise<T>;
}

export async function fetchAuthorizedBlobUrl(relativeOrApiPath: string): Promise<string> {
  const token = getStoredToken();
  const fullUrl = relativeOrApiPath.startsWith("http")
    ? relativeOrApiPath
    : `${API_ORIGIN}${relativeOrApiPath}`;

  const res = await fetch(fullUrl, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new ApiError(res.status, `Failed to load resource (${res.status})`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export const api = {
  auth: {
    register: (body: {
      organization_name: string;
      industry: string;
      full_name: string;
      email: string;
      password: string;
    }) =>
      request<AuthTokenResponse>("/auth/register", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    login: (body: { email: string; password: string }) =>
      request<AuthTokenResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    me: () => request<AuthMeResponse>("/auth/me"),
  },

  dashboard: {
    overview: () => request<DashboardOverview>("/dashboard/overview"),
  },

  organizations: {
    me: () => request<Organization>("/organizations/me"),
    update: (id: string, body: { name?: string; industry?: string; country?: string }) =>
      request<Organization>(`/organizations/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
  },

  users: {
    list: () => request<User[]>("/users"),
    invite: (body: { email: string; full_name: string; role: RoleType; password: string }) =>
      request<User>("/users/invite", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    updateRole: (id: string, body: { role: RoleType; is_active?: boolean }) =>
      request<User>(`/users/${id}/role`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
  },

  projects: {
    list: () => request<PaginatedResponse<Project>>("/projects?page=1&page_size=50"),
    create: (body: { name: string; description?: string; region?: string }) =>
      request<Project>("/projects", { method: "POST", body: JSON.stringify(body) }),
  },

  commodities: {
    list: () => request<Commodity[]>("/commodities"),
  },

  plantations: {
    list: (params?: { search?: string; commodity_code?: string; page?: number; page_size?: number }) => {
      const sp = new URLSearchParams();
      sp.set("page", String(params?.page || 1));
      sp.set("page_size", String(params?.page_size || 50));
      if (params?.search) sp.set("search", params.search);
      if (params?.commodity_code) sp.set("commodity_code", params.commodity_code);
      return request<PaginatedResponse<Plantation>>(`/plantations?${sp.toString()}`);
    },
    get: (id: string) => request<Plantation>(`/plantations/${id}`),
    create: (body: {
      name: string;
      code: string;
      commodity_code: "COCONUT" | "COFFEE";
      project_id?: string | null;
      province: string;
      regency: string;
      status?: string;
      notes?: string;
      geojson?: GeoJSONPolygon | null;
    }) => request<Plantation>("/plantations", { method: "POST", body: JSON.stringify(body) }),
    update: (
      id: string,
      body: {
        name?: string;
        commodity_code?: "COCONUT" | "COFFEE";
        province?: string;
        regency?: string;
        status?: string;
        notes?: string;
        geojson?: GeoJSONPolygon;
      }
    ) => request<Plantation>(`/plantations/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    delete: (id: string) => request<{ message: string }>(`/plantations/${id}`, { method: "DELETE" }),
  },

  monitoringAreas: {
    list: (plantationId?: string) =>
      request<MonitoringArea[]>(
        plantationId ? `/monitoring-areas?plantation_id=${plantationId}` : "/monitoring-areas"
      ),
    get: (id: string) => request<MonitoringArea>(`/monitoring-areas/${id}`),
    create: (body: {
      plantation_id: string;
      name: string;
      block_code?: string;
      geojson: GeoJSONPolygon;
      thresholds?: { high_min: number; moderate_min: number; low_min: number };
    }) => request<MonitoringArea>("/monitoring-areas", { method: "POST", body: JSON.stringify(body) }),
    uploadGeojson: (
      id: string,
      body: {
        geojson: GeoJSONPolygon;
        thresholds?: { high_min: number; moderate_min: number; low_min: number };
      }
    ) =>
      request<MonitoringArea>(`/monitoring-areas/${id}/upload-geojson`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
  },

  satellite: {
    scenes: () => request<PaginatedResponse<SatelliteScene>>("/satellite/scenes?page=1&page_size=30"),
    search: (body: {
      area_id?: string;
      bbox?: number[];
      geojson?: GeoJSONPolygon;
      date_from: string;
      date_to: string;
      max_cloud_cover_pct?: number;
      limit?: number;
    }) => request<SatelliteScene[]>("/satellite/search", { method: "POST", body: JSON.stringify(body) }),
    process: (body: {
      area_id: string;
      observation_date: string;
      max_cloud_cover_pct?: number;
      thresholds?: { high_min: number; moderate_min: number; low_min: number };
    }) => request<VegetationObservation>("/satellite/process", { method: "POST", body: JSON.stringify(body) }),
  },

  analysis: {
    ndvi: (body: {
      area_id: string;
      observation_date: string;
      max_cloud_cover_pct?: number;
      thresholds?: { high_min: number; moderate_min: number; low_min: number };
    }) => request<VegetationObservation>("/analysis/ndvi", { method: "POST", body: JSON.stringify(body) }),
    ndmi: (body: {
      area_id: string;
      observation_date: string;
      max_cloud_cover_pct?: number;
      thresholds?: { high_min: number; moderate_min: number; low_min: number };
    }) => request<VegetationObservation>("/analysis/ndmi", { method: "POST", body: JSON.stringify(body) }),
    latest: (areaId: string) => request<VegetationObservation>(`/analysis/${areaId}/latest`),
    history: (areaId: string, params?: { date_from?: string; date_to?: string }) => {
      const sp = new URLSearchParams();
      if (params?.date_from) sp.set("date_from", params.date_from);
      if (params?.date_to) sp.set("date_to", params.date_to);
      const q = sp.toString();
      return request<VegetationObservation[]>(`/analysis/${areaId}/history${q ? `?${q}` : ""}`);
    },
  },

  changeDetection: {
    list: (plantationId?: string) =>
      request<ChangeDetectionJob[]>(
        plantationId ? `/change-detection?plantation_id=${plantationId}` : "/change-detection"
      ),
    run: (body: {
      plantation_id: string;
      area_id?: string;
      baseline_date: string;
      comparison_date: string;
      decline_threshold?: number;
      improvement_threshold?: number;
    }) => request<ChangeDetectionJob>("/change-detection", { method: "POST", body: JSON.stringify(body) }),
    get: (jobId: string) => request<ChangeDetectionJob>(`/change-detection/${jobId}`),
  },

  reports: {
    list: () => request<PaginatedResponse<Report>>("/reports?page=1&page_size=50"),
    generate: (body: {
      plantation_id: string;
      report_format: "PDF" | "CSV";
      date_from: string;
      date_to: string;
      title?: string;
    }) => request<Report>("/reports/generate", { method: "POST", body: JSON.stringify(body) }),
  },

  notifications: {
    list: () => request<NotificationItem[]>("/notifications"),
    markRead: (id: string) => request<NotificationItem>(`/notifications/${id}/read`, { method: "PATCH" }),
  },

  auditLogs: {
    list: () => request<AuditLogItem[]>("/audit-logs"),
  },
};
