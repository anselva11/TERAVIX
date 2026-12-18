"""Satellite scene search, raster processing, and asset serving endpoints."""

import math
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.analysis.service import run_area_satellite_analysis
from app.api.deps import get_current_user, require_roles
from app.core.config import get_settings
from app.core.database import get_db
from app.geospatial.geometry import GeometryValidationError, normalize_geojson_polygon
from app.integrations.sentinel_hub import resolve_satellite_provider
from app.models.satellite import SatelliteAsset, SatelliteScene
from app.models.tenant import User
from app.repositories.tenant_repo import get_org_area, get_org_asset, get_org_plantation
from app.schemas.analysis import (
    SatelliteAssetOut,
    SatelliteProcessRequest,
    SatelliteSceneOut,
    SatelliteSearchRequest,
    VegetationObservationOut,
)
from app.schemas.common import PaginatedResponse
from app.services.audit import record_audit_log
from app.services.storage import LocalObjectStorage

router = APIRouter(prefix="/satellite", tags=["Satellite Imagery"])


@router.get("/scenes", response_model=PaginatedResponse[SatelliteSceneOut])
def list_satellite_scenes(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[SatelliteSceneOut]:
    """List cached or processed satellite scenes for the current organization."""
    total = db.scalar(
        select(func.count(SatelliteScene.id)).where(
            SatelliteScene.organization_id == current_user.organization_id
        )
    ) or 0
    rows = db.scalars(
        select(SatelliteScene)
        .where(SatelliteScene.organization_id == current_user.organization_id)
        .order_by(SatelliteScene.acquisition_date.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return PaginatedResponse(
        items=[SatelliteSceneOut.model_validate(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@router.post("/search", response_model=list[SatelliteSceneOut])
def search_satellite_scenes(
    payload: SatelliteSearchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SatelliteSceneOut]:
    """Search Sentinel-2 L2A imagery via Sentinel Hub Catalog STAC API (or isolated DEMO provider)."""
    bbox = payload.bbox
    footprint_wkt = None
    if payload.area_id:
        area = get_org_area(db, current_user.organization_id, payload.area_id)
        norm = normalize_geojson_polygon(area.geojson_raw)
        bbox = norm.bbox
        footprint_wkt = norm.wkt
    elif payload.geojson:
        try:
            norm = normalize_geojson_polygon(payload.geojson)
            bbox = norm.bbox
            footprint_wkt = norm.wkt
        except GeometryValidationError as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    if not bbox or len(bbox) != 4:
        # Default Indonesia overview bounding box
        bbox = [95.0, -11.0, 141.0, 6.0]

    provider, data_mode = resolve_satellite_provider()
    results = provider.search_scenes(
        bbox=bbox,
        date_from=payload.date_from,
        date_to=payload.date_to,
        max_cloud_cover_pct=payload.max_cloud_cover_pct,
        limit=payload.limit,
    )

    persisted: list[SatelliteScene] = []
    for item in results:
        existing = db.scalar(
            select(SatelliteScene).where(
                SatelliteScene.organization_id == current_user.organization_id,
                SatelliteScene.scene_id == item.scene_id,
            )
        )
        if existing is None:
            existing = SatelliteScene(
                organization_id=current_user.organization_id,
                provider=item.provider,
                collection=item.collection,
                scene_id=item.scene_id,
                acquisition_date=item.acquisition_date,
                cloud_cover_pct=item.cloud_cover_pct,
                footprint=footprint_wkt,
                bbox_json=item.bbox,
                data_mode=item.data_mode,
                metadata_json=item.metadata,
            )
            db.add(existing)
            db.flush()
        persisted.append(existing)

    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="SATELLITE_SEARCH",
        resource_type="satellite_scene",
        details={"count": len(persisted), "data_mode": data_mode, "bbox": bbox},
    )
    db.commit()
    return [SatelliteSceneOut.model_validate(s) for s in persisted]


@router.post("/process", response_model=VegetationObservationOut, status_code=status.HTTP_201_CREATED)
def process_satellite_imagery(
    payload: SatelliteProcessRequest,
    current_user: User = Depends(require_roles("OWNER", "ADMIN", "ANALYST")),
    db: Session = Depends(get_db),
) -> VegetationObservationOut:
    """Process Sentinel-2 L2A bands (B04, B08, B11, SCL) for a monitoring area and persist raster assets."""
    area = get_org_area(db, current_user.organization_id, payload.area_id)
    plantation = get_org_plantation(db, current_user.organization_id, area.plantation_id)

    obs, _scene, asset = run_area_satellite_analysis(
        db,
        organization_id=current_user.organization_id,
        area=area,
        plantation=plantation,
        observation_date=payload.observation_date,
        max_cloud_cover_pct=payload.max_cloud_cover_pct,
        thresholds=payload.thresholds,
        index_code="NDVI",
    )
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="SATELLITE_SCENE_PROCESSED",
        resource_type="vegetation_observation",
        resource_id=str(obs.id),
        details={"area_id": str(area.id), "data_mode": obs.data_mode, "ndvi_mean": obs.ndvi_mean},
    )
    db.commit()
    db.refresh(obs)

    settings = get_settings()
    out = VegetationObservationOut.model_validate(obs)
    out.preview_url = f"{settings.API_V1_PREFIX}/satellite/assets/{asset.id}"
    return out


@router.get("/assets", response_model=list[SatelliteAssetOut])
def list_area_assets(
    area_id: uuid.UUID = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SatelliteAssetOut]:
    """List raster & preview assets generated for a monitoring area."""
    get_org_area(db, current_user.organization_id, area_id)
    settings = get_settings()
    assets = db.scalars(
        select(SatelliteAsset)
        .where(
            SatelliteAsset.organization_id == current_user.organization_id,
            SatelliteAsset.area_id == area_id,
        )
        .order_by(SatelliteAsset.created_at.desc())
        .limit(20)
    ).all()
    out = []
    for a in assets:
        item = SatelliteAssetOut(
            id=a.id,
            scene_id=a.scene_id,
            area_id=a.area_id,
            asset_type=a.asset_type,
            storage_backend=a.storage_backend,
            storage_path=a.storage_path,
            content_type=a.content_type,
            file_size_bytes=a.file_size_bytes,
            data_mode=a.data_mode,
            download_url=f"{settings.API_V1_PREFIX}/satellite/assets/{a.id}",
        )
        out.append(item)
    return out


@router.get("/assets/{asset_id}")
def download_satellite_asset(
    asset_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Serve a stored GeoTIFF or PNG preview asset scoped to the user's organization."""
    asset = get_org_asset(db, current_user.organization_id, asset_id)
    storage = LocalObjectStorage()
    try:
        data = storage.read_bytes(asset.storage_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset file not found on storage.") from exc
    return Response(content=data, media_type=asset.content_type)
