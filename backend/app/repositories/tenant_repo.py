"""Tenant-isolated repository lookup helpers."""

import uuid

from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.analysis import ChangeDetectionJob, VegetationObservation
from app.models.plantation import Commodity, MonitoringArea, Plantation
from app.models.reporting import MonitoringAlert, Report
from app.models.satellite import SatelliteAsset, SatelliteScene
from app.models.tenant import MonitoringProject


def get_org_project(db: Session, organization_id: uuid.UUID, project_id: uuid.UUID) -> MonitoringProject:
    project = db.scalar(
        select(MonitoringProject).where(
            MonitoringProject.id == project_id,
            MonitoringProject.organization_id == organization_id,
        )
    )
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Monitoring project not found.")
    return project


def get_org_plantation(db: Session, organization_id: uuid.UUID, plantation_id: uuid.UUID) -> Plantation:
    plantation = db.scalar(
        select(Plantation).where(
            Plantation.id == plantation_id,
            Plantation.organization_id == organization_id,
        )
    )
    if plantation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plantation not found.")
    return plantation


def get_org_area(db: Session, organization_id: uuid.UUID, area_id: uuid.UUID) -> MonitoringArea:
    area = db.scalar(
        select(MonitoringArea).where(
            MonitoringArea.id == area_id,
            MonitoringArea.organization_id == organization_id,
        )
    )
    if area is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Monitoring area not found.")
    return area


def get_commodity_by_code(db: Session, code: str) -> Commodity:
    commodity = db.scalar(select(Commodity).where(Commodity.code == code.upper()))
    if commodity is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported commodity code '{code}'. Supported commodities: COCONUT, COFFEE.",
        )
    return commodity


def get_org_scene(db: Session, organization_id: uuid.UUID, scene_uuid: uuid.UUID) -> SatelliteScene:
    scene = db.scalar(
        select(SatelliteScene).where(
            SatelliteScene.id == scene_uuid,
            SatelliteScene.organization_id == organization_id,
        )
    )
    if scene is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Satellite scene not found.")
    return scene


def get_org_asset(db: Session, organization_id: uuid.UUID, asset_id: uuid.UUID) -> SatelliteAsset:
    asset = db.scalar(
        select(SatelliteAsset).where(
            SatelliteAsset.id == asset_id,
            SatelliteAsset.organization_id == organization_id,
        )
    )
    if asset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Satellite asset not found.")
    return asset


def get_org_change_job(db: Session, organization_id: uuid.UUID, job_id: uuid.UUID) -> ChangeDetectionJob:
    job = db.scalar(
        select(ChangeDetectionJob).where(
            ChangeDetectionJob.id == job_id,
            ChangeDetectionJob.organization_id == organization_id,
        )
    )
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Change detection job not found.")
    return job


def get_org_report(db: Session, organization_id: uuid.UUID, report_id: uuid.UUID) -> Report:
    report = db.scalar(
        select(Report).where(
            Report.id == report_id,
            Report.organization_id == organization_id,
        )
    )
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")
    return report


def get_org_alert(db: Session, organization_id: uuid.UUID, alert_id: uuid.UUID) -> MonitoringAlert:
    alert = db.scalar(
        select(MonitoringAlert).where(
            MonitoringAlert.id == alert_id,
            MonitoringAlert.organization_id == organization_id,
        )
    )
    if alert is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    return alert


def clear_stale_area_analyses(db: Session, organization_id: uuid.UUID, area_id: uuid.UUID) -> None:
    """Remove observations and change-detection jobs tied to an outdated polygon boundary."""
    db.execute(
        delete(ChangeDetectionJob).where(
            ChangeDetectionJob.organization_id == organization_id,
            ChangeDetectionJob.area_id == area_id,
        )
    )
    db.execute(
        delete(VegetationObservation).where(
            VegetationObservation.organization_id == organization_id,
            VegetationObservation.area_id == area_id,
        )
    )
