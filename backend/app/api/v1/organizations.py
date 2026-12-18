"""Organization workspace and RBAC user management endpoints."""

import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_organization, get_current_user, require_roles
from app.core.database import get_db
from app.models.tenant import Organization, User
from app.schemas.auth import (
    OrganizationCreate,
    OrganizationOut,
    OrganizationUpdate,
    UserInviteRequest,
    UserOut,
    UserRoleUpdate,
)
from app.security.auth import hash_password
from app.services.audit import record_audit_log

router = APIRouter(tags=["Organizations & Users"])


@router.post("/organizations", response_model=OrganizationOut, status_code=status.HTTP_201_CREATED)
def create_organization(
    payload: OrganizationCreate,
    current_user: User = Depends(require_roles("OWNER")),
    db: Session = Depends(get_db),
) -> OrganizationOut:
    """Create an additional organization workspace (OWNER only)."""
    slug = payload.slug or re.sub(r"[^a-z0-9]+", "-", payload.name.lower()).strip("-")
    if db.scalar(select(Organization).where(Organization.slug == slug)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Organization slug already exists.")

    org = Organization(
        name=payload.name.strip(),
        slug=slug,
        industry=payload.industry.strip(),
        country=payload.country.strip(),
    )
    db.add(org)
    db.flush()
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="ORGANIZATION_CREATED",
        resource_type="organization",
        resource_id=str(org.id),
        details={"slug": org.slug},
    )
    db.commit()
    db.refresh(org)
    return OrganizationOut.model_validate(org)


@router.get("/organizations/me", response_model=OrganizationOut)
def get_my_organization(
    organization: Organization = Depends(get_current_organization),
) -> OrganizationOut:
    """Get the current user's organization details."""
    return OrganizationOut.model_validate(organization)


@router.patch("/organizations/{org_id}", response_model=OrganizationOut)
def update_organization(
    org_id: uuid.UUID,
    payload: OrganizationUpdate,
    current_user: User = Depends(require_roles("OWNER", "ADMIN")),
    db: Session = Depends(get_db),
) -> OrganizationOut:
    """Update the authenticated user's own organization (cross-tenant updates forbidden)."""
    if org_id != current_user.organization_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot modify another organization.")

    org = db.scalar(select(Organization).where(Organization.id == org_id))
    if org is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found.")

    if payload.name is not None:
        org.name = payload.name.strip()
    if payload.industry is not None:
        org.industry = payload.industry.strip()
    if payload.country is not None:
        org.country = payload.country.strip()

    record_audit_log(
        db,
        organization_id=org.id,
        user_id=current_user.id,
        action="ORGANIZATION_UPDATED",
        resource_type="organization",
        resource_id=str(org.id),
    )
    db.commit()
    db.refresh(org)
    return OrganizationOut.model_validate(org)


@router.get("/users", response_model=list[UserOut])
def list_organization_users(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[UserOut]:
    """List all users belonging to the authenticated organization."""
    users = db.scalars(
        select(User)
        .where(User.organization_id == current_user.organization_id)
        .order_by(User.created_at.asc())
    ).all()
    return [UserOut.model_validate(u) for u in users]


@router.post("/users/invite", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def invite_user(
    payload: UserInviteRequest,
    current_user: User = Depends(require_roles("OWNER", "ADMIN")),
    db: Session = Depends(get_db),
) -> UserOut:
    """Add or invite a new member into the current organization."""
    if payload.role == "OWNER" and current_user.role != "OWNER":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only OWNER can assign OWNER role.")
    if db.scalar(select(User).where(User.email == payload.email.lower())) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered.")

    new_user = User(
        organization_id=current_user.organization_id,
        email=payload.email.lower(),
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=payload.role,
    )
    db.add(new_user)
    db.flush()
    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="USER_INVITED",
        resource_type="user",
        resource_id=str(new_user.id),
        details={"email": new_user.email, "role": new_user.role},
    )
    db.commit()
    db.refresh(new_user)
    return UserOut.model_validate(new_user)


@router.patch("/users/{user_id}/role", response_model=UserOut)
def update_user_role(
    user_id: uuid.UUID,
    payload: UserRoleUpdate,
    current_user: User = Depends(require_roles("OWNER", "ADMIN")),
    db: Session = Depends(get_db),
) -> UserOut:
    """Update a team member's role or active state within the same organization."""
    target = db.scalar(
        select(User).where(User.id == user_id, User.organization_id == current_user.organization_id)
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found in organization.")
    if payload.role == "OWNER" and current_user.role != "OWNER":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only OWNER can grant OWNER role.")

    target.role = payload.role
    if payload.is_active is not None:
        target.is_active = payload.is_active

    record_audit_log(
        db,
        organization_id=current_user.organization_id,
        user_id=current_user.id,
        action="USER_ROLE_UPDATED",
        resource_type="user",
        resource_id=str(target.id),
        details={"role": target.role, "is_active": target.is_active},
    )
    db.commit()
    db.refresh(target)
    return UserOut.model_validate(target)
