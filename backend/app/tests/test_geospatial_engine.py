"""Unit tests for polygon validation, geodesic area, NDVI/NDMI raster engine, and change detection."""

from io import BytesIO

import numpy as np
import pytest
import rasterio
from rasterio.transform import from_bounds

from app.analysis.change_detection import compute_change_detection
from app.geospatial.geometry import GeometryValidationError, normalize_geojson_polygon
from app.geospatial.raster_engine import (
    VegetationThresholds,
    classify_vegetation_areas,
    compute_ndmi,
    compute_ndvi,
    process_multiband_geotiff,
)


def test_polygon_validation_and_geodesic_area():
    geojson = {
        "type": "Feature",
        "properties": {"name": "Sulawesi Coconut Block"},
        "geometry": {
            "type": "Polygon",
            "coordinates": [
                [
                    [124.985, 1.495],
                    [125.005, 1.495],
                    [125.005, 1.515],
                    [124.985, 1.515],
                    [124.985, 1.495],
                ]
            ],
        },
    }
    norm = normalize_geojson_polygon(geojson)
    assert norm.multipolygon.geom_type == "MultiPolygon"
    assert 480.0 < norm.area_hectares < 510.0  # ~2.22km x 2.21km ~ 491 ha
    assert norm.bbox == [124.985, 1.495, 125.005, 1.515]


def test_polygon_validation_rejects_invalid_types_and_oob():
    with pytest.raises(GeometryValidationError):
        normalize_geojson_polygon({"type": "Point", "coordinates": [106.8, -6.2]})

    with pytest.raises(GeometryValidationError):
        normalize_geojson_polygon(
            {
                "type": "Polygon",
                "coordinates": [[[190.0, 0.0], [191.0, 0.0], [191.0, 1.0], [190.0, 0.0]]],
            }
        )


def test_ndvi_ndmi_cloud_masking_and_div_zero_protection():
    nir = np.array([[0.40, 0.00], [0.50, 0.35]], dtype=np.float32)
    red = np.array([[0.10, 0.00], [0.10, 0.15]], dtype=np.float32)
    swir = np.array([[0.20, 0.00], [0.15, 0.25]], dtype=np.float32)
    valid_mask = np.array([[True, True], [False, True]], dtype=bool)

    ndvi = compute_ndvi(nir, red, valid_mask)
    ndmi = compute_ndmi(nir, swir, valid_mask)

    assert pytest.approx(float(ndvi[0, 0]), abs=1e-4) == 0.6000
    assert np.isnan(ndvi[0, 1])  # division by zero protected
    assert np.isnan(ndvi[1, 0])  # masked pixel excluded
    assert pytest.approx(float(ndvi[1, 1]), abs=1e-4) == 0.4000
    assert pytest.approx(float(ndmi[0, 0]), abs=1e-4) == (0.40 - 0.20) / 0.60


def test_multiband_geotiff_processing_and_classification():
    h, w = 8, 8
    b04 = np.full((h, w), 0.10, dtype=np.float32)
    b08 = np.full((h, w), 0.40, dtype=np.float32)  # NDVI = 0.60
    b11 = np.full((h, w), 0.20, dtype=np.float32)  # NDMI = 0.3333
    scl = np.full((h, w), 4.0, dtype=np.float32)
    scl[0:2, 0:2] = 9.0  # 4 cloud pixels out of 64 (6.25% cloud cover)
    data_mask = np.ones((h, w), dtype=np.float32)

    buf = BytesIO()
    with rasterio.MemoryFile() as memfile:
        with memfile.open(
            driver="GTiff",
            height=h,
            width=w,
            count=5,
            dtype="float32",
            crs="EPSG:4326",
            transform=from_bounds(106.0, -7.0, 106.02, -6.98, w, h),
        ) as dst:
            dst.write(b04, 1)
            dst.write(b08, 2)
            dst.write(b11, 3)
            dst.write(scl, 4)
            dst.write(data_mask, 5)
        buf.write(memfile.read())

    metrics = process_multiband_geotiff(
        buf.getvalue(),
        bbox=[106.0, -7.0, 106.02, -6.98],
        total_area_ha=100.0,
        thresholds=VegetationThresholds(high_min=0.55, moderate_min=0.35, low_min=0.15),
        is_demo=False,
    )
    assert pytest.approx(metrics.ndvi_mean, abs=1e-3) == 0.6000
    assert pytest.approx(metrics.ndmi_mean, abs=1e-3) == 0.3333
    assert pytest.approx(metrics.cloud_cover_pct, abs=0.1) == 6.25
    assert metrics.high_veg_ha == 100.0
    assert metrics.data_quality == "HIGH"


def test_vegetation_classification_area_sum():
    arr = np.array([[0.75, 0.50], [0.25, 0.05]], dtype=np.float32)
    h, m, l, n = classify_vegetation_areas(arr, 200.0)
    assert (h, m, l, n) == (50.0, 50.0, 50.0, 50.0)


def test_change_detection_computation():
    res = compute_change_detection(
        area_hectares=120.0,
        baseline_ndvi_mean=0.70,
        comparison_ndvi_mean=0.56,
        decline_threshold=-0.10,
        improvement_threshold=0.10,
        data_mode="LIVE",
    )
    assert res.ndvi_delta_mean == -0.14
    assert res.percentage_change == -20.0
    assert res.change_direction == "DECLINE"
    assert res.declined_area_ha > res.improved_area_ha


def test_distinct_locations_produce_distinct_raster_metrics():
    from datetime import date
    from app.integrations.sentinel_hub import DemoSatelliteProvider

    provider = DemoSatelliteProvider()
    lampung_poly = {
        "type": "Polygon",
        "coordinates": [[[105.25, -5.42], [105.28, -5.42], [105.28, -5.39], [105.25, -5.39], [105.25, -5.42]]],
    }
    bandung_poly = {
        "type": "Polygon",
        "coordinates": [[[107.60, -6.93], [107.63, -6.93], [107.63, -6.90], [107.60, -6.90], [107.60, -6.93]]],
    }

    tiff_a = provider.generate_synthetic_multiband_geotiff(
        geojson_geometry=lampung_poly,
        bbox=[105.25, -5.42, 105.28, -5.39],
        observation_date=date(2026, 12, 1),
    )
    tiff_b = provider.generate_synthetic_multiband_geotiff(
        geojson_geometry=bandung_poly,
        bbox=[107.60, -6.93, 107.63, -6.90],
        observation_date=date(2026, 12, 1),
    )

    m_a = process_multiband_geotiff(
        tiff_a, bbox=[105.25, -5.42, 105.28, -5.39], total_area_ha=1103.0, is_demo=True
    )
    m_b = process_multiband_geotiff(
        tiff_b, bbox=[107.60, -6.93, 107.63, -6.90], total_area_ha=1098.0, is_demo=True
    )

    assert (m_a.ndvi_mean, m_a.ndmi_mean, m_a.cloud_cover_pct) != (
        m_b.ndvi_mean,
        m_b.ndmi_mean,
        m_b.cloud_cover_pct,
    )
