from datetime import datetime

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import User, now
from .security import SESSION_COOKIE, decode_session_token

ROLE_RANK = {"customer": 0, "staff": 1, "manager": 2, "admin": 3}


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    return (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown"))


def optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    data = decode_session_token(token)
    if not data:
        return None
    user = db.get(User, int(data["sub"]))
    if not user or not user.is_active or user.token_version != data.get("tv"):
        return None
    if user.is_staff and user.mfa_enabled and not data.get("mfa"):
        return None
    request.state.user = user
    return user


def current_user(user: User | None = Depends(optional_user)) -> User:
    if not user:
        raise HTTPException(401, "Sign in to continue.")
    return user


def require_role(minimum: str):
    def dep(user: User = Depends(current_user)) -> User:
        if ROLE_RANK.get(user.role, -1) < ROLE_RANK[minimum]:
            raise HTTPException(403, "Your account does not have access to this area.")
        if (user.is_staff and settings.REQUIRE_MFA_FOR_PRIVILEGED and user.role in ("manager", "admin")
                and not user.mfa_enabled):
            raise HTTPException(403, "Set up two-step sign-in before using administrator tools.")
        return user
    return dep


staff_required = require_role("staff")
manager_required = require_role("manager")
admin_required = require_role("admin")


def customer_required(user: User = Depends(current_user)) -> User:
    if user.role != "customer":
        raise HTTPException(403, "This area is for customer accounts.")
    return user


def sees_all(user: User) -> bool:
    return ROLE_RANK[user.role] >= ROLE_RANK["manager"]
