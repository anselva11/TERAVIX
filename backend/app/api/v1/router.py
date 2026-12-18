"""API v1 router registration."""

from fastapi import APIRouter

from app.api.v1 import (
    analysis,
    auth,
    change_detection,
    dashboard,
    monitoring_areas,
    organizations,
    plantations,
    projects,
    reports,
    satellite,
)

api_v1_router = APIRouter()
api_v1_router.include_router(auth.router)
api_v1_router.include_router(organizations.router)
api_v1_router.include_router(projects.router)
api_v1_router.include_router(plantations.router)
api_v1_router.include_router(monitoring_areas.router)
api_v1_router.include_router(satellite.router)
api_v1_router.include_router(analysis.router)
api_v1_router.include_router(change_detection.router)
api_v1_router.include_router(reports.router)
api_v1_router.include_router(dashboard.router)
