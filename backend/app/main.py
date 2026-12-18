"""TERAVIX FastAPI application entrypoint."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_v1_router
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.models import Base as ModelsBase  # noqa: F401
from app.services.seed import ensure_demo_workspace


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_demo_workspace(db)
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="TERAVIX Geospatial Intelligence API",
        description=(
            "Enterprise SaaS API for Vegetation & Plantation Monitoring across Indonesia "
            "(Coconut & Coffee) powered by Sentinel-2 L2A, Rasterio, and PostGIS."
        ),
        version="1.0.0",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(api_v1_router, prefix=settings.API_V1_PREFIX)

    @app.get("/health", tags=["Health"])
    def health_check() -> dict[str, str | bool]:
        return {
            "status": "ok",
            "service": settings.APP_NAME,
            "sentinel_hub_configured": settings.sentinel_hub_configured,
            "demo_mode_available": settings.ALLOW_DEMO_MODE,
        }

    return app


app = create_app()
