"""Authentication, password hashing, JWT verification (Local + Supabase), and RBAC."""

import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import jwt
from fastapi import HTTPException, status

from app.core.config import get_settings

ROLES = ("OWNER", "ADMIN", "ANALYST", "VIEWER")


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: Optional[str]) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    if not password_hash:
        return False
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(
    *,
    user_id: uuid.UUID,
    organization_id: uuid.UUID,
    role: str,
    email: str,
    expires_minutes: Optional[int] = None,
) -> str:
    """Issue a signed HS256 JWT access token for TERAVIX API access."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=expires_minutes or settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": str(user_id),
        "org_id": str(organization_id),
        "role": role,
        "email": email,
        "iss": "teravix",
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Decode and verify either a local TERAVIX JWT or a Supabase Auth JWT."""
    settings = get_settings()

    # 1. Try local TERAVIX JWT first
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            issuer="teravix",
        )
        return {"provider": "local", **payload}
    except jwt.InvalidTokenError:
        pass

    # 2. Try Supabase JWT (HS256 secret or JWKS)
    if settings.SUPABASE_JWT_SECRET:
        try:
            payload = jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                audience="authenticated",
            )
            return {"provider": "supabase", **payload}
        except jwt.InvalidTokenError:
            pass

    if settings.SUPABASE_JWKS_URL:
        try:
            jwk_client = jwt.PyJWKClient(settings.SUPABASE_JWKS_URL)
            signing_key = jwk_client.get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=["RS256", "ES256"],
                audience="authenticated",
            )
            return {"provider": "supabase", **payload}
        except jwt.PyJWKClientError:
            pass
        except jwt.InvalidTokenError:
            pass

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication token.",
        headers={"WWW-Authenticate": "Bearer"},
    )
