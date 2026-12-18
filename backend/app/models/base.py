"""Shared SQLAlchemy model mixins and portable column types."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column
from geoalchemy2 import Geometry

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def geom_column(geometry_type: str = "MULTIPOLYGON"):
    """Portable geometry type: PostGIS Geometry(SRID 4326) on PostgreSQL, WKT Text on SQLite."""
    return Text().with_variant(
        Geometry(geometry_type=geometry_type, srid=4326, spatial_index=False),
        "postgresql",
    )


class TimestampUUIDMixin:
    """UUID primary key and UTC created_at / updated_at timestamps."""

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )
