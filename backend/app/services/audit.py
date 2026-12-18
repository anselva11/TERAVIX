"""Audit logging service for tenant-scoped traceability."""

import uuid
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models.tenant import AuditLog


def record_audit_log(
    db: Session,
    *,
    organization_id: uuid.UUID,
    user_id: Optional[uuid.UUID],
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
    ip_address: Optional[str] = None,
) -> AuditLog:
    """Persist an immutable audit trail entry for enterprise governance."""
    entry = AuditLog(
        organization_id=organization_id,
        user_id=user_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        details_json=details or {},
        ip_address=ip_address,
    )
    db.add(entry)
    db.flush()
    return entry
