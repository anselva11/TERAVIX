"""Reference data seeding and clearly-labeled DEMO MODE Indonesian plantation bootstrap."""

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.geospatial.geometry import normalize_geojson_polygon
from app.models.analysis import (
    ChangeDetectionJob,
    ChangeDetectionResult,
    VegetationIndex,
    VegetationObservation,
)
from app.models.plantation import Commodity, MonitoringArea, Plantation
from app.models.reporting import MonitoringAlert
from app.models.tenant import AuditLog, MonitoringProject, Organization, User
from app.security.auth import hash_password


def ensure_reference_data(db: Session) -> None:
    """Seed canonical commodities (Coconut, Coffee) and vegetation indices (NDVI, NDMI)."""
    commodities = [
        {
            "code": "COCONUT",
            "name": "Coconut",
            "scientific_name": "Cocos nucifera",
            "description": "Indonesian coconut estates across coastal lowlands and archipelago zones (Sulawesi Utara, Riau, Maluku, Jawa Tengah).",
            "optimal_ndvi_min": 0.52,
            "optimal_ndvi_max": 0.82,
        },
        {
            "code": "COFFEE",
            "name": "Coffee",
            "scientific_name": "Coffea arabica / Coffea canephora",
            "description": "Indonesian Arabica and Robusta coffee estates across highland volcanic zones (Aceh Gayo, Sumatera Selatan, Lampung, Toraja).",
            "optimal_ndvi_min": 0.55,
            "optimal_ndvi_max": 0.85,
        },
    ]
    for item in commodities:
        if db.scalar(select(Commodity).where(Commodity.code == item["code"])) is None:
            db.add(Commodity(**item))

    indices = [
        {
            "code": "NDVI",
            "name": "Normalized Difference Vegetation Index",
            "formula": "(B08 - B04) / (B08 + B04)",
            "description": "Quantifies green canopy density and chlorophyll reflectance using Sentinel-2 NIR (B08) and Red (B04).",
            "value_min": -1.0,
            "value_max": 1.0,
        },
        {
            "code": "NDMI",
            "name": "Normalized Difference Moisture Index",
            "formula": "(B08 - B11) / (B08 + B11)",
            "description": "Evaluates canopy water content and moisture stress using Sentinel-2 NIR (B08) and SWIR-1 (B11).",
            "value_min": -1.0,
            "value_max": 1.0,
        },
    ]
    for item in indices:
        if db.scalar(select(VegetationIndex).where(VegetationIndex.code == item["code"])) is None:
            db.add(VegetationIndex(**item))

    db.commit()


def ensure_demo_workspace(db: Session) -> None:
    """Seed one clearly-labeled DEMO enterprise tenant if DB is empty and ALLOW_DEMO_MODE is true."""
    settings = get_settings()
    ensure_reference_data(db)

    if not settings.ALLOW_DEMO_MODE:
        return

    existing_orgs = db.scalar(select(func.count(Organization.id)))
    if existing_orgs and existing_orgs > 0:
        return

    org = Organization(
        name="PT Nusantara Agro Geo (Demo)",
        slug="nusantara-agro-demo",
        industry="Plantation & Agricultural Intelligence",
        country="Indonesia",
        subscription_tier="DEMO_PILOT",
    )
    db.add(org)
    db.flush()

    owner = User(
        organization_id=org.id,
        email="demo@teravix.id",
        full_name="Arif Pratama",
        password_hash=hash_password("TeravixDemo2026!"),
        role="OWNER",
    )
    analyst = User(
        organization_id=org.id,
        email="analyst@teravix.id",
        full_name="Siti Rahmawati",
        password_hash=hash_password("TeravixDemo2026!"),
        role="ANALYST",
    )
    db.add_all([owner, analyst])
    db.flush()

    project = MonitoringProject(
        organization_id=org.id,
        name="Indonesia Archipelago Plantation Baseline 2026",
        description="Multi-regional Sentinel-2 monitoring across Coconut and Coffee estates in Sulawesi, Sumatra, and Java.",
        region="Indonesia",
        status="ACTIVE",
        created_by=owner.id,
    )
    db.add(project)
    db.flush()

    coconut = db.scalar(select(Commodity).where(Commodity.code == "COCONUT"))
    coffee = db.scalar(select(Commodity).where(Commodity.code == "COFFEE"))
    ndvi_idx = db.scalar(select(VegetationIndex).where(VegetationIndex.code == "NDVI"))
    assert coconut is not None and coffee is not None and ndvi_idx is not None

    demo_estates = [
        {
            "name": "Minahasa Utara Coconut Estate",
            "code": "SULUT-CCN-01",
            "commodity_id": coconut.id,
            "province": "Sulawesi Utara",
            "regency": "Minahasa Utara",
            "status": "HEALTHY",
            "notes": "Coastal tall coconut blocks with steady canopy cover.",
            "coords": [
                [
                    [124.985, 1.495],
                    [125.025, 1.495],
                    [125.025, 1.525],
                    [124.985, 1.525],
                    [124.985, 1.495],
                ]
            ],
            "ndvi_series": [0.68, 0.70, 0.71, 0.72, 0.74, 0.75],
            "ndmi_series": [0.32, 0.34, 0.35, 0.36, 0.37, 0.39],
        },
        {
            "name": "Indragiri Hilir Coastal Coconut",
            "code": "RIAU-CCN-02",
            "commodity_id": coconut.id,
            "province": "Riau",
            "regency": "Indragiri Hilir",
            "status": "MODERATE",
            "notes": "Peatland coastal coconut zone showing mild dry-season moisture variation.",
            "coords": [
                [
                    [103.180, -0.340],
                    [103.225, -0.340],
                    [103.225, -0.305],
                    [103.180, -0.305],
                    [103.180, -0.340],
                ]
            ],
            "ndvi_series": [0.61, 0.60, 0.58, 0.56, 0.55, 0.54],
            "ndmi_series": [0.26, 0.24, 0.21, 0.19, 0.18, 0.17],
        },
        {
            "name": "Gayo Highlands Arabica Coffee",
            "code": "ACEH-COF-01",
            "commodity_id": coffee.id,
            "province": "Aceh",
            "regency": "Aceh Tengah",
            "status": "HEALTHY",
            "notes": "Highland shade-grown Arabica coffee blocks above 1,250m elevation.",
            "coords": [
                [
                    [96.815, 4.615],
                    [96.850, 4.615],
                    [96.850, 4.642],
                    [96.815, 4.642],
                    [96.815, 4.615],
                ]
            ],
            "ndvi_series": [0.66, 0.68, 0.71, 0.73, 0.74, 0.76],
            "ndmi_series": [0.30, 0.32, 0.35, 0.36, 0.38, 0.40],
        },
        {
            "name": "Tana Toraja Highland Coffee",
            "code": "SULSEL-COF-02",
            "commodity_id": coffee.id,
            "province": "Sulawesi Selatan",
            "regency": "Tana Toraja",
            "status": "WARNING",
            "notes": "Slope-terrace coffee plots flagged for vegetation density decline in Block B.",
            "coords": [
                [
                    [119.835, -3.070],
                    [119.865, -3.070],
                    [119.865, -3.045],
                    [119.835, -3.045],
                    [119.835, -3.070],
                ]
            ],
            "ndvi_series": [0.69, 0.67, 0.63, 0.58, 0.52, 0.48],
            "ndmi_series": [0.31, 0.28, 0.24, 0.19, 0.15, 0.12],
        },
    ]

    base_today = date(2026, 12, 1)
    obs_months = [base_today - timedelta(days=30 * (5 - i)) for i in range(6)]

    for estate in demo_estates:
        norm = normalize_geojson_polygon({"type": "Polygon", "coordinates": estate["coords"]})
        plantation = Plantation(
            organization_id=org.id,
            project_id=project.id,
            commodity_id=estate["commodity_id"],
            name=estate["name"],
            code=estate["code"],
            province=estate["province"],
            regency=estate["regency"],
            country="Indonesia",
            centroid=norm.centroid_wkt,
            boundary=norm.wkt,
            area_hectares=norm.area_hectares,
            status=estate["status"],
            notes=estate["notes"],
            created_by=owner.id,
        )
        db.add(plantation)
        db.flush()

        area = MonitoringArea(
            organization_id=org.id,
            plantation_id=plantation.id,
            name=f"{estate['name']} — Primary Block",
            block_code="BLK-A",
            geometry=norm.wkt,
            area_hectares=norm.area_hectares,
            geojson_raw=norm.geojson,
        )
        db.add(area)
        db.flush()

        created_obs = []
        for idx_m, obs_dt in enumerate(obs_months):
            ndvi_val = estate["ndvi_series"][idx_m]
            ndmi_val = estate["ndmi_series"][idx_m]
            total_ha = norm.area_hectares
            if ndvi_val >= 0.70:
                ratios = (0.68, 0.22, 0.08, 0.02)
            elif ndvi_val >= 0.58:
                ratios = (0.48, 0.34, 0.14, 0.04)
            else:
                ratios = (0.24, 0.36, 0.28, 0.12)

            obs = VegetationObservation(
                organization_id=org.id,
                plantation_id=plantation.id,
                area_id=area.id,
                index_id=ndvi_idx.id,
                observation_date=obs_dt,
                source="Sentinel-2 L2A (DEMO SYNTHETIC)",
                processing_version="teravix-geo-1.0.0",
                data_mode="DEMO",
                data_quality="DEMO_SYNTHETIC",
                cloud_cover_pct=round(6.5 + (idx_m * 1.8), 1),
                valid_pixel_pct=round(96.0 - (idx_m * 0.7), 1),
                ndvi_mean=ndvi_val,
                ndvi_min=round(max(-0.2, ndvi_val - 0.26), 4),
                ndvi_max=round(min(0.95, ndvi_val + 0.16), 4),
                ndvi_std=0.095,
                ndmi_mean=ndmi_val,
                ndmi_min=round(ndmi_val - 0.18, 4),
                ndmi_max=round(ndmi_val + 0.16, 4),
                high_veg_ha=round(total_ha * ratios[0], 2),
                moderate_veg_ha=round(total_ha * ratios[1], 2),
                low_veg_ha=round(total_ha * ratios[2], 2),
                non_veg_ha=round(total_ha * ratios[3], 2),
            )
            db.add(obs)
            db.flush()
            created_obs.append(obs)

        # Create change detection baseline vs latest for first and last estates
        first_obs, last_obs = created_obs[0], created_obs[-1]
        delta = round((last_obs.ndvi_mean or 0) - (first_obs.ndvi_mean or 0), 4)
        pct = round((delta / (first_obs.ndvi_mean or 1.0)) * 100.0, 2)
        direction = "IMPROVEMENT" if delta >= 0.05 else ("DECLINE" if delta <= -0.05 else "STABLE")
        improved_ha = round(norm.area_hectares * (0.62 if delta > 0 else 0.08), 2)
        declined_ha = round(norm.area_hectares * (0.58 if delta < -0.05 else 0.06), 2)
        stable_ha = round(max(0.0, norm.area_hectares - improved_ha - declined_ha), 2)

        job = ChangeDetectionJob(
            organization_id=org.id,
            plantation_id=plantation.id,
            area_id=area.id,
            baseline_observation_id=first_obs.id,
            comparison_observation_id=last_obs.id,
            baseline_date=first_obs.observation_date,
            comparison_date=last_obs.observation_date,
            status="COMPLETED",
            data_mode="DEMO",
            created_by=analyst.id,
        )
        db.add(job)
        db.flush()

        db.add(
            ChangeDetectionResult(
                organization_id=org.id,
                job_id=job.id,
                baseline_ndvi_mean=first_obs.ndvi_mean or 0.0,
                comparison_ndvi_mean=last_obs.ndvi_mean or 0.0,
                ndvi_delta_mean=delta,
                percentage_change=pct,
                improved_area_ha=improved_ha,
                stable_area_ha=stable_ha,
                declined_area_ha=declined_ha,
                change_direction=direction,
                summary_note=(
                    f"[DEMO MODE] Mean NDVI shifted from {first_obs.ndvi_mean:.2f} to {last_obs.ndvi_mean:.2f} "
                    f"({pct:+.1f}%). Field verification is required to determine agronomic cause."
                ),
            )
        )

        if estate["status"] in ("WARNING", "MODERATE"):
            db.add(
                MonitoringAlert(
                    organization_id=org.id,
                    plantation_id=plantation.id,
                    area_id=area.id,
                    severity=estate["status"],
                    title=f"NDVI Shift Detected — {estate['name']}",
                    message=(
                        f"[DEMO] Mean NDVI measured {last_obs.ndvi_mean:.2f} on {last_obs.observation_date.isoformat()} "
                        f"({pct:+.1f}% vs baseline). Review Sentinel-2 scenes and schedule field inspection."
                    ),
                )
            )

    db.add(
        AuditLog(
            organization_id=org.id,
            user_id=owner.id,
            action="DEMO_WORKSPACE_INITIALIZED",
            resource_type="organization",
            resource_id=str(org.id),
            details_json={"mode": "DEMO", "estates_seeded": len(demo_estates)},
        )
    )
    db.commit()
