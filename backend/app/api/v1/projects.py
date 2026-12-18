"""Monitoring project CRUD endpoints with pagination and tenant isolation."""

import math
import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models.tenant import MonitoringProject, User
from app.repositories.tenant_repo import get_org_project
from app.schemas.auth import ProjectCreate, ProjectOut
from app.schemas.common import PaginatedResponse
from app.services.audit import record_audit_log

router = APIRouter(prefix="/projects", tags=["Monitoring Projects"])


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreate,
    current_user: User = Depends(require_roles("OWNER", "ADMIN", "ANALYST")),
    db: Session = Depends(get_db),
) -> ProjectOut:
    """Create a monitoring project scoped to the current organization."""
    project = MonitoringProject(
        organization_id=current_user.organization_id,
        name=payload.name.strip(),
        description=payload.description,
        region=payload.region.strip(),
        created_by=current_user.id,
    )
    db.add(project)
    db.flush()
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="PROJECT_CREATED",
        resource_type="monitoring_project",
        resource_id=str(project.id),
        details={"name": project.name},
    )
    db.commit()
    db.refresh(project)
    return ProjectOut.model_validate(project)


@router.get("", response_model=PaginatedResponse[ProjectOut])
def list_projects(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ProjectOut]:
    """List monitoring projects for the authenticated organization."""
    total = db.scalar(
        select(func.count(MonitoringProject.id)).where(
            MonitoringProject.organization_id == current_user.organization_id
        )
    ) or 0
    rows = db.scalars(
        select(MonitoringProject)
        .where(MonitoringProject.organization_id == current_user.organization_id)
        .order_by(MonitoringProject.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return PaginatedResponse(
        items=[ProjectOut.model_validate(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectOut:
    """Retrieve a single monitoring project owned by the user's organization."""
    project = get_org_project(db, current_user.organization_id, project_id)
    return ProjectOut.model_validate(project)
