"""Commodity catalog and plantation CRUD endpoints."""

import math
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from shapely import wkt as shapely_wkt
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.geospatial.geometry import GeometryValidationError, normalize_geojson_polygon
from app.models.analysis import VegetationObservation
from app.models.plantation import Commodity, MonitoringArea, Plantation
from app.models.tenant import User
from app.repositories.tenant_repo import (
    clear_stale_area_analyses,
    get_commodity_by_code,
    get_org_plantation,
    get_org_project,
)
from app.schemas.common import MessageResponse, PaginatedResponse
from app.schemas.plantation import (
    CommodityOut,
    PlantationCreate,
    PlantationOut,
    PlantationUpdate,
)
from app.services.audit import record_audit_log

router = APIRouter(tags=["Plantations & Commodities"])


def _serialize_plantation(db: Session, p: Plantation) -> PlantationOut:
    commodity = db.scalar(select(Commodity).where(Commodity.id == p.commodity_id))
    areas = db.scalars(
        select(MonitoringArea).where(
            MonitoringArea.plantation_id == p.id,
            MonitoringArea.organization_id == p.organization_id,
        )
    ).all()
    latest_obs = db.scalar(
        select(VegetationObservation)
        .where(
            VegetationObservation.plantation_id == p.id,
            VegetationObservation.organization_id == p.organization_id,
        )
        .order_by(VegetationObservation.observation_date.desc())
        .limit(1)
    )

    centroid_lon = centroid_lat = None
    if isinstance(p.centroid, str) and p.centroid.startswith("POINT"):
        try:
            pt = shapely_wkt.loads(p.centroid)
            centroid_lon = round(pt.x, 6)
            centroid_lat = round(pt.y, 6)
        except Exception:
            pass

    geojson_obj = areas[0].geojson_raw if areas else None
    if centroid_lon is None and geojson_obj:
        try:
            norm = normalize_geojson_polygon(geojson_obj)
            centroid_lon, centroid_lat = norm.centroid_lon, norm.centroid_lat
        except Exception:
            pass

    return PlantationOut(
        id=p.id,
        organization_id=p.organization_id,
        project_id=p.project_id,
        commodity_id=p.commodity_id,
        commodity_code=commodity.code if commodity else None,
        commodity_name=commodity.name if commodity else None,
        name=p.name,
        code=p.code,
        province=p.province,
        regency=p.regency,
        country=p.country,
        area_hectares=round(p.area_hectares, 4),
        status=p.status,
        notes=p.notes,
        centroid_lon=centroid_lon,
        centroid_lat=centroid_lat,
        geojson=geojson_obj,
        latest_ndvi=latest_obs.ndvi_mean if latest_obs else None,
        latest_ndmi=latest_obs.ndmi_mean if latest_obs else None,
        latest_observation_date=latest_obs.observation_date.isoformat() if latest_obs else None,
        data_mode=latest_obs.data_mode if latest_obs else None,
        monitoring_areas_count=len(areas),
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


@router.get("/commodities", response_model=list[CommodityOut])
def list_commodities(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CommodityOut]:
    """List supported plantation commodities (Coconut & Coffee)."""
    rows = db.scalars(select(Commodity).order_by(Commodity.name.asc())).all()
    return [CommodityOut.model_validate(r) for r in rows]


@router.post("/plantations", response_model=PlantationOut, status_code=status.HTTP_201_CREATED)
def create_plantation(
    payload: PlantationCreate,
    current_user: User = Depends(require_roles("OWNER", "ADMIN", "ANALYST")),
    db: Session = Depends(get_db),
) -> PlantationOut:
    """Create a new Indonesian Coconut or Coffee plantation and optional initial polygon block."""
    if payload.project_id:
        get_org_project(db, current_user.organization_id, payload.project_id)

    commodity = get_commodity_by_code(db, payload.commodity_code)

    dup = db.scalar(
        select(Plantation).where(
            Plantation.organization_id == current_user.organization_id,
            Plantation.code == payload.code.strip().upper(),
        )
    )
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Plantation code '{payload.code}' already exists in your organization.",
        )

    norm = None
    if payload.geojson:
        try:
            norm = normalize_geojson_polygon(payload.geojson)
        except GeometryValidationError as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    plantation = Plantation(
        organization_id=current_user.organization_id,
        project_id=payload.project_id,
        commodity_id=commodity.id,
        name=payload.name.strip(),
        code=payload.code.strip().upper(),
        province=payload.province.strip(),
        regency=payload.regency.strip(),
        country="Indonesia",
        centroid=norm.centroid_wkt if norm else None,
        boundary=norm.wkt if norm else None,
        area_hectares=norm.area_hectares if norm else 0.0,
        status=payload.status,
        notes=payload.notes,
        created_by=current_user.id,
    )
    db.add(plantation)
    db.flush()

    if norm is not None:
        area = MonitoringArea(
            organization_id=current_user.organization_id,
            plantation_id=plantation.id,
            name=f"{plantation.name} — Primary Block",
            block_code="BLK-A",
            geometry=norm.wkt,
            area_hectares=norm.area_hectares,
            geojson_raw=norm.geojson,
        )
        db.add(area)

    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="PLANTATION_CREATED",
        resource_type="plantation",
        resource_id=str(plantation.id),
        details={"code": plantation.code, "commodity": commodity.code},
    )
    db.commit()
    db.refresh(plantation)
    return _serialize_plantation(db, plantation)


@router.get("/plantations", response_model=PaginatedResponse[PlantationOut])
def list_plantations(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    commodity_code: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[PlantationOut]:
    """List plantations owned by the current organization with optional filters."""
    stmt = select(Plantation).where(Plantation.organization_id == current_user.organization_id)
    count_stmt = select(func.count(Plantation.id)).where(
        Plantation.organization_id == current_user.organization_id
    )

    if commodity_code:
        commodity = get_commodity_by_code(db, commodity_code)
        stmt = stmt.where(Plantation.commodity_id == commodity.id)
        count_stmt = count_stmt.where(Plantation.commodity_id == commodity.id)

    if search:
        pattern = f"%{search.strip()}%"
        cond = (
            Plantation.name.ilike(pattern)
            | Plantation.code.ilike(pattern)
            | Plantation.province.ilike(pattern)
            | Plantation.regency.ilike(pattern)
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(
        stmt.order_by(Plantation.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse(
        items=[_serialize_plantation(db, r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@router.get("/plantations/{plantation_id}", response_model=PlantationOut)
def get_plantation(
    plantation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PlantationOut:
    """Fetch full details for a single tenant-owned plantation."""
    plantation = get_org_plantation(db, current_user.organization_id, plantation_id)
    return _serialize_plantation(db, plantation)


@router.patch("/plantations/{plantation_id}", response_model=PlantationOut)
def update_plantation(
    plantation_id: uuid.UUID,
    payload: PlantationUpdate,
    current_user: User = Depends(require_roles("OWNER", "ADMIN", "ANALYST")),
    db: Session = Depends(get_db),
) -> PlantationOut:
    """Update plantation metadata or polygon geometry."""
    plantation = get_org_plantation(db, current_user.organization_id, plantation_id)

    if payload.name is not None:
        plantation.name = payload.name.strip()
    if payload.project_id is not None:
        get_org_project(db, current_user.organization_id, payload.project_id)
        plantation.project_id = payload.project_id
    if payload.commodity_code is not None:
        plantation.commodity_id = get_commodity_by_code(db, payload.commodity_code).id
    if payload.province is not None:
        plantation.province = payload.province.strip()
    if payload.regency is not None:
        plantation.regency = payload.regency.strip()
    if payload.status is not None:
        plantation.status = payload.status
    if payload.notes is not None:
        plantation.notes = payload.notes

    if payload.geojson is not None:
        try:
            norm = normalize_geojson_polygon(payload.geojson)
        except GeometryValidationError as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
        plantation.centroid = norm.centroid_wkt
        plantation.boundary = norm.wkt
        plantation.area_hectares = norm.area_hectares

        primary_area = db.scalar(
            select(MonitoringArea)
            .where(
                MonitoringArea.plantation_id == plantation.id,
                MonitoringArea.organization_id == current_user.organization_id,
            )
            .order_by(MonitoringArea.created_at.asc())
            .limit(1)
        )
        if primary_area is not None:
            if primary_area.geometry != norm.wkt:
                clear_stale_area_analyses(db, current_user.organization_id, primary_area.id)
            primary_area.geometry = norm.wkt
            primary_area.area_hectares = norm.area_hectares
            primary_area.geojson_raw = norm.geojson
        else:
            db.add(
                MonitoringArea(
                    organization_id=current_user.organization_id,
                    plantation_id=plantation.id,
                    name=f"{plantation.name} — Primary Block",
                    block_code="BLK-A",
                    geometry=norm.wkt,
                    area_hectares=norm.area_hectares,
                    geojson_raw=norm.geojson,
                )
            )

    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="PLANTATION_UPDATED",
        resource_type="plantation",
        resource_id=str(plantation.id),
    )
    db.commit()
    db.refresh(plantation)
    return _serialize_plantation(db, plantation)


@router.delete("/plantations/{plantation_id}", response_model=MessageResponse)
def delete_plantation(
    plantation_id: uuid.UUID,
    current_user: User = Depends(require_roles("OWNER", "ADMIN")),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Delete a plantation and its monitoring areas (OWNER/ADMIN only)."""
    plantation = get_org_plantation(db, current_user.organization_id, plantation_id)
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="PLANTATION_DELETED",
        resource_type="plantation",
        resource_id=str(plantation.id),
        details={"code": plantation.code},
    )
    db.delete(plantation)
    db.commit()
    return MessageResponse(message="Plantation deleted successfully.")
