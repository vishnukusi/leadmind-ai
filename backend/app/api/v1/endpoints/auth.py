from __future__ import annotations

import re

from fastapi import APIRouter, Request, Response, status
from sqlalchemy import select

from app.api.deps import AppSettings, CurrentOrg, CurrentUser, DBSession
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import (
    AUTH_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    create_access_token,
    generate_csrf_token,
    hash_password,
    verify_password,
)
from app.models import LeadSource, Organization, SalesExecutive, User
from app.schemas.common import AuthResponse, LoginRequest, OrganizationOut, RegisterRequest, UserOut
from app.services.audit_service import log_audit_event

router = APIRouter(prefix="/auth", tags=["auth"])
_DUMMY_PASSWORD_HASH = hash_password("timing-safe-dummy-password-not-usable-0123456789")


def _set_auth_cookies(response: Response, token: str, settings) -> None:
    csrf = generate_csrf_token()
    max_age = settings.access_token_expire_minutes * 60
    response.set_cookie(
        key=AUTH_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf,
        httponly=False,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=max_age,
        path="/",
    )


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "org"
    return base[:60]


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: DBSession,
    settings: AppSettings,
) -> AuthResponse:
    org_slug = payload.organization_slug.lower().strip()
    email_norm = payload.email.lower().strip()
    org = db.scalar(select(Organization).where(Organization.slug == org_slug))
    if org is None:
        # Equalize timing to avoid leaking whether a workspace slug exists.
        verify_password(payload.password, _DUMMY_PASSWORD_HASH)
        raise UnauthorizedError("Invalid workspace, email, or password.")
    user = db.scalar(
        select(User).where(
            User.organization_id == org.id,
            User.email == email_norm,
            User.is_active.is_(True),
        )
    )
    if user is None or not verify_password(payload.password, user.password_hash):
        if user is None:
            verify_password(payload.password, _DUMMY_PASSWORD_HASH)
        raise UnauthorizedError("Invalid workspace, email, or password.")

    token, expires_at = create_access_token(
        subject=str(user.id),
        organization_id=str(org.id),
        role=user.role,
    )
    _set_auth_cookies(response, token, settings)
    log_audit_event(
        db,
        organization_id=org.id,
        actor_user_id=user.id,
        actor_label=user.email,
        action="auth.login",
        entity_type="user",
        entity_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return AuthResponse(
        access_token=token,
        expires_at=expires_at,
        user=UserOut.model_validate(user),
        organization=OrganizationOut.model_validate(org),
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    response: Response,
    db: DBSession,
    settings: AppSettings,
) -> AuthResponse:
    if not settings.allow_public_registration:
        raise ForbiddenError(
            "Public workspace registration is disabled on this deployment. "
            "Contact your administrator for an account."
        )
    email_norm = payload.email.lower().strip()
    slug_base = _slugify(payload.organization_name)
    slug = slug_base
    suffix = 1
    while db.scalar(select(Organization).where(Organization.slug == slug)) is not None:
        suffix += 1
        slug = f"{slug_base}-{suffix}"

    org = Organization(
        name=payload.organization_name.strip(),
        slug=slug,
        is_demo=False,
        settings_json={
            "followup_min_hours_between_contacts": settings.followup_min_hours_between_contacts,
            "followup_max_per_week": settings.followup_max_per_week,
            "auto_handoff_on_visit": True,
            "require_approval_for_outbound": True,
        },
    )
    db.add(org)
    db.flush()

    user = User(
        organization_id=org.id,
        email=email_norm,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="admin",
        is_active=True,
    )
    db.add(user)
    db.flush()

    db.add(
        SalesExecutive(
            organization_id=org.id,
            user_id=user.id,
            display_name=user.full_name,
            territory="Hyderabad",
        )
    )
    for name, src_slug, ch_type in (
        ("Website Form", "website_form", "web"),
        ("Listing Portal", "listing_portal", "portal"),
        ("Ad Campaign", "ad_campaign", "ads"),
        ("WhatsApp", "whatsapp", "whatsapp"),
        ("Manual Entry", "manual", "manual"),
    ):
        db.add(
            LeadSource(
                organization_id=org.id,
                name=name,
                slug=src_slug,
                channel_type=ch_type,
            )
        )

    token, expires_at = create_access_token(
        subject=str(user.id),
        organization_id=str(org.id),
        role=user.role,
    )
    _set_auth_cookies(response, token, settings)
    log_audit_event(
        db,
        organization_id=org.id,
        actor_user_id=user.id,
        actor_label=user.email,
        action="auth.register",
        entity_type="organization",
        entity_id=org.id,
    )
    db.commit()
    return AuthResponse(
        access_token=token,
        expires_at=expires_at,
        user=UserOut.model_validate(user),
        organization=OrganizationOut.model_validate(org),
    )


@router.post("/logout")
def logout(response: Response, settings: AppSettings) -> dict[str, bool]:
    response.delete_cookie(
        AUTH_COOKIE_NAME,
        path="/",
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )
    response.delete_cookie(
        CSRF_COOKIE_NAME,
        path="/",
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )
    return {"ok": True}


@router.get("/me")
def me(user: CurrentUser, org: CurrentOrg) -> dict[str, object]:
    return {
        "user": UserOut.model_validate(user),
        "organization": OrganizationOut.model_validate(org),
    }
