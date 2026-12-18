"""Sentinel Hub API client (OAuth2, Catalog STAC, Processing API, Statistical API)
plus isolated DEMO MODE synthetic Sentinel-2 L2A GeoTIFF generator.

Official Sentinel Hub documentation: https://docs.sentinel-hub.com/api/latest/
"""

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
import hashlib
import time
from typing import Any, Optional

import httpx
import numpy as np
import rasterio
from fastapi import HTTPException, status
from rasterio.features import geometry_mask
from rasterio.transform import from_bounds

from app.core.config import get_settings

SENTINEL_2_MULTIBAND_EVALSCRIPT = """//VERSION=3
function setup() {
  return {
    input: [{
      bands: ["B04", "B08", "B11", "SCL", "dataMask"],
      units: "REFLECTANCE"
    }],
    output: {
      bands: 5,
      sampleType: "FLOAT32"
    }
  };
}

function evaluatePixel(sample) {
  return [sample.B04, sample.B08, sample.B11, sample.SCL, sample.dataMask];
}
"""


@dataclass
class SceneMetadata:
    scene_id: str
    acquisition_date: datetime
    cloud_cover_pct: float
    bbox: list[float]
    provider: str
    collection: str
    data_mode: str
    metadata: dict[str, Any]


class SentinelHubClient:
    """Production Sentinel Hub OAuth2, Catalog STAC, Processing, and Statistical API client."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self._access_token: Optional[str] = None
        self._token_expires_at: float = 0.0

    def _ensure_credentials(self) -> None:
        if not self.settings.sentinel_hub_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Sentinel Hub API credentials are not configured "
                    "(SENTINEL_HUB_CLIENT_ID / SENTINEL_HUB_CLIENT_SECRET)."
                ),
            )

    def get_access_token(self) -> str:
        """Obtain or reuse OAuth2 client_credentials bearer token from Sentinel Hub."""
        self._ensure_credentials()
        now = time.time()
        if self._access_token and now < (self._token_expires_at - 60):
            return self._access_token

        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                self.settings.SENTINEL_HUB_TOKEN_URL,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.settings.SENTINEL_HUB_CLIENT_ID,
                    "client_secret": self.settings.SENTINEL_HUB_CLIENT_SECRET,
                },
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Sentinel Hub OAuth2 authentication failed ({resp.status_code}).",
                )
            payload = resp.json()

        self._access_token = payload["access_token"]
        self._token_expires_at = now + float(payload.get("expires_in", 3600))
        return self._access_token

    def search_scenes(
        self,
        *,
        bbox: list[float],
        date_from: date,
        date_to: date,
        max_cloud_cover_pct: float = 30.0,
        limit: int = 12,
    ) -> list[SceneMetadata]:
        """Search Sentinel-2 L2A scenes via Sentinel Hub STAC Catalog API."""
        token = self.get_access_token()
        url = f"{self.settings.SENTINEL_HUB_BASE_URL.rstrip('/')}/api/v1/catalog/1.0.0/search"
        body = {
            "collections": ["sentinel-2-l2a"],
            "bbox": bbox,
            "datetime": f"{date_from.isoformat()}T00:00:00Z/{date_to.isoformat()}T23:59:59Z",
            "limit": limit,
            "filter": f"eo:cloud_cover <= {max_cloud_cover_pct}",
            "filter-lang": "cql2-text",
        }
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(
                url,
                json=body,
                headers={"Authorization": f"Bearer {token}"},
            )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Sentinel Hub Catalog API error ({resp.status_code}): {resp.text[:300]}",
                )
            data = resp.json()

        scenes: list[SceneMetadata] = []
        for feat in data.get("features", []):
            props = feat.get("properties", {})
            dt_str = props.get("datetime", "")
            acq_dt = datetime.fromisoformat(dt_str.replace("Z", "+00:00")) if dt_str else datetime.now(timezone.utc)
            scenes.append(
                SceneMetadata(
                    scene_id=feat.get("id", "unknown-scene"),
                    acquisition_date=acq_dt,
                    cloud_cover_pct=float(props.get("eo:cloud_cover", 0.0)),
                    bbox=feat.get("bbox", bbox),
                    provider="SENTINEL_HUB",
                    collection="sentinel-2-l2a",
                    data_mode="LIVE",
                    metadata={
                        "platform": props.get("platform", "sentinel-2"),
                        "constellation": props.get("constellation", "sentinel-2"),
                        "gsd": props.get("gsd", 10),
                        "epsg": props.get("proj:epsg"),
                    },
                )
            )
        return scenes

    def fetch_multiband_geotiff(
        self,
        *,
        geojson_geometry: dict[str, Any],
        bbox: list[float],
        observation_date: date,
        max_cloud_cover_pct: float = 30.0,
        width: int = 256,
        height: int = 256,
    ) -> bytes:
        """Download a 5-band Sentinel-2 L2A GeoTIFF (B04, B08, B11, SCL, dataMask) via Processing API."""
        token = self.get_access_token()
        url = f"{self.settings.SENTINEL_HUB_BASE_URL.rstrip('/')}/api/v1/process"
        date_start = (observation_date - timedelta(days=7)).isoformat()
        date_end = observation_date.isoformat()

        payload = {
            "input": {
                "bounds": {
                    "bbox": bbox,
                    "geometry": geojson_geometry,
                    "properties": {"crs": "http://www.opengis.net/def/crs/OGC/1.3/CRS84"},
                },
                "data": [
                    {
                        "type": "sentinel-2-l2a",
                        "dataFilter": {
                            "timeRange": {
                                "from": f"{date_start}T00:00:00Z",
                                "to": f"{date_end}T23:59:59Z",
                            },
                            "maxCloudCoverage": max_cloud_cover_pct,
                            "mosaickingOrder": "leastCC",
                        },
                    }
                ],
            },
            "output": {
                "width": width,
                "height": height,
                "responses": [{"identifier": "default", "format": {"type": "image/tiff"}}],
            },
            "evalscript": SENTINEL_2_MULTIBAND_EVALSCRIPT,
        }

        with httpx.Client(timeout=60.0) as client:
            resp = client.post(
                url,
                json=payload,
                headers={"Authorization": f"Bearer {token}", "Accept": "image/tiff"},
            )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Sentinel Hub Processing API error ({resp.status_code}): {resp.text[:300]}",
                )
            return resp.content


class DemoSatelliteProvider:
    """Isolated DEMO MODE provider used ONLY when Sentinel Hub credentials are absent and ALLOW_DEMO_MODE=true.

    Generates deterministic, physically-plausible Sentinel-2 L2A multi-band float32 GeoTIFFs
    clipped to the exact plantation GeoJSON polygon so that the real Rasterio + NumPy pipeline
    runs end-to-end while clearly tagging all outputs with data_mode='DEMO'.
    """

    def search_scenes(
        self,
        *,
        bbox: list[float],
        date_from: date,
        date_to: date,
        max_cloud_cover_pct: float = 30.0,
        limit: int = 12,
    ) -> list[SceneMetadata]:
        scenes: list[SceneMetadata] = []
        span_days = max(1, (date_to - date_from).days)
        step = max(5, span_days // min(limit, 8))
        cursor = date_to
        idx = 0
        while cursor >= date_from and len(scenes) < limit:
            seed_bytes = hashlib.sha256(f"{bbox}-{cursor.isoformat()}".encode()).digest()
            cc = round(float(seed_bytes[0] % int(max(5, max_cloud_cover_pct))), 1)
            scenes.append(
                SceneMetadata(
                    scene_id=f"DEMO_S2L2A_{cursor.strftime('%Y%m%d')}_{idx:02d}",
                    acquisition_date=datetime(cursor.year, cursor.month, cursor.day, 2, 45, 0, tzinfo=timezone.utc),
                    cloud_cover_pct=cc,
                    bbox=bbox,
                    provider="DEMO_SYNTHETIC_SENTINEL2",
                    collection="sentinel-2-l2a",
                    data_mode="DEMO",
                    metadata={
                        "platform": "Sentinel-2B (Simulated)",
                        "note": "DEMO MODE synthetic metadata — configure SENTINEL_HUB_CLIENT_ID & SECRET for live imagery.",
                    },
                )
            )
            cursor = cursor - timedelta(days=step)
            idx += 1
        return scenes

    def generate_synthetic_multiband_geotiff(
        self,
        *,
        geojson_geometry: dict[str, Any],
        bbox: list[float],
        observation_date: date,
        width: int = 128,
        height: int = 128,
    ) -> bytes:
        """Create a 5-band float32 GeoTIFF (B04, B08, B11, SCL, dataMask) masked to the AOI polygon.

        Spectral reflectance, spatial gradients, and cloud patches are deterministically derived
        from the exact geographic coordinates (bbox) and observation date so distinct locations
        produce distinct NDVI, NDMI, and vegetation classification outputs.
        """
        lon_center = (bbox[0] + bbox[2]) / 2.0
        lat_center = (bbox[1] + bbox[3]) / 2.0
        loc_digest = hashlib.sha256(
            f"{round(lon_center, 4)}:{round(lat_center, 4)}:{[round(x, 4) for x in bbox]}".encode()
        ).digest()
        seed_int = int.from_bytes(
            hashlib.sha256(f"{bbox}-{observation_date.isoformat()}".encode()).digest()[:4],
            "big",
        )
        rng = np.random.default_rng(seed_int)

        transform = from_bounds(bbox[0], bbox[1], bbox[2], bbox[3], width, height)
        outside = geometry_mask([geojson_geometry], out_shape=(height, width), transform=transform, invert=False)
        data_mask = np.where(outside, 0.0, 1.0).astype(np.float32)

        # Location-specific biophysical baselines from coordinate hash
        canopy_vigor = 0.24 + (loc_digest[0] / 255.0) * 0.26  # drives NIR reflectance (0.24..0.50)
        soil_exposure = 0.035 + (loc_digest[1] / 255.0) * 0.055  # drives Red reflectance (0.035..0.090)
        moisture_factor = 0.12 + (loc_digest[2] / 255.0) * 0.14  # drives SWIR-1 reflectance (0.12..0.26)
        freq_x = 8.0 + (loc_digest[3] % 14)
        freq_y = 8.0 + (loc_digest[4] % 14)
        phase = (loc_digest[5] / 255.0) * 2.0 * np.pi
        diag_slope = ((loc_digest[6] / 255.0) - 0.5) * 0.10

        y_grid, x_grid = np.mgrid[0:height, 0:width]
        x_norm = (x_grid / max(1, width - 1)) - 0.5
        y_norm = (y_grid / max(1, height - 1)) - 0.5
        spatial_wave = 0.055 * np.sin(x_grid / freq_x + phase) * np.cos(y_grid / freq_y - phase)
        gradient = diag_slope * (x_norm + 0.6 * y_norm)
        seasonal_shift = 0.035 * np.sin(
            (observation_date.timetuple().tm_yday / 365.0) * 2 * np.pi + (lon_center * 0.05)
        )

        b04 = np.clip(
            soil_exposure + 0.014 * rng.normal(size=(height, width)) - 0.5 * spatial_wave - 0.4 * gradient,
            0.015,
            0.28,
        ).astype(np.float32)
        b08 = np.clip(
            canopy_vigor + seasonal_shift + spatial_wave + gradient + 0.025 * rng.normal(size=(height, width)),
            0.10,
            0.68,
        ).astype(np.float32)
        b11 = np.clip(
            moisture_factor - 0.5 * seasonal_shift - 0.3 * gradient + 0.015 * rng.normal(size=(height, width)),
            0.04,
            0.45,
        ).astype(np.float32)

        # Location- and date-dependent cloud patch position & radius
        cloud_cx = width * (0.18 + (loc_digest[7] / 255.0) * 0.64)
        cloud_cy = height * (0.18 + (loc_digest[8] / 255.0) * 0.64)
        cloud_r = min(height, width) * (0.05 + (loc_digest[9] / 255.0) * 0.11)
        scl = np.full((height, width), 4.0, dtype=np.float32)
        cloud_patch = ((x_grid - cloud_cx) ** 2 + (y_grid - cloud_cy) ** 2) < (cloud_r ** 2)
        scl[cloud_patch] = 8.0
        scl[outside] = 0.0

        with rasterio.MemoryFile() as memfile:
            with memfile.open(
                driver="GTiff",
                height=height,
                width=width,
                count=5,
                dtype="float32",
                crs="EPSG:4326",
                transform=transform,
            ) as dst:
                dst.write(b04, 1)
                dst.write(b08, 2)
                dst.write(b11, 3)
                dst.write(scl, 4)
                dst.write(data_mask, 5)
            return memfile.read()


def resolve_satellite_provider() -> tuple[SentinelHubClient | DemoSatelliteProvider, str]:
    """Return live Sentinel Hub client when configured, otherwise isolated Demo provider if allowed."""
    settings = get_settings()
    if settings.sentinel_hub_configured:
        return SentinelHubClient(), "LIVE"
    if settings.ALLOW_DEMO_MODE:
        return DemoSatelliteProvider(), "DEMO"
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Sentinel Hub API credentials are not configured and ALLOW_DEMO_MODE is disabled.",
    )
