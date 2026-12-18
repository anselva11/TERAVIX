"""Dashboard overview aggregation, notifications, and audit log endpoints."""

import uuid
from collections import defaultdict

from fastapi import APIRouter, Depends
from shapely import wkt as shapely_wkt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_organization, get_current_user, require_roles
from app.core.database import get_db
from app.models.analysis import ChangeDetectionJob, VegetationObservation
from app.models.plantation import Commodity, MonitoringArea, Plantation
from app.models.reporting import MonitoringAlert
from app.models.tenant import AuditLog, Organization, User
from app.repositories.tenant_repo import get_org_alert
from app.schemas.reporting import (
    AuditLogOut,
    DashboardOverviewOut,
    DashboardPlantationMarker,
    MonthlyTrendPoint,
    NotificationOut,
    RecentActivityItem,
    VegetationDistributionSummary,
)

router = APIRouter(tags=["Dashboard & Governance"])


@router.get("/dashboard/overview", response_model=DashboardOverviewOut)
def get_dashboard_overview(
    current_user: User = Depends(get_current_user),
    organization: Organization = Depends(get_current_organization),
    db: Session = Depends(get_db),
) -> DashboardOverviewOut:
    """Aggregate KPI metrics, monthly NDVI/NDMI trends, vegetation distribution, and map markers."""
    plantations = db.scalars(
        select(Plantation).where(Plantation.organization_id == current_user.organization_id)
    ).all()
    commodities = {c.id: c for c in db.scalars(select(Commodity)).all()}

    observations = db.scalars(
        select(VegetationObservation)
        .where(VegetationObservation.organization_id == current_user.organization_id)
        .order_by(VegetationObservation.observation_date.asc())
    ).all()

    change_jobs = db.scalars(
        select(ChangeDetectionJob)
        .where(ChangeDetectionJob.organization_id == current_user.organization_id)
        .order_by(ChangeDetectionJob.created_at.desc())
        .limit(10)
    ).all()

    latest_by_plantation: dict[uuid.UUID, VegetationObservation] = {}
    monthly_buckets: dict[str, list[VegetationObservation]] = defaultdict(list)

    for obs in observations:
        prev = latest_by_plantation.get(obs.plantation_id)
        if prev is None or obs.observation_date >= prev.observation_date:
            latest_by_plantation[obs.plantation_id] = obs
        month_key = obs.observation_date.strftime("%Y-%m")
        monthly_buckets[month_key].append(obs)

    latest_obs_list = list(latest_by_plantation.values())
    ndvi_vals = [o.ndvi_mean for o in latest_obs_list if o.ndvi_mean is not None]
    ndmi_vals = [o.ndmi_mean for o in latest_obs_list if o.ndmi_mean is not None]

    total_area_ha = round(sum(p.area_hectares for p in plantations), 2)
    avg_ndvi = round(sum(ndvi_vals) / len(ndvi_vals), 4) if ndvi_vals else None
    avg_ndmi = round(sum(ndmi_vals) / len(ndmi_vals), 4) if ndmi_vals else None

    dist = VegetationDistributionSummary(
        high_veg_ha=round(sum(o.high_veg_ha for o in latest_obs_list), 2),
        moderate_veg_ha=round(sum(o.moderate_veg_ha for o in latest_obs_list), 2),
        low_veg_ha=round(sum(o.low_veg_ha for o in latest_obs_list), 2),
        non_veg_ha=round(sum(o.non_veg_ha for o in latest_obs_list), 2),
    )

    monthly_trends: list[MonthlyTrendPoint] = []
    for m_key in sorted(monthly_buckets.keys()):
        bucket = monthly_buckets[m_key]
        m_ndvi = [o.ndvi_mean for o in bucket if o.ndvi_mean is not None]
        m_ndmi = [o.ndmi_mean for o in bucket if o.ndmi_mean is not None]
        monthly_trends.append(
            MonthlyTrendPoint(
                month=m_key,
                ndvi_mean=round(sum(m_ndvi) / len(m_ndvi), 4) if m_ndvi else 0.0,
                ndmi_mean=round(sum(m_ndmi) / len(m_ndmi), 4) if m_ndmi else 0.0,
                observations=len(bucket),
            )
        )

    imp_ha = round(sum(j.result.improved_area_ha for j in change_jobs if j.result), 2)
    dec_ha = round(sum(j.result.declined_area_ha for j in change_jobs if j.result), 2)

    markers: list[DashboardPlantationMarker] = []
    plantation_names = {p.id: p.name for p in plantations}
    for p in plantations:
        lon = lat = None
        if isinstance(p.centroid, str) and p.centroid.startswith("POINT"):
            try:
                pt = shapely_wkt.loads(p.centroid)
                lon, lat = round(pt.x, 6), round(pt.y, 6)
            except Exception:
                pass
        primary_area = db.scalar(
            select(MonitoringArea)
            .where(MonitoringArea.plantation_id == p.id, MonitoringArea.organization_id == p.organization_id)
            .limit(1)
        )
        latest_o = latest_by_plantation.get(p.id)
        comm = commodities.get(p.commodity_id)
        markers.append(
            DashboardPlantationMarker(
                id=p.id,
                name=p.name,
                code=p.code,
                commodity_code=comm.code if comm else "COCONUT",
                province=p.province,
                regency=p.regency,
                area_hectares=round(p.area_hectares, 2),
                status=p.status,
                centroid_lon=lon,
                centroid_lat=lat,
                latest_ndvi=latest_o.ndvi_mean if latest_o else None,
                latest_ndmi=latest_o.ndmi_mean if latest_o else None,
                geojson=primary_area.geojson_raw if primary_area else None,
            )
        )

    recent_activity = [
        RecentActivityItem(
            id=str(o.id),
            kind="OBSERVATION",
            title=f"{plantation_names.get(o.plantation_id, 'Plantation')} — NDVI {o.ndvi_mean:.2f}" if o.ndvi_mean is not None else "Observation",
            subtitle=f"{o.source} · Cloud {o.cloud_cover_pct:.1f}%",
            timestamp=o.created_at,
            status=o.data_quality,
            data_mode=o.data_mode,
        )
        for o in sorted(observations, key=lambda x: x.created_at, reverse=True)[:6]
    ]

    recent_changes = [
        RecentActivityItem(
            id=str(j.id),
            kind="CHANGE_DETECTION",
            title=f"{plantation_names.get(j.plantation_id, 'Plantation')} — {j.result.change_direction}" if j.result else "Change Job",
            subtitle=(
                f"{j.baseline_date} → {j.comparison_date} · ΔNDVI {j.result.ndvi_delta_mean:+.3f}"
                if j.result
                else f"{j.baseline_date} → {j.comparison_date}"
            ),
            timestamp=j.created_at,
            status=j.result.change_direction if j.result else j.status,
            data_mode=j.data_mode,
        )
        for j in change_jobs[:6]
    ]

    data_mode = "DEMO" if (observations and all(o.data_mode == "DEMO" for o in observations)) else "LIVE"
    if not observations:
        data_mode = "LIVE"

    return DashboardOverviewOut(
        organization_name=organization.name,
        data_mode=data_mode,
        total_monitored_area_ha=total_area_ha,
        total_plantations=len(plantations),
        average_ndvi=avg_ndvi,
        average_ndmi=avg_ndmi,
        vegetation_improvement_ha=imp_ha,
        vegetation_decline_ha=dec_ha,
        monthly_trends=monthly_trends,
        vegetation_distribution=dist,
        plantation_markers=markers,
        recent_activity=recent_activity,
        recent_changes=recent_changes,
    )


@router.get("/notifications", response_model=list[NotificationOut])
def list_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[NotificationOut]:
    """List monitoring alerts and notifications for the user's organization."""
    rows = db.scalars(
        select(MonitoringAlert)
        .where(MonitoringAlert.organization_id == current_user.organization_id)
        .order_by(MonitoringAlert.created_at.desc())
        .limit(25)
    ).all()
    return [NotificationOut.model_validate(r) for r in rows]


@router.patch("/notifications/{alert_id}/read", response_model=NotificationOut)
def mark_notification_read(
    alert_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationOut:
    """Mark a monitoring alert as read."""
    alert = get_org_alert(db, current_user.organization_id, alert_id)
    alert.is_read = True
    db.commit()
    db.refresh(alert)
    return NotificationOut.model_validate(alert)


@router.get("/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    current_user: User = Depends(require_roles("OWNER", "ADMIN")),
    db: Session = Depends(get_db),
) -> list[AuditLogOut]:
    """List recent security and operational audit logs (OWNER/ADMIN only)."""
    rows = db.scalars(
        select(AuditLog)
        .where(AuditLog.organization_id == current_user.organization_id)
        .order_by(AuditLog.created_at.desc())
        .limit(50)
    ).all()
    return [AuditLogOut.model_validate(r) for r in rows]
