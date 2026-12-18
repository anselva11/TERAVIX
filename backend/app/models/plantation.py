"""Commodity, plantation, and monitoring area ORM models."""

import uuid
from typing import Any, Optional

from sqlalchemy import Float, ForeignKey, Index, JSON, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampUUIDMixin, geom_column


class Commodity(Base, TimestampUUIDMixin):
    __tablename__ = "commodities"

    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    scientific_name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    optimal_ndvi_min: Mapped[float] = mapped_column(Float, default=0.55, nullable=False)
    optimal_ndvi_max: Mapped[float] = mapped_column(Float, default=0.85, nullable=False)

    plantations: Mapped[list["Plantation"]] = relationship("Plantation", back_populates="commodity")


class Plantation(Base, TimestampUUIDMixin):
    __tablename__ = "plantations"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_plantation_org_code"),
        Index("idx_plantations_org_id", "organization_id"),
        Index("idx_plantations_project_id", "project_id"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    project_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("monitoring_projects.id", ondelete="SET NULL"), nullable=True
    )
    commodity_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("commodities.id", ondelete="RESTRICT"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    code: Mapped[str] = mapped_column(String(60), nullable=False)
    province: Mapped[str] = mapped_column(String(120), nullable=False)
    regency: Mapped[str] = mapped_column(String(120), nullable=False)
    country: Mapped[str] = mapped_column(String(80), default="Indonesia", nullable=False)
    centroid: Mapped[Optional[str]] = mapped_column(geom_column("POINT"), nullable=True)
    boundary: Mapped[Optional[str]] = mapped_column(geom_column("MULTIPOLYGON"), nullable=True)
    area_hectares: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="HEALTHY", nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    organization = relationship("Organization", back_populates="plantations")
    project = relationship("MonitoringProject", back_populates="plantations")
    commodity = relationship("Commodity", back_populates="plantations")
    monitoring_areas: Mapped[list["MonitoringArea"]] = relationship(
        "MonitoringArea", back_populates="plantation", cascade="all, delete-orphan"
    )


class MonitoringArea(Base, TimestampUUIDMixin):
    __tablename__ = "monitoring_areas"
    __table_args__ = (
        Index("idx_monitoring_areas_org_id", "organization_id"),
        Index("idx_monitoring_areas_plantation_id", "plantation_id"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    plantation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("plantations.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    block_code: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    geometry: Mapped[str] = mapped_column(geom_column("MULTIPOLYGON"), nullable=False)
    area_hectares: Mapped[float] = mapped_column(Float, nullable=False)
    geojson_raw: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    thresholds_json: Mapped[dict[str, float]] = mapped_column(
        JSON,
        default=lambda: {"high_min": 0.60, "moderate_min": 0.40, "low_min": 0.20},
        nullable=False,
    )

    plantation: Mapped["Plantation"] = relationship("Plantation", back_populates="monitoring_areas")
