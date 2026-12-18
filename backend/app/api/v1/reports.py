"""Monitoring report generation (PDF & CSV) and retrieval endpoints."""

import math
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_organization, get_current_user, require_roles
from app.core.config import get_settings
from app.core.database import get_db
from app.models.analysis import ChangeDetectionJob, VegetationObservation
from app.models.plantation import Commodity, Plantation
from app.models.reporting import Report
from app.models.tenant import Organization, User
from app.repositories.tenant_repo import get_org_plantation, get_org_report
from app.reports.generator import generate_csv_report, generate_pdf_report
from app.schemas.common import PaginatedResponse
from app.schemas.reporting import ReportGenerateRequest, ReportOut
from app.services.audit import record_audit_log
from app.services.storage import LocalObjectStorage

router = APIRouter(prefix="/reports", tags=["Monitoring Reports"])


def _serialize_report(db: Session, r: Report) -> ReportOut:
    settings = get_settings()
    plantation = db.scalar(select(Plantation).where(Plantation.id == r.plantation_id))
    return ReportOut(
        id=r.id,
        organization_id=r.organization_id,
        plantation_id=r.plantation_id,
        plantation_name=plantation.name if plantation else None,
        title=r.title,
        report_format=r.report_format,
        date_from=r.date_from,
        date_to=r.date_to,
        file_path=r.file_path,
        file_size_bytes=r.file_size_bytes,
        data_mode=r.data_mode,
        summary_json=r.summary_json,
        download_url=f"{settings.API_V1_PREFIX}/reports/{r.id}/download",
        created_at=r.created_at,
    )


@router.post("/generate", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
def generate_report(
    payload: ReportGenerateRequest,
    current_user: User = Depends(require_roles("OWNER", "ADMIN", "ANALYST")),
    organization: Organization = Depends(get_current_organization),
    db: Session = Depends(get_db),
) -> ReportOut:
    """Generate and store a PDF or CSV plantation monitoring report."""
    if payload.date_to < payload.date_from:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="date_to must be greater than or equal to date_from.",
        )

    plantation = get_org_plantation(db, current_user.organization_id, payload.plantation_id)
    commodity = db.scalar(select(Commodity).where(Commodity.id == plantation.commodity_id))

    observations = db.scalars(
        select(VegetationObservation)
        .where(
            VegetationObservation.organization_id == current_user.organization_id,
            VegetationObservation.plantation_id == plantation.id,
            VegetationObservation.observation_date >= payload.date_from,
            VegetationObservation.observation_date <= payload.date_to,
        )
        .order_by(VegetationObservation.observation_date.asc())
    ).all()

    change_jobs = db.scalars(
        select(ChangeDetectionJob)
        .where(
            ChangeDetectionJob.organization_id == current_user.organization_id,
            ChangeDetectionJob.plantation_id == plantation.id,
        )
        .order_by(ChangeDetectionJob.created_at.desc())
    ).all()

    obs_dicts = [
        {
            "observation_date": o.observation_date.isoformat(),
            "source": o.source,
            "data_mode": o.data_mode,
            "data_quality": o.data_quality,
            "cloud_cover_pct": o.cloud_cover_pct,
            "valid_pixel_pct": o.valid_pixel_pct,
            "ndvi_mean": o.ndvi_mean,
            "ndvi_min": o.ndvi_min,
            "ndvi_max": o.ndvi_max,
            "ndmi_mean": o.ndmi_mean,
            "high_veg_ha": o.high_veg_ha,
            "moderate_veg_ha": o.moderate_veg_ha,
            "low_veg_ha": o.low_veg_ha,
            "non_veg_ha": o.non_veg_ha,
        }
        for o in observations
    ]

    cd_dicts = []
    for job in change_jobs:
        if job.result:
            cd_dicts.append(
                {
                    "baseline_date": job.baseline_date.isoformat(),
                    "comparison_date": job.comparison_date.isoformat(),
                    "baseline_ndvi_mean": job.result.baseline_ndvi_mean,
                    "comparison_ndvi_mean": job.result.comparison_ndvi_mean,
                    "ndvi_delta_mean": job.result.ndvi_delta_mean,
                    "percentage_change": job.result.percentage_change,
                    "improved_area_ha": job.result.improved_area_ha,
                    "stable_area_ha": job.result.stable_area_ha,
                    "declined_area_ha": job.result.declined_area_ha,
                    "change_direction": job.result.change_direction,
                    "summary_note": job.result.summary_note,
                }
            )

    data_mode = "DEMO" if any(o.data_mode == "DEMO" for o in observations) else "LIVE"
    title = payload.title or f"{plantation.name} — Monitoring Report ({payload.date_from} to {payload.date_to})"
    plantation_info = {
        "name": plantation.name,
        "code": plantation.code,
        "commodity_name": commodity.name if commodity else "Unknown",
        "province": plantation.province,
        "regency": plantation.regency,
        "area_hectares": plantation.area_hectares,
        "status": plantation.status,
    }

    if payload.report_format == "PDF":
        file_bytes = generate_pdf_report(
            title=title,
            organization_name=organization.name,
            plantation_info=plantation_info,
            observations=obs_dicts,
            change_jobs=cd_dicts,
            date_from=payload.date_from,
            date_to=payload.date_to,
            data_mode=data_mode,
        )
        ext = "pdf"
    else:
        file_bytes = generate_csv_report(
            organization_name=organization.name,
            plantation_info=plantation_info,
            observations=obs_dicts,
            change_jobs=cd_dicts,
            date_from=payload.date_from,
            date_to=payload.date_to,
            data_mode=data_mode,
        )
        ext = "csv"

    report_id = uuid.uuid4()
    rel_path, size_bytes = LocalObjectStorage().save_bytes(
        organization_id=current_user.organization_id,
        folder="reports",
        filename=f"{report_id}.{ext}",
        data=file_bytes,
    )

    ndvi_vals = [o.ndvi_mean for o in observations if o.ndvi_mean is not None]
    ndmi_vals = [o.ndmi_mean for o in observations if o.ndmi_mean is not None]
    summary_json = {
        "observations_count": len(observations),
        "change_jobs_count": len(cd_dicts),
        "period_ndvi_mean": round(sum(ndvi_vals) / len(ndvi_vals), 4) if ndvi_vals else None,
        "period_ndmi_mean": round(sum(ndmi_vals) / len(ndmi_vals), 4) if ndmi_vals else None,
        "area_hectares": plantation.area_hectares,
    }

    report = Report(
        id=report_id,
        organization_id=current_user.organization_id,
        plantation_id=plantation.id,
        created_by=current_user.id,
        title=title,
        report_format=payload.report_format,
        date_from=payload.date_from,
        date_to=payload.date_to,
        file_path=rel_path,
        file_size_bytes=size_bytes,
        data_mode=data_mode,
        summary_json=summary_json,
    )
    db.add(report)
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="REPORT_GENERATED",
        resource_type="report",
        resource_id=str(report.id),
        details={"format": payload.report_format, "plantation_id": str(plantation.id)},
    )
    db.commit()
    db.refresh(report)
    return _serialize_report(db, report)


@router.get("", response_model=PaginatedResponse[ReportOut])
def list_reports(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ReportOut]:
    """List generated monitoring reports for the authenticated organization."""
    total = db.scalar(
        select(func.count(Report.id)).where(Report.organization_id == current_user.organization_id)
    ) or 0
    rows = db.scalars(
        select(Report)
        .where(Report.organization_id == current_user.organization_id)
        .order_by(Report.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return PaginatedResponse(
        items=[_serialize_report(db, r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@router.get("/{report_id}", response_model=ReportOut)
def get_report(
    report_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReportOut:
    """Retrieve metadata for a generated report."""
    report = get_org_report(db, current_user.organization_id, report_id)
    return _serialize_report(db, report)


@router.get("/{report_id}/download")
def download_report(
    report_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Download the generated PDF or CSV report bytes."""
    report = get_org_report(db, current_user.organization_id, report_id)
    try:
        data = LocalObjectStorage().read_bytes(report.file_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report file not found.") from exc

    media_type = "application/pdf" if report.report_format == "PDF" else "text/csv"
    ext = "pdf" if report.report_format == "PDF" else "csv"
    return Response(
        content=data,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="teravix-report-{report.id}.{ext}"'},
    )
