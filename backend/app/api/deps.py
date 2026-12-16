from __future__ import annotations

import hmac
import uuid
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import AUTH_COOKIE_NAME, CSRF_COOKIE_NAME, decode_access_token
from app.models import Organization, User

DBSession = Annotated[Session, Depends(get_db)]
AppSettings = Annotated[Settings, Depends(get_settings)]


def _extract_token(request: Request) -> tuple[str | None, bool]:
    """Return ``(token, from_cookie)``."""
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip(), False
    cookie_token = request.cookies.get(AUTH_COOKIE_NAME)
    if cookie_token:
        return cookie_token, True
    return None, False


def get_current_user(request: Request, db: DBSession) -> User:
    token, from_cookie = _extract_token(request)
    if not token:
        raise UnauthorizedError("Missing authentication credentials.")

    # CSRF defense-in-depth for state-changing requests authenticated solely via cookie.
    if from_cookie and request.method in ("POST", "PUT", "PATCH", "DELETE"):
        csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME)
        csrf_header = request.headers.get("X-CSRF-Token")
        if not csrf_cookie or not csrf_header or not hmac.compare_digest(csrf_header, csrf_cookie):
            raise ForbiddenError("Invalid or missing CSRF token.")

    payload = decode_access_token(token)
    try:
        user_id = uuid.UUID(str(payload["sub"]))
        org_id = uuid.UUID(str(payload["org_id"]))
    except ValueError as exc:
        raise UnauthorizedError("Malformed token identifiers.") from exc

    user = db.scalar(
        select(User).where(
            User.id == user_id,
            User.organization_id == org_id,
            User.is_active.is_(True),
        )
    )
    if user is None:
        raise UnauthorizedError("Account not found or deactivated.")
    return user


def get_current_org(
    user: Annotated[User, Depends(get_current_user)],
    db: DBSession,
) -> Organization:
    org = db.get(Organization, user.organization_id)
    if org is None:
        raise UnauthorizedError("Organization not found.")
    return org


CurrentUser = Annotated[User, Depends(get_current_user)]
CurrentOrg = Annotated[Organization, Depends(get_current_org)]


def require_roles(*allowed_roles: str):
    def _checker(user: CurrentUser) -> User:
        if user.role not in allowed_roles:
            raise ForbiddenError("Your role does not permit this operation.")
        return user

    return _checker
