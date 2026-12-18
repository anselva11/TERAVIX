"""Vegetation index, observation, and change detection ORM models."""

import uuid
from datetime import date
from typing import Any, Optional

from sqlalchemy import Date, Float, ForeignKey, Index, JSON, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampUUIDMixin


class VegetationIndex(Base, TimestampUUIDMixin):
    __tablename__ = "vegetation_indices"

    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    formula: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    value_min: Mapped[float] = mapped_column(Float, default=-1.0, nullable=False)
    value_max: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)


class VegetationObservation(Base, TimestampUUIDMixin):
    __tablename__ = "vegetation_observations"
    __table_args__ = (
        Index("idx_veg_obs_org_date", "organization_id", "observation_date"),
        Index("idx_veg_obs_area_date", "area_id", "observation_date"),
        Index("idx_veg_obs_plantation", "plantation_id", "observation_date"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    plantation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("plantations.id", ondelete="CASCADE"), nullable=False
    )
    area_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("monitoring_areas.id", ondelete="CASCADE"), nullable=False
    )
    scene_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("satellite_scenes.id", ondelete="SET NULL"), nullable=True
    )
    index_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("vegetation_indices.id", ondelete="SET NULL"), nullable=True
    )
    observation_date: Mapped[date] = mapped_column(Date, nullable=False)
    source: Mapped[str] = mapped_column(String(100), default="Sentinel-2 L2A", nullable=False)
    processing_version: Mapped[str] = mapped_column(String(60), default="teravix-geo-1.0.0", nullable=False)
    data_mode: Mapped[str] = mapped_column(String(16), default="LIVE", nullable=False)
    data_quality: Mapped[str] = mapped_column(String(30), default="GOOD", nullable=False)
    cloud_cover_pct: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    valid_pixel_pct: Mapped[float] = mapped_column(Float, default=100.0, nullable=False)

    ndvi_mean: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    ndvi_min: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    ndvi_max: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    ndvi_std: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    ndmi_mean: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    ndmi_min: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    ndmi_max: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    high_veg_ha: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    moderate_veg_ha: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    low_veg_ha: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    non_veg_ha: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    thresholds_json: Mapped[dict[str, float]] = mapped_column(
        JSON,
        default=lambda: {"high_min": 0.60, "moderate_min": 0.40, "low_min": 0.20},
        nullable=False,
    )
    raster_asset_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("satellite_assets.id", ondelete="SET NULL"), nullable=True
    )


class ChangeDetectionJob(Base, TimestampUUIDMixin):
    __tablename__ = "change_detection_jobs"
    __table_args__ = (
        Index("idx_cd_jobs_org_id", "organization_id", "created_at"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    plantation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("plantations.id", ondelete="CASCADE"), nullable=False
    )
    area_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("monitoring_areas.id", ondelete="CASCADE"), nullable=False
    )
    baseline_observation_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("vegetation_observations.id", ondelete="SET NULL"), nullable=True
    )
    comparison_observation_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("vegetation_observations.id", ondelete="SET NULL"), nullable=True
    )
    baseline_date: Mapped[date] = mapped_column(Date, nullable=False)
    comparison_date: Mapped[date] = mapped_column(Date, nullable=False)
    decline_threshold: Mapped[float] = mapped_column(Float, default=-0.10, nullable=False)
    improvement_threshold: Mapped[float] = mapped_column(Float, default=0.10, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="COMPLETED", nullable=False)
    data_mode: Mapped[str] = mapped_column(String(16), default="LIVE", nullable=False)
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    result: Mapped[Optional["ChangeDetectionResult"]] = relationship(
        "ChangeDetectionResult", back_populates="job", uselist=False, cascade="all, delete-orphan"
    )


class ChangeDetectionResult(Base, TimestampUUIDMixin):
    __tablename__ = "change_detection_results"
    __table_args__ = (
        Index("idx_cd_results_org_id", "organization_id"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    job_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("change_detection_jobs.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    baseline_ndvi_mean: Mapped[float] = mapped_column(Float, nullable=False)
    comparison_ndvi_mean: Mapped[float] = mapped_column(Float, nullable=False)
    ndvi_delta_mean: Mapped[float] = mapped_column(Float, nullable=False)
    percentage_change: Mapped[float] = mapped_column(Float, nullable=False)
    improved_area_ha: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    stable_area_ha: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    declined_area_ha: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    change_direction: Mapped[str] = mapped_column(String(20), nullable=False)
    summary_note: Mapped[str] = mapped_column(Text, nullable=False)
    spatial_diff_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

    job: Mapped["ChangeDetectionJob"] = relationship("ChangeDetectionJob", back_populates="result")
