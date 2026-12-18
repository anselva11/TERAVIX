"""Authentication endpoints: organization registration, login, and current user profile."""

import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_organization, get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.models.tenant import Organization, User
from app.schemas.auth import (
    AuthMeResponse,
    AuthTokenResponse,
    LoginRequest,
    OrganizationOut,
    RegisterRequest,
    UserOut,
)
from app.security.auth import create_access_token, hash_password, verify_password
from app.services.audit import record_audit_log

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "organization"


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register_organization(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    """Register a new enterprise organization and its initial OWNER user."""
    existing_user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing_user is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered.")

    base_slug = _slugify(payload.organization_name)
    slug = base_slug
    counter = 1
    while db.scalar(select(Organization).where(Organization.slug == slug)) is not None:
        counter += 1
        slug = f"{base_slug}-{counter}"

    org = Organization(
        name=payload.organization_name.strip(),
        slug=slug,
        industry=payload.industry.strip(),
        country="Indonesia",
        subscription_tier="MVP_FREE",
    )
    db.add(org)
    db.flush()

    user = User(
        organization_id=org.id,
        email=payload.email.lower(),
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="OWNER",
        last_login_at=datetime.now(timezone.utc),
    )
    db.add(user)
    db.flush()

    record_audit_log(
        db,
        organization_id=org.id,
        user_id=user.id,
        action="ORGANIZATION_REGISTERED",
        resource_type="organization",
        resource_id=str(org.id),
        details={"owner_email": user.email},
    )
    db.commit()
    db.refresh(org)
    db.refresh(user)

    token = create_access_token(
        user_id=user.id,
        organization_id=org.id,
        role=user.role,
        email=user.email,
    )
    return AuthTokenResponse(
        access_token=token,
        user=UserOut.model_validate(user),
        organization=OrganizationOut.model_validate(org),
    )


@router.post("/login", response_model=AuthTokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    """Authenticate with email & password and receive a tenant-scoped JWT."""
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is inactive.")

    org = db.scalar(select(Organization).where(Organization.id == user.organization_id))
    if org is None or not org.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Organization is inactive.")

    user.last_login_at = datetime.now(timezone.utc)
    record_audit_log(
        db,
        organization_id=org.id,
        user_id=user.id,
        action="USER_LOGIN",
        resource_type="user",
        resource_id=str(user.id),
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(
        user_id=user.id,
        organization_id=org.id,
        role=user.role,
        email=user.email,
    )
    return AuthTokenResponse(
        access_token=token,
        user=UserOut.model_validate(user),
        organization=OrganizationOut.model_validate(org),
    )


@router.get("/me", response_model=AuthMeResponse)
def get_me(
    current_user: User = Depends(get_current_user),
    organization: Organization = Depends(get_current_organization),
) -> AuthMeResponse:
    """Return the authenticated user's profile, organization workspace, and capability flags."""
    settings = get_settings()
    return AuthMeResponse(
        user=UserOut.model_validate(current_user),
        organization=OrganizationOut.model_validate(organization),
        demo_mode_enabled=settings.ALLOW_DEMO_MODE and not settings.sentinel_hub_configured,
        sentinel_hub_configured=settings.sentinel_hub_configured,
    )
