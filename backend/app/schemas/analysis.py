"""Satellite search, raster processing, vegetation analysis, and change detection schemas."""

import uuid
from datetime import date, datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import ThresholdConfig


class SatelliteSearchRequest(BaseModel):
    area_id: Optional[uuid.UUID] = None
    bbox: Optional[list[float]] = Field(default=None, min_length=4, max_length=4)
    geojson: Optional[dict[str, Any]] = None
    date_from: date
    date_to: date
    max_cloud_cover_pct: float = Field(default=30.0, ge=0.0, le=100.0)
    limit: int = Field(default=12, ge=1, le=50)


class SatelliteSceneOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    provider: str
    collection: str
    scene_id: str
    acquisition_date: datetime
    cloud_cover_pct: float
    bbox_json: list[float]
    data_mode: str
    metadata_json: dict[str, Any]
    created_at: datetime


class SatelliteProcessRequest(BaseModel):
    area_id: uuid.UUID
    scene_id: Optional[str] = None
    observation_date: date
    max_cloud_cover_pct: float = Field(default=30.0, ge=0.0, le=100.0)
    thresholds: Optional[ThresholdConfig] = None


class SatelliteAssetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    scene_id: uuid.UUID
    area_id: Optional[uuid.UUID] = None
    asset_type: str
    storage_backend: str
    storage_path: str
    content_type: str
    file_size_bytes: int
    data_mode: str
    download_url: str


class VegetationAnalysisRequest(BaseModel):
    area_id: uuid.UUID
    observation_date: date
    max_cloud_cover_pct: float = Field(default=30.0, ge=0.0, le=100.0)
    thresholds: Optional[ThresholdConfig] = None


class VegetationObservationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    plantation_id: uuid.UUID
    area_id: uuid.UUID
    scene_id: Optional[uuid.UUID] = None
    observation_date: date
    source: str
    processing_version: str
    data_mode: str
    data_quality: str
    cloud_cover_pct: float
    valid_pixel_pct: float
    ndvi_mean: Optional[float] = None
    ndvi_min: Optional[float] = None
    ndvi_max: Optional[float] = None
    ndvi_std: Optional[float] = None
    ndmi_mean: Optional[float] = None
    ndmi_min: Optional[float] = None
    ndmi_max: Optional[float] = None
    high_veg_ha: float
    moderate_veg_ha: float
    low_veg_ha: float
    non_veg_ha: float
    thresholds_json: dict[str, float]
    raster_asset_id: Optional[uuid.UUID] = None
    preview_url: Optional[str] = None
    created_at: datetime


class ChangeDetectionRequest(BaseModel):
    plantation_id: uuid.UUID
    area_id: Optional[uuid.UUID] = None
    baseline_date: date
    comparison_date: date
    decline_threshold: float = Field(default=-0.10, ge=-1.0, le=0.0)
    improvement_threshold: float = Field(default=0.10, ge=0.0, le=1.0)


class ChangeDetectionResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    job_id: uuid.UUID
    baseline_ndvi_mean: float
    comparison_ndvi_mean: float
    ndvi_delta_mean: float
    percentage_change: float
    improved_area_ha: float
    stable_area_ha: float
    declined_area_ha: float
    change_direction: Literal["IMPROVEMENT", "DECLINE", "STABLE", "MIXED"]
    summary_note: str
    spatial_diff_json: dict[str, Any]


class ChangeDetectionJobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    plantation_id: uuid.UUID
    area_id: uuid.UUID
    baseline_date: date
    comparison_date: date
    decline_threshold: float
    improvement_threshold: float
    status: str
    data_mode: str
    created_at: datetime
    result: Optional[ChangeDetectionResultOut] = None
