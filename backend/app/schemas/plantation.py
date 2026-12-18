"""Commodity, plantation, and monitoring area schemas."""

import uuid
from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import ThresholdConfig

PlantationStatus = Literal["HEALTHY", "MODERATE", "WARNING", "CRITICAL"]


class CommodityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    scientific_name: str
    description: str
    optimal_ndvi_min: float
    optimal_ndvi_max: float


class MonitoringAreaCreate(BaseModel):
    plantation_id: uuid.UUID
    name: str = Field(..., min_length=2, max_length=200)
    block_code: Optional[str] = Field(default=None, max_length=60)
    geojson: dict[str, Any]
    thresholds: Optional[ThresholdConfig] = None


class GeoJSONUploadRequest(BaseModel):
    geojson: dict[str, Any]
    thresholds: Optional[ThresholdConfig] = None


class MonitoringAreaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    plantation_id: uuid.UUID
    name: str
    block_code: Optional[str] = None
    area_hectares: float
    geojson_raw: dict[str, Any]
    thresholds_json: dict[str, float]
    created_at: datetime
    updated_at: datetime


class PlantationCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    code: str = Field(..., min_length=2, max_length=60)
    commodity_code: Literal["COCONUT", "COFFEE"]
    project_id: Optional[uuid.UUID] = None
    province: str = Field(..., min_length=2, max_length=120)
    regency: str = Field(..., min_length=2, max_length=120)
    status: PlantationStatus = "HEALTHY"
    notes: Optional[str] = None
    geojson: Optional[dict[str, Any]] = None


class PlantationUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    project_id: Optional[uuid.UUID] = None
    commodity_code: Optional[Literal["COCONUT", "COFFEE"]] = None
    province: Optional[str] = Field(default=None, min_length=2, max_length=120)
    regency: Optional[str] = Field(default=None, min_length=2, max_length=120)
    status: Optional[PlantationStatus] = None
    notes: Optional[str] = None
    geojson: Optional[dict[str, Any]] = None


class PlantationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: Optional[uuid.UUID] = None
    commodity_id: uuid.UUID
    commodity_code: Optional[str] = None
    commodity_name: Optional[str] = None
    name: str
    code: str
    province: str
    regency: str
    country: str
    area_hectares: float
    status: str
    notes: Optional[str] = None
    centroid_lon: Optional[float] = None
    centroid_lat: Optional[float] = None
    geojson: Optional[dict[str, Any]] = None
    latest_ndvi: Optional[float] = None
    latest_ndmi: Optional[float] = None
    latest_observation_date: Optional[str] = None
    data_mode: Optional[str] = None
    monitoring_areas_count: int = 0
    created_at: datetime
    updated_at: datetime
