"""Storage abstraction for raster GeoTIFFs, preview PNGs, and generated reports."""

import uuid
from pathlib import Path

from app.core.config import get_settings


class LocalObjectStorage:
    """MVP local filesystem storage with deterministic tenant-scoped keys.

    In production on Render/Supabase, files under `rasters/` and `reports/` can be
    uploaded to Supabase Storage or S3-compatible buckets while storing only paths in PostgreSQL.
    """

    def __init__(self, base_dir: Path | None = None) -> None:
        settings = get_settings()
        self.base_dir = base_dir or settings.storage_path
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def save_bytes(self, *, organization_id: uuid.UUID, folder: str, filename: str, data: bytes) -> tuple[str, int]:
        rel_path = Path(str(organization_id)) / folder / filename
        full_path = self.base_dir / rel_path
        full_path.parent.mkdir(parents=True, exist_ok=True)
        full_path.write_bytes(data)
        return str(rel_path).replace("\\", "/"), len(data)

    def resolve_path(self, rel_path: str) -> Path:
        candidate = (self.base_dir / rel_path).resolve()
        base_resolved = self.base_dir.resolve()
        if not str(candidate).startswith(str(base_resolved)):
            raise ValueError("Invalid storage path traversal attempt.")
        return candidate

    def read_bytes(self, rel_path: str) -> bytes:
        path = self.resolve_path(rel_path)
        return path.read_bytes()
