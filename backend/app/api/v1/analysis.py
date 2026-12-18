"""NDVI and NDMI vegetation analysis endpoints."""

import uuid
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.analysis.service import run_area_satellite_analysis
from app.api.deps import get_current_user, require_roles
from app.core.config import get_settings
from app.core.database import get_db
from app.models.analysis import VegetationObservation
from app.models.tenant import User
from app.repositories.tenant_repo import get_org_area, get_org_plantation
from app.schemas.analysis import VegetationAnalysisRequest, VegetationObservationOut
from app.services.audit import record_audit_log

router = APIRouter(prefix="/analysis", tags=["Vegetation Analysis"])


def _attach_preview_url(obs: VegetationObservation) -> VegetationObservationOut:
    settings = get_settings()
    out = VegetationObservationOut.model_validate(obs)
    if obs.raster_asset_id:
        out.preview_url = f"{settings.API_V1_PREFIX}/satellite/assets/{obs.raster_asset_id}"
    return out


def _execute_index_analysis(
    db: Session,
    *,
    current_user: User,
    payload: VegetationAnalysisRequest,
    index_code: str,
) -> VegetationObservationOut:
    area = get_org_area(db, current_user.organization_id, payload.area_id)
    plantation = get_org_plantation(db, current_user.organization_id, area.plantation_id)

    obs, _scene, _asset = run_area_satellite_analysis(
        db,
        organization_id=current_user.organization_id,
        area=area,
        plantation=plantation,
        observation_date=payload.observation_date,
        max_cloud_cover_pct=payload.max_cloud_cover_pct,
        thresholds=payload.thresholds,
        index_code=index_code,
    )
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action=f"{index_code}_ANALYSIS_EXECUTED",
        resource_type="vegetation_observation",
        resource_id=str(obs.id),
        details={"area_id": str(area.id), "ndvi_mean": obs.ndvi_mean, "ndmi_mean": obs.ndmi_mean},
    )
    db.commit()
    db.refresh(obs)
    return _attach_preview_url(obs)


@router.post("/ndvi", response_model=VegetationObservationOut, status_code=status.HTTP_201_CREATED)
def analyze_ndvi(
    payload: VegetationAnalysisRequest,
    current_user: User = Depends(require_roles("OWNER", "ADMIN", "ANALYST")),
    db: Session = Depends(get_db),
) -> VegetationObservationOut:
    """Compute NDVI and 4-class vegetation distribution for a monitoring area."""
    return _execute_index_analysis(db, current_user=current_user, payload=payload, index_code="NDVI")


@router.post("/ndmi", response_model=VegetationObservationOut, status_code=status.HTTP_201_CREATED)
def analyze_ndmi(
    payload: VegetationAnalysisRequest,
    current_user: User = Depends(require_roles("OWNER", "ADMIN", "ANALYST")),
    db: Session = Depends(get_db),
) -> VegetationObservationOut:
    """Compute NDMI moisture index and vegetation statistics for a monitoring area."""
    return _execute_index_analysis(db, current_user=current_user, payload=payload, index_code="NDMI")


@router.get("/{area_id}/latest", response_model=VegetationObservationOut)
def get_latest_observation(
    area_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VegetationObservationOut:
    """Return the latest stored vegetation observation for an area."""
    get_org_area(db, current_user.organization_id, area_id)
    obs = db.scalar(
        select(VegetationObservation)
        .where(
            VegetationObservation.organization_id == current_user.organization_id,
            VegetationObservation.area_id == area_id,
        )
        .order_by(VegetationObservation.observation_date.desc(), VegetationObservation.created_at.desc())
        .limit(1)
    )
    if obs is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No vegetation observations recorded for this monitoring area yet.",
        )
    return _attach_preview_url(obs)


@router.get("/{area_id}/history", response_model=list[VegetationObservationOut])
def get_observation_history(
    area_id: uuid.UUID,
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[VegetationObservationOut]:
    """Return historical NDVI/NDMI observations for an area ordered chronologically."""
    get_org_area(db, current_user.organization_id, area_id)
    stmt = select(VegetationObservation).where(
        VegetationObservation.organization_id == current_user.organization_id,
        VegetationObservation.area_id == area_id,
    )
    if date_from:
        stmt = stmt.where(VegetationObservation.observation_date >= date_from)
    if date_to:
        stmt = stmt.where(VegetationObservation.observation_date <= date_to)

    rows = db.scalars(stmt.order_by(VegetationObservation.observation_date.asc())).all()
    return [_attach_preview_url(r) for r in rows]
