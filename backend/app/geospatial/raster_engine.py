"""Geospatial raster calculation engine using Rasterio, NumPy, and Pillow."""

from dataclasses import dataclass
from io import BytesIO
from typing import Optional

import numpy as np
import rasterio
from PIL import Image
from rasterio.transform import from_bounds
from shapely.geometry import MultiPolygon, Polygon

PROCESSING_VERSION = "teravix-geo-1.0.0"

# Sentinel-2 L2A Scene Classification Layer (SCL) classes excluded from valid vegetation pixels:
# 0 = No Data, 1 = Saturated/Defective, 3 = Cloud Shadows,
# 8 = Cloud Medium Prob, 9 = Cloud High Prob, 10 = Thin Cirrus
INVALID_SCL_CLASSES = (0, 1, 3, 8, 9, 10)


@dataclass(frozen=True)
class VegetationThresholds:
    high_min: float = 0.60
    moderate_min: float = 0.40
    low_min: float = 0.20


@dataclass
class RasterAnalysisMetrics:
    ndvi_mean: float
    ndvi_min: float
    ndvi_max: float
    ndvi_std: float
    ndmi_mean: float
    ndmi_min: float
    ndmi_max: float
    valid_pixel_pct: float
    cloud_cover_pct: float
    high_veg_ha: float
    moderate_veg_ha: float
    low_veg_ha: float
    non_veg_ha: float
    data_quality: str
    ndvi_array: np.ndarray
    ndmi_array: np.ndarray
    valid_mask: np.ndarray
    ndvi_geotiff_bytes: bytes
    ndmi_geotiff_bytes: bytes
    ndvi_preview_png: bytes
    ndmi_preview_png: bytes


def compute_ndvi(nir: np.ndarray, red: np.ndarray, valid_mask: np.ndarray) -> np.ndarray:
    """Compute NDVI = (NIR - RED) / (NIR + RED) with division-by-zero and invalid-pixel protection."""
    nir_f = nir.astype(np.float32)
    red_f = red.astype(np.float32)
    denom = nir_f + red_f
    safe_mask = valid_mask & np.isfinite(nir_f) & np.isfinite(red_f) & (np.abs(denom) > 1e-6)
    ndvi = np.full(nir_f.shape, np.nan, dtype=np.float32)
    ndvi[safe_mask] = np.clip((nir_f[safe_mask] - red_f[safe_mask]) / denom[safe_mask], -1.0, 1.0)
    return ndvi


def compute_ndmi(nir: np.ndarray, swir: np.ndarray, valid_mask: np.ndarray) -> np.ndarray:
    """Compute NDMI = (NIR - SWIR) / (NIR + SWIR) with division-by-zero and invalid-pixel protection."""
    nir_f = nir.astype(np.float32)
    swir_f = swir.astype(np.float32)
    denom = nir_f + swir_f
    safe_mask = valid_mask & np.isfinite(nir_f) & np.isfinite(swir_f) & (np.abs(denom) > 1e-6)
    ndmi = np.full(nir_f.shape, np.nan, dtype=np.float32)
    ndmi[safe_mask] = np.clip((nir_f[safe_mask] - swir_f[safe_mask]) / denom[safe_mask], -1.0, 1.0)
    return ndmi


def classify_vegetation_areas(
    ndvi: np.ndarray,
    total_area_ha: float,
    thresholds: VegetationThresholds = VegetationThresholds(),
) -> tuple[float, float, float, float]:
    """Classify valid NDVI pixels into 4 vegetation classes and compute area in hectares."""
    valid_vals = ndvi[np.isfinite(ndvi)]
    if valid_vals.size == 0 or total_area_ha <= 0:
        return 0.0, 0.0, 0.0, 0.0

    n = float(valid_vals.size)
    high_cnt = float(np.sum(valid_vals >= thresholds.high_min))
    mod_cnt = float(np.sum((valid_vals >= thresholds.moderate_min) & (valid_vals < thresholds.high_min)))
    low_cnt = float(np.sum((valid_vals >= thresholds.low_min) & (valid_vals < thresholds.moderate_min)))
    non_cnt = float(np.sum(valid_vals < thresholds.low_min))

    high_ha = round((high_cnt / n) * total_area_ha, 4)
    mod_ha = round((mod_cnt / n) * total_area_ha, 4)
    low_ha = round((low_cnt / n) * total_area_ha, 4)
    non_ha = round(max(0.0, total_area_ha - high_ha - mod_ha - low_ha), 4)
    # Keep exact sum aligned with total_area_ha if non_cnt == 0
    if non_cnt == 0 and (high_ha + mod_ha + low_ha) > 0:
        non_ha = 0.0
    return high_ha, mod_ha, low_ha, non_ha


def _encode_singleband_geotiff(array: np.ndarray, bbox: list[float]) -> bytes:
    height, width = array.shape
    transform = from_bounds(bbox[0], bbox[1], bbox[2], bbox[3], width, height)
    buf = BytesIO()
    with rasterio.MemoryFile() as memfile:
        with memfile.open(
            driver="GTiff",
            height=height,
            width=width,
            count=1,
            dtype="float32",
            crs="EPSG:4326",
            transform=transform,
            nodata=np.nan,
        ) as dst:
            dst.write(array.astype(np.float32), 1)
        buf.write(memfile.read())
    return buf.getvalue()


def _render_index_png(array: np.ndarray, mode: str = "NDVI") -> bytes:
    """Render an RGBA false-color PNG visualization of NDVI or NDMI."""
    h, w = array.shape
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    valid = np.isfinite(array)
    vals = np.clip(array, -0.2, 0.9)

    if mode == "NDVI":
        # Color ramp: Critical (#D9534F) -> Warning (#E58B45) -> Moderate (#E4B84A) -> Healthy (#21B58A) -> Dense (#187A5A)
        t = np.clip((vals - 0.1) / 0.75, 0.0, 1.0)
        r = np.where(t < 0.5, 217 - (t / 0.5) * (217 - 228), 228 - ((t - 0.5) / 0.5) * (228 - 24))
        g = np.where(t < 0.5, 83 + (t / 0.5) * (184 - 83), 184 - ((t - 0.5) / 0.5) * (184 - 122))
        b = np.where(t < 0.5, 79 - (t / 0.5) * (79 - 74), 74 + ((t - 0.5) / 0.5) * (90 - 74))
    else:
        # NDMI moisture ramp: Dry (#E58B45) -> Moderate (#E4B84A) -> Moist (#21B58A) -> Saturated (#142B45)
        t = np.clip((vals + 0.1) / 0.65, 0.0, 1.0)
        r = np.where(t < 0.5, 229 - (t / 0.5) * (229 - 33), 33 - ((t - 0.5) / 0.5) * (33 - 20))
        g = np.where(t < 0.5, 139 + (t / 0.5) * (181 - 139), 181 - ((t - 0.5) / 0.5) * (181 - 75))
        b = np.where(t < 0.5, 69 + (t / 0.5) * (138 - 69), 138 + ((t - 0.5) / 0.5) * (180 - 138))

    rgba[..., 0] = np.where(valid, np.clip(r, 0, 255), 0).astype(np.uint8)
    rgba[..., 1] = np.where(valid, np.clip(g, 0, 255), 0).astype(np.uint8)
    rgba[..., 2] = np.where(valid, np.clip(b, 0, 255), 0).astype(np.uint8)
    rgba[..., 3] = np.where(valid, 215, 0).astype(np.uint8)

    img = Image.fromarray(rgba, mode="RGBA")
    out = BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


def process_multiband_geotiff(
    geotiff_bytes: bytes,
    *,
    bbox: list[float],
    total_area_ha: float,
    thresholds: VegetationThresholds = VegetationThresholds(),
    is_demo: bool = False,
) -> RasterAnalysisMetrics:
    """Read a 5-band Sentinel-2 GeoTIFF (B04, B08, B11, SCL, dataMask) and compute NDVI & NDMI."""
    with rasterio.MemoryFile(geotiff_bytes) as memfile:
        with memfile.open() as src:
            b04 = src.read(1).astype(np.float32)
            b08 = src.read(2).astype(np.float32)
            b11 = src.read(3).astype(np.float32)
            scl = src.read(4).astype(np.int32)
            data_mask = src.read(5) if src.count >= 5 else np.ones_like(b04, dtype=np.float32)

    aoi_mask = (data_mask > 0.5) & np.isfinite(b04) & np.isfinite(b08) & np.isfinite(b11)
    cloud_or_invalid = np.isin(scl, INVALID_SCL_CLASSES)
    valid_mask = aoi_mask & (~cloud_or_invalid)

    aoi_pixels = int(np.sum(aoi_mask))
    valid_pixels = int(np.sum(valid_mask))
    cloud_pixels = int(np.sum(aoi_mask & np.isin(scl, (3, 8, 9, 10))))

    valid_pixel_pct = round((valid_pixels / aoi_pixels) * 100.0, 2) if aoi_pixels > 0 else 0.0
    cloud_cover_pct = round((cloud_pixels / aoi_pixels) * 100.0, 2) if aoi_pixels > 0 else 100.0

    ndvi = compute_ndvi(b08, b04, valid_mask)
    ndmi = compute_ndmi(b08, b11, valid_mask)

    valid_ndvi = ndvi[np.isfinite(ndvi)]
    valid_ndmi = ndmi[np.isfinite(ndmi)]

    if valid_ndvi.size == 0:
        raise ValueError("No valid cloud-free pixels remain within the monitoring area after masking.")

    ndvi_mean = round(float(np.mean(valid_ndvi)), 4)
    ndvi_min = round(float(np.min(valid_ndvi)), 4)
    ndvi_max = round(float(np.max(valid_ndvi)), 4)
    ndvi_std = round(float(np.std(valid_ndvi)), 4)

    if valid_ndmi.size > 0:
        ndmi_mean = round(float(np.mean(valid_ndmi)), 4)
        ndmi_min = round(float(np.min(valid_ndmi)), 4)
        ndmi_max = round(float(np.max(valid_ndmi)), 4)
    else:
        ndmi_mean = ndmi_min = ndmi_max = 0.0

    high_ha, mod_ha, low_ha, non_ha = classify_vegetation_areas(ndvi, total_area_ha, thresholds)

    if is_demo:
        quality = "DEMO_SYNTHETIC"
    elif cloud_cover_pct <= 10.0 and valid_pixel_pct >= 85.0:
        quality = "HIGH"
    elif cloud_cover_pct <= 25.0 and valid_pixel_pct >= 65.0:
        quality = "GOOD"
    elif valid_pixel_pct >= 40.0:
        quality = "MODERATE"
    else:
        quality = "LOW_CLOUD_AFFECTED"

    return RasterAnalysisMetrics(
        ndvi_mean=ndvi_mean,
        ndvi_min=ndvi_min,
        ndvi_max=ndvi_max,
        ndvi_std=ndvi_std,
        ndmi_mean=ndmi_mean,
        ndmi_min=ndmi_min,
        ndmi_max=ndmi_max,
        valid_pixel_pct=valid_pixel_pct,
        cloud_cover_pct=cloud_cover_pct,
        high_veg_ha=high_ha,
        moderate_veg_ha=mod_ha,
        low_veg_ha=low_ha,
        non_veg_ha=non_ha,
        data_quality=quality,
        ndvi_array=ndvi,
        ndmi_array=ndmi,
        valid_mask=valid_mask,
        ndvi_geotiff_bytes=_encode_singleband_geotiff(ndvi, bbox),
        ndmi_geotiff_bytes=_encode_singleband_geotiff(ndmi, bbox),
        ndvi_preview_png=_render_index_png(ndvi, mode="NDVI"),
        ndmi_preview_png=_render_index_png(ndmi, mode="NDMI"),
    )
