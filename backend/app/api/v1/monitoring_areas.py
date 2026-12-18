"""Monitoring areas & GeoJSON polygon upload endpoints."""

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.geospatial.geometry import GeometryValidationError, normalize_geojson_polygon
from app.models.plantation import MonitoringArea
from app.models.tenant import User
from app.repositories.tenant_repo import clear_stale_area_analyses, get_org_area, get_org_plantation
from app.schemas.plantation import (
    GeoJSONUploadRequest,
    MonitoringAreaCreate,
    MonitoringAreaOut,
)
from app.services.audit import record_audit_log

router = APIRouter(prefix="/monitoring-areas", tags=["Monitoring Areas"])


def _recalculate_plantation_area(db: Session, plantation_id: uuid.UUID, organization_id: uuid.UUID) -> None:
    plantation = get_org_plantation(db, organization_id, plantation_id)
    areas = db.scalars(
        select(MonitoringArea).where(
            MonitoringArea.plantation_id == plantation_id,
            MonitoringArea.organization_id == organization_id,
        )
    ).all()
    if areas:
        plantation.area_hectares = round(sum(a.area_hectares for a in areas), 4)
        plantation.boundary = areas[0].geometry
        norm = normalize_geojson_polygon(areas[0].geojson_raw)
        plantation.centroid = norm.centroid_wkt


@router.get("", response_model=list[MonitoringAreaOut])
def list_monitoring_areas(
    plantation_id: Optional[uuid.UUID] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MonitoringAreaOut]:
    """List monitoring areas owned by the authenticated organization."""
    stmt = select(MonitoringArea).where(MonitoringArea.organization_id == current_user.organization_id)
    if plantation_id is not None:
        stmt = stmt.where(MonitoringArea.plantation_id == plantation_id)
    rows = db.scalars(stmt.order_by(MonitoringArea.created_at.asc())).all()
    return [MonitoringAreaOut.model_validate(r) for r in rows]


@router.post("", response_model=MonitoringAreaOut, status_code=status.HTTP_201_CREATED)
def create_monitoring_area(
    payload: MonitoringAreaCreate,
    current_user: User = Depends(require_roles("OWNER", "ADMIN", "ANALYST")),
    db: Session = Depends(get_db),
) -> MonitoringAreaOut:
    """Create a polygon monitoring area inside an organization's plantation."""
    plantation = get_org_plantation(db, current_user.organization_id, payload.plantation_id)
    try:
        norm = normalize_geojson_polygon(payload.geojson)
    except GeometryValidationError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    thresholds_dict = (
        payload.thresholds.model_dump()
        if payload.thresholds
        else {"high_min": 0.60, "moderate_min": 0.40, "low_min": 0.20}
    )

    area = MonitoringArea(
        organization_id=current_user.organization_id,
        plantation_id=plantation.id,
        name=payload.name.strip(),
        block_code=payload.block_code.strip().upper() if payload.block_code else None,
        geometry=norm.wkt,
        area_hectares=norm.area_hectares,
        geojson_raw=norm.geojson,
        thresholds_json=thresholds_dict,
    )
    db.add(area)
    db.flush()
    _recalculate_plantation_area(db, plantation.id, current_user.organization_id)
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="MONITORING_AREA_CREATED",
        resource_type="monitoring_area",
        resource_id=str(area.id),
        details={"area_hectares": area.area_hectares},
    )
    db.commit()
    db.refresh(area)
    return MonitoringAreaOut.model_validate(area)


@router.get("/{area_id}", response_model=MonitoringAreaOut)
def get_monitoring_area(
    area_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MonitoringAreaOut:
    """Get a single monitoring area belonging to the current organization."""
    area = get_org_area(db, current_user.organization_id, area_id)
    return MonitoringAreaOut.model_validate(area)


@router.post("/{area_id}/upload-geojson", response_model=MonitoringAreaOut)
def upload_geojson_to_area(
    area_id: uuid.UUID,
    payload: GeoJSONUploadRequest,
    current_user: User = Depends(require_roles("OWNER", "ADMIN", "ANALYST")),
    db: Session = Depends(get_db),
) -> MonitoringAreaOut:
    """Validate and update a monitoring area's polygon boundary from GeoJSON."""
    area = get_org_area(db, current_user.organization_id, area_id)
    try:
        norm = normalize_geojson_polygon(payload.geojson)
    except GeometryValidationError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    if area.geometry != norm.wkt:
        clear_stale_area_analyses(db, current_user.organization_id, area.id)
    area.geometry = norm.wkt
    area.area_hectares = norm.area_hectares
    area.geojson_raw = norm.geojson
    if payload.thresholds is not None:
        area.thresholds_json = payload.thresholds.model_dump()

    _recalculate_plantation_area(db, area.plantation_id, current_user.organization_id)
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="MONITORING_AREA_GEOJSON_UPDATED",
        resource_type="monitoring_area",
        resource_id=str(area.id),
        details={"area_hectares": area.area_hectares},
    )
    db.commit()
    db.refresh(area)
    return MonitoringAreaOut.model_validate(area)
