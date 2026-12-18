"""Initial TERAVIX schema with 15 tables and PostGIS support.

Revision ID: 001_initial_schema
Revises:
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from app.models import Base

revision: str = "001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    dialect = bind.dialect.name
    if dialect == "postgresql":
        op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto"')
        op.execute('CREATE EXTENSION IF NOT EXISTS "postgis"')

    Base.metadata.create_all(bind=bind)

    if dialect == "postgresql":
        op.execute(
            "CREATE INDEX IF NOT EXISTS idx_plantations_boundary_gist ON public.plantations USING GIST (boundary)"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS idx_plantations_centroid_gist ON public.plantations USING GIST (centroid)"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS idx_monitoring_areas_geom_gist ON public.monitoring_areas USING GIST (geometry)"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS idx_satellite_scenes_footprint_gist ON public.satellite_scenes USING GIST (footprint)"
        )


def downgrade() -> None:
    bind = op.get_bind()
    Base.metadata.drop_all(bind=bind)
