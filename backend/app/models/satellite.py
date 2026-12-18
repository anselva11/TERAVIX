"""Satellite scenes and raster asset ORM models."""

import uuid
from datetime import datetime
from typing import Any, Optional

from sqlalchemy import BigInteger, DateTime, Float, ForeignKey, Index, JSON, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampUUIDMixin, geom_column


class SatelliteScene(Base, TimestampUUIDMixin):
    __tablename__ = "satellite_scenes"
    __table_args__ = (
        UniqueConstraint("organization_id", "scene_id", name="uq_scene_org_scene_id"),
        Index("idx_satellite_scenes_org_date", "organization_id", "acquisition_date"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    provider: Mapped[str] = mapped_column(String(60), default="SENTINEL_HUB", nullable=False)
    collection: Mapped[str] = mapped_column(String(80), default="sentinel-2-l2a", nullable=False)
    scene_id: Mapped[str] = mapped_column(String(160), nullable=False)
    acquisition_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    cloud_cover_pct: Mapped[float] = mapped_column(Float, nullable=False)
    footprint: Mapped[Optional[str]] = mapped_column(geom_column("MULTIPOLYGON"), nullable=True)
    bbox_json: Mapped[list[float]] = mapped_column(JSON, nullable=False)
    data_mode: Mapped[str] = mapped_column(String(16), default="LIVE", nullable=False)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

    assets: Mapped[list["SatelliteAsset"]] = relationship(
        "SatelliteAsset", back_populates="scene", cascade="all, delete-orphan"
    )


class SatelliteAsset(Base, TimestampUUIDMixin):
    __tablename__ = "satellite_assets"
    __table_args__ = (
        Index("idx_satellite_assets_org_id", "organization_id"),
        Index("idx_satellite_assets_scene_id", "scene_id"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    scene_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("satellite_scenes.id", ondelete="CASCADE"), nullable=False
    )
    area_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("monitoring_areas.id", ondelete="SET NULL"), nullable=True
    )
    asset_type: Mapped[str] = mapped_column(String(40), nullable=False)
    storage_backend: Mapped[str] = mapped_column(String(30), default="LOCAL", nullable=False)
    storage_path: Mapped[str] = mapped_column(String(500), nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), default="image/tiff", nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    data_mode: Mapped[str] = mapped_column(String(16), default="LIVE", nullable=False)

    scene: Mapped["SatelliteScene"] = relationship("SatelliteScene", back_populates="assets")
