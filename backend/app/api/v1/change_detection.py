"""Change detection endpoints comparing two observation dates."""

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.analysis.change_detection import compute_change_detection
from app.analysis.service import run_area_satellite_analysis
from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models.analysis import ChangeDetectionJob, ChangeDetectionResult, VegetationObservation
from app.models.plantation import MonitoringArea
from app.models.satellite import SatelliteAsset
from app.models.tenant import User
from app.repositories.tenant_repo import get_org_area, get_org_change_job, get_org_plantation
from app.schemas.analysis import ChangeDetectionJobOut, ChangeDetectionRequest
from app.services.audit import record_audit_log
from app.services.storage import LocalObjectStorage

router = APIRouter(prefix="/change-detection", tags=["Change Detection"])


def _get_or_compute_observation(
    db: Session,
    *,
    organization_id: uuid.UUID,
    area: MonitoringArea,
    plantation,
    target_date,
) -> VegetationObservation:
    obs = db.scalar(
        select(VegetationObservation)
        .where(
            VegetationObservation.organization_id == organization_id,
            VegetationObservation.area_id == area.id,
            VegetationObservation.observation_date == target_date,
        )
        .order_by(VegetationObservation.created_at.desc())
        .limit(1)
    )
    if obs is not None:
        return obs

    obs, _scene, _asset = run_area_satellite_analysis(
        db,
        organization_id=organization_id,
        area=area,
        plantation=plantation,
        observation_date=target_date,
        index_code="NDVI",
    )
    return obs


def _load_ndvi_geotiff_bytes(db: Session, obs: VegetationObservation) -> Optional[bytes]:
    if not obs.scene_id:
        return None
    asset = db.scalar(
        select(SatelliteAsset).where(
            SatelliteAsset.organization_id == obs.organization_id,
            SatelliteAsset.scene_id == obs.scene_id,
            SatelliteAsset.asset_type == "NDVI_GEOTIFF",
        )
    )
    if asset is None:
        return None
    try:
        return LocalObjectStorage().read_bytes(asset.storage_path)
    except FileNotFoundError:
        return None


@router.get("", response_model=list[ChangeDetectionJobOut])
def list_change_detection_jobs(
    plantation_id: Optional[uuid.UUID] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ChangeDetectionJobOut]:
    """List change detection jobs for the current organization."""
    stmt = select(ChangeDetectionJob).where(
        ChangeDetectionJob.organization_id == current_user.organization_id
    )
    if plantation_id is not None:
        stmt = stmt.where(ChangeDetectionJob.plantation_id == plantation_id)
    jobs = db.scalars(stmt.order_by(ChangeDetectionJob.created_at.desc()).limit(30)).all()
    return [ChangeDetectionJobOut.model_validate(j) for j in jobs]


@router.post("", response_model=ChangeDetectionJobOut, status_code=status.HTTP_201_CREATED)
def run_change_detection(
    payload: ChangeDetectionRequest,
    current_user: User = Depends(require_roles("OWNER", "ADMIN", "ANALYST")),
    db: Session = Depends(get_db),
) -> ChangeDetectionJobOut:
    """Compare two observation dates for a plantation/area and quantify vegetation change."""
    if payload.comparison_date <= payload.baseline_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="comparison_date must be later than baseline_date.",
        )

    plantation = get_org_plantation(db, current_user.organization_id, payload.plantation_id)
    if payload.area_id:
        area = get_org_area(db, current_user.organization_id, payload.area_id)
        if area.plantation_id != plantation.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Monitoring area does not belong to the specified plantation.",
            )
    else:
        area = db.scalar(
            select(MonitoringArea)
            .where(
                MonitoringArea.organization_id == current_user.organization_id,
                MonitoringArea.plantation_id == plantation.id,
            )
            .order_by(MonitoringArea.created_at.asc())
            .limit(1)
        )
        if area is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Plantation has no polygon monitoring area yet. Draw or upload GeoJSON first.",
            )

    baseline_obs = _get_or_compute_observation(
        db,
        organization_id=current_user.organization_id,
        area=area,
        plantation=plantation,
        target_date=payload.baseline_date,
    )
    comparison_obs = _get_or_compute_observation(
        db,
        organization_id=current_user.organization_id,
        area=area,
        plantation=plantation,
        target_date=payload.comparison_date,
    )

    data_mode = "DEMO" if "DEMO" in (baseline_obs.data_mode, comparison_obs.data_mode) else "LIVE"
    calc = compute_change_detection(
        area_hectares=area.area_hectares,
        baseline_ndvi_mean=baseline_obs.ndvi_mean or 0.0,
        comparison_ndvi_mean=comparison_obs.ndvi_mean or 0.0,
        decline_threshold=payload.decline_threshold,
        improvement_threshold=payload.improvement_threshold,
        baseline_raster_bytes=_load_ndvi_geotiff_bytes(db, baseline_obs),
        comparison_raster_bytes=_load_ndvi_geotiff_bytes(db, comparison_obs),
        data_mode=data_mode,
    )

    job = ChangeDetectionJob(
        organization_id=current_user.organization_id,
        plantation_id=plantation.id,
        area_id=area.id,
        baseline_observation_id=baseline_obs.id,
        comparison_observation_id=comparison_obs.id,
        baseline_date=payload.baseline_date,
        comparison_date=payload.comparison_date,
        decline_threshold=payload.decline_threshold,
        improvement_threshold=payload.improvement_threshold,
        status="COMPLETED",
        data_mode=data_mode,
        created_by=current_user.id,
    )
    db.add(job)
    db.flush()

    result = ChangeDetectionResult(
        organization_id=current_user.organization_id,
        job_id=job.id,
        baseline_ndvi_mean=calc.baseline_ndvi_mean,
        comparison_ndvi_mean=calc.comparison_ndvi_mean,
        ndvi_delta_mean=calc.ndvi_delta_mean,
        percentage_change=calc.percentage_change,
        improved_area_ha=calc.improved_area_ha,
        stable_area_ha=calc.stable_area_ha,
        declined_area_ha=calc.declined_area_ha,
        change_direction=calc.change_direction,
        summary_note=calc.summary_note,
        spatial_diff_json=calc.spatial_diff_json,
    )
    db.add(result)

    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="CHANGE_DETECTION_EXECUTED",
        resource_type="change_detection_job",
        resource_id=str(job.id),
        details={"direction": calc.change_direction, "delta": calc.ndvi_delta_mean},
    )
    db.commit()
    db.refresh(job)
    return ChangeDetectionJobOut.model_validate(job)


@router.get("/{job_id}", response_model=ChangeDetectionJobOut)
def get_change_detection_job(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChangeDetectionJobOut:
    """Get a single change detection job and its calculated result."""
    job = get_org_change_job(db, current_user.organization_id, job_id)
    return ChangeDetectionJobOut.model_validate(job)
