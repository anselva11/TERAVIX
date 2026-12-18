"""Authentication, organization, user, and project schemas."""

import uuid
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

RoleType = Literal["OWNER", "ADMIN", "ANALYST", "VIEWER"]


class OrganizationCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    slug: Optional[str] = Field(default=None, min_length=2, max_length=120)
    industry: str = Field(default="Plantation & Agriculture", max_length=120)
    country: str = Field(default="Indonesia", max_length=80)


class OrganizationUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    industry: Optional[str] = Field(default=None, max_length=120)
    country: Optional[str] = Field(default=None, max_length=80)


class OrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    industry: str
    country: str
    subscription_tier: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    email: str
    full_name: str
    role: RoleType
    is_active: bool
    last_login_at: Optional[datetime] = None
    created_at: datetime


class UserInviteRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=160)
    role: RoleType = "ANALYST"
    password: str = Field(..., min_length=8, max_length=128)


class UserRoleUpdate(BaseModel):
    role: RoleType
    is_active: Optional[bool] = None


class RegisterRequest(BaseModel):
    organization_name: str = Field(..., min_length=2, max_length=200)
    industry: str = Field(default="Plantation & Agriculture", max_length=120)
    full_name: str = Field(..., min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
    organization: OrganizationOut


class AuthMeResponse(BaseModel):
    user: UserOut
    organization: OrganizationOut
    demo_mode_enabled: bool
    sentinel_hub_configured: bool


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    description: Optional[str] = None
    region: str = Field(default="Indonesia", max_length=120)


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    description: Optional[str] = None
    region: str
    status: str
    created_by: Optional[uuid.UUID] = None
    created_at: datetime
    updated_at: datetime
