"""Reporting, notification, audit log, and dashboard overview schemas."""

import uuid
from datetime import date, datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class ReportGenerateRequest(BaseModel):
    plantation_id: uuid.UUID
    report_format: Literal["PDF", "CSV"] = "PDF"
    date_from: date
    date_to: date
    title: Optional[str] = Field(default=None, max_length=250)


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    plantation_id: uuid.UUID
    plantation_name: Optional[str] = None
    title: str
    report_format: str
    date_from: date
    date_to: date
    file_path: str
    file_size_bytes: int
    data_mode: str
    summary_json: dict[str, Any]
    download_url: str
    created_at: datetime


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    plantation_id: Optional[uuid.UUID] = None
    area_id: Optional[uuid.UUID] = None
    severity: str
    title: str
    message: str
    is_read: bool
    created_at: datetime


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: Optional[uuid.UUID] = None
    action: str
    resource_type: str
    resource_id: Optional[str] = None
    details_json: dict[str, Any]
    created_at: datetime


class MonthlyTrendPoint(BaseModel):
    month: str
    ndvi_mean: float
    ndmi_mean: float
    observations: int


class VegetationDistributionSummary(BaseModel):
    high_veg_ha: float
    moderate_veg_ha: float
    low_veg_ha: float
    non_veg_ha: float


class DashboardPlantationMarker(BaseModel):
    id: uuid.UUID
    name: str
    code: str
    commodity_code: str
    province: str
    regency: str
    area_hectares: float
    status: str
    centroid_lon: Optional[float] = None
    centroid_lat: Optional[float] = None
    latest_ndvi: Optional[float] = None
    latest_ndmi: Optional[float] = None
    geojson: Optional[dict[str, Any]] = None


class RecentActivityItem(BaseModel):
    id: str
    kind: str
    title: str
    subtitle: str
    timestamp: datetime
    status: str
    data_mode: str


class DashboardOverviewOut(BaseModel):
    organization_name: str
    data_mode: str
    total_monitored_area_ha: float
    total_plantations: int
    average_ndvi: Optional[float] = None
    average_ndmi: Optional[float] = None
    vegetation_improvement_ha: float
    vegetation_decline_ha: float
    monthly_trends: list[MonthlyTrendPoint]
    vegetation_distribution: VegetationDistributionSummary
    plantation_markers: list[DashboardPlantationMarker]
    recent_activity: list[RecentActivityItem]
    recent_changes: list[RecentActivityItem]
