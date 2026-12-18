"""Shared vegetation analysis & satellite observation execution service."""

import uuid
from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.geospatial.geometry import normalize_geojson_polygon
from app.geospatial.raster_engine import (
    PROCESSING_VERSION,
    VegetationThresholds,
    process_multiband_geotiff,
)
from app.integrations.sentinel_hub import (
    DemoSatelliteProvider,
    SentinelHubClient,
    resolve_satellite_provider,
)
from app.models.analysis import VegetationIndex, VegetationObservation
from app.models.plantation import MonitoringArea, Plantation
from app.models.reporting import MonitoringAlert
from app.models.satellite import SatelliteAsset, SatelliteScene
from app.schemas.common import ThresholdConfig
from app.services.storage import LocalObjectStorage


def run_area_satellite_analysis(
    db: Session,
    *,
    organization_id: uuid.UUID,
    area: MonitoringArea,
    plantation: Plantation,
    observation_date: date,
    max_cloud_cover_pct: float = 30.0,
    thresholds: Optional[ThresholdConfig] = None,
    index_code: str = "NDVI",
) -> tuple[VegetationObservation, SatelliteScene, SatelliteAsset]:
    """Fetch Sentinel-2 (or isolated DEMO) imagery, run Rasterio/NumPy analysis, store assets & observation."""
    provider, data_mode = resolve_satellite_provider()
    norm = normalize_geojson_polygon(area.geojson_raw)
    thresh_obj = VegetationThresholds(
        high_min=(thresholds.high_min if thresholds else area.thresholds_json.get("high_min", 0.60)),
        moderate_min=(thresholds.moderate_min if thresholds else area.thresholds_json.get("moderate_min", 0.40)),
        low_min=(thresholds.low_min if thresholds else area.thresholds_json.get("low_min", 0.20)),
    )

    if isinstance(provider, SentinelHubClient):
        raw_tiff = provider.fetch_multiband_geotiff(
            geojson_geometry=norm.geojson,
            bbox=norm.bbox,
            observation_date=observation_date,
            max_cloud_cover_pct=max_cloud_cover_pct,
        )
        source_label = "Sentinel-2 L2A (Sentinel Hub)"
        provider_name = "SENTINEL_HUB"
    else:
        assert isinstance(provider, DemoSatelliteProvider)
        raw_tiff = provider.generate_synthetic_multiband_geotiff(
            geojson_geometry=norm.geojson,
            bbox=norm.bbox,
            observation_date=observation_date,
        )
        source_label = "Sentinel-2 L2A (DEMO SYNTHETIC)"
        provider_name = "DEMO_SYNTHETIC_SENTINEL2"

    metrics = process_multiband_geotiff(
        raw_tiff,
        bbox=norm.bbox,
        total_area_ha=area.area_hectares,
        thresholds=thresh_obj,
        is_demo=(data_mode == "DEMO"),
    )

    scene_identifier = f"{data_mode}_{area.id}_{observation_date.strftime('%Y%m%d')}_{uuid.uuid4().hex[:6]}"
    scene = SatelliteScene(
        organization_id=organization_id,
        provider=provider_name,
        collection="sentinel-2-l2a",
        scene_id=scene_identifier,
        acquisition_date=datetime(
            observation_date.year, observation_date.month, observation_date.day, 2, 45, 0, tzinfo=timezone.utc
        ),
        cloud_cover_pct=metrics.cloud_cover_pct,
        footprint=norm.wkt,
        bbox_json=norm.bbox,
        data_mode=data_mode,
        metadata_json={"area_id": str(area.id), "valid_pixel_pct": metrics.valid_pixel_pct},
    )
    db.add(scene)
    db.flush()

    storage = LocalObjectStorage()
    ndvi_tif_path, ndvi_tif_size = storage.save_bytes(
        organization_id=organization_id,
        folder="rasters",
        filename=f"{scene.id}_ndvi.tif",
        data=metrics.ndvi_geotiff_bytes,
    )
    ndmi_tif_path, ndmi_tif_size = storage.save_bytes(
        organization_id=organization_id,
        folder="rasters",
        filename=f"{scene.id}_ndmi.tif",
        data=metrics.ndmi_geotiff_bytes,
    )
    ndvi_png_path, ndvi_png_size = storage.save_bytes(
        organization_id=organization_id,
        folder="previews",
        filename=f"{scene.id}_ndvi.png",
        data=metrics.ndvi_preview_png,
    )
    ndmi_png_path, ndmi_png_size = storage.save_bytes(
        organization_id=organization_id,
        folder="previews",
        filename=f"{scene.id}_ndmi.png",
        data=metrics.ndmi_preview_png,
    )

    ndvi_tif_asset = SatelliteAsset(
        organization_id=organization_id,
        scene_id=scene.id,
        area_id=area.id,
        asset_type="NDVI_GEOTIFF",
        storage_backend="LOCAL",
        storage_path=ndvi_tif_path,
        content_type="image/tiff",
        file_size_bytes=ndvi_tif_size,
        data_mode=data_mode,
    )
    ndmi_tif_asset = SatelliteAsset(
        organization_id=organization_id,
        scene_id=scene.id,
        area_id=area.id,
        asset_type="NDMI_GEOTIFF",
        storage_backend="LOCAL",
        storage_path=ndmi_tif_path,
        content_type="image/tiff",
        file_size_bytes=ndmi_tif_size,
        data_mode=data_mode,
    )
    ndvi_png_asset = SatelliteAsset(
        organization_id=organization_id,
        scene_id=scene.id,
        area_id=area.id,
        asset_type="NDVI_PREVIEW",
        storage_backend="LOCAL",
        storage_path=ndvi_png_path,
        content_type="image/png",
        file_size_bytes=ndvi_png_size,
        data_mode=data_mode,
    )
    ndmi_png_asset = SatelliteAsset(
        organization_id=organization_id,
        scene_id=scene.id,
        area_id=area.id,
        asset_type="NDMI_PREVIEW",
        storage_backend="LOCAL",
        storage_path=ndmi_png_path,
        content_type="image/png",
        file_size_bytes=ndmi_png_size,
        data_mode=data_mode,
    )
    db.add_all([ndvi_tif_asset, ndmi_tif_asset, ndvi_png_asset, ndmi_png_asset])
    db.flush()

    veg_index = db.scalar(select(VegetationIndex).where(VegetationIndex.code == index_code.upper()))
    obs = VegetationObservation(
        organization_id=organization_id,
        plantation_id=plantation.id,
        area_id=area.id,
        scene_id=scene.id,
        index_id=veg_index.id if veg_index else None,
        observation_date=observation_date,
        source=source_label,
        processing_version=PROCESSING_VERSION,
        data_mode=data_mode,
        data_quality=metrics.data_quality,
        cloud_cover_pct=metrics.cloud_cover_pct,
        valid_pixel_pct=metrics.valid_pixel_pct,
        ndvi_mean=metrics.ndvi_mean,
        ndvi_min=metrics.ndvi_min,
        ndvi_max=metrics.ndvi_max,
        ndvi_std=metrics.ndvi_std,
        ndmi_mean=metrics.ndmi_mean,
        ndmi_min=metrics.ndmi_min,
        ndmi_max=metrics.ndmi_max,
        high_veg_ha=metrics.high_veg_ha,
        moderate_veg_ha=metrics.moderate_veg_ha,
        low_veg_ha=metrics.low_veg_ha,
        non_veg_ha=metrics.non_veg_ha,
        thresholds_json={
            "high_min": thresh_obj.high_min,
            "moderate_min": thresh_obj.moderate_min,
            "low_min": thresh_obj.low_min,
        },
        raster_asset_id=ndvi_png_asset.id if index_code.upper() == "NDVI" else ndmi_png_asset.id,
    )
    db.add(obs)

    # Update plantation health status based on latest NDVI observation
    if metrics.ndvi_mean >= 0.60:
        plantation.status = "HEALTHY"
    elif metrics.ndvi_mean >= 0.45:
        plantation.status = "MODERATE"
    elif metrics.ndvi_mean >= 0.30:
        plantation.status = "WARNING"
    else:
        plantation.status = "CRITICAL"

    if metrics.ndvi_mean < 0.45:
        db.add(
            MonitoringAlert(
                organization_id=organization_id,
                plantation_id=plantation.id,
                area_id=area.id,
                severity="WARNING" if metrics.ndvi_mean >= 0.30 else "CRITICAL",
                title=f"Low Canopy Index Observed — {plantation.name}",
                message=(
                    f"[{data_mode}] Observed NDVI mean {metrics.ndvi_mean:.3f} on {observation_date.isoformat()} "
                    f"with {metrics.cloud_cover_pct:.1f}% cloud cover."
                ),
            )
        )

    db.flush()
    return obs, scene, (ndvi_png_asset if index_code.upper() == "NDVI" else ndmi_png_asset)
