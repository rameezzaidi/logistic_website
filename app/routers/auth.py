from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import client_ip, current_user
from ..models import Notification, User, now
from ..security import (CSRF_COOKIE, SESSION_COOKIE, create_session_token, hash_password,
                        new_csrf_token, new_totp_secret, password_problem, totp_uri, verify_password,
                        verify_totp)
from ..services.core import audit, limiter
from ..services.crm import link_customer_to_crm

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    phone: str | None = Field(None, max_length=60)
    company_name: str | None = Field(None, max_length=255)
    country: str | None = Field(None, max_length=80)


class LoginIn(BaseModel):
    email: EmailStr
    password: str
    otp: str | None = None


def user_out(u: User) -> dict:
    return {"id": u.id, "email": u.email, "full_name": u.full_name, "phone": u.phone, "role": u.role,
            "mfa_enabled": u.mfa_enabled, "company": u.company.name if u.company else None,
            "company_id": u.company_id}


def set_session(response: Response, user: User, mfa_ok: bool):
    token = create_session_token(user.id, user.token_version, mfa_ok)
    max_age = settings.ACCESS_TOKEN_MINUTES * 60
    response.set_cookie(SESSION_COOKIE, token, max_age=max_age, httponly=True,
                        secure=settings.COOKIE_SECURE, samesite="lax", path="/")
    response.set_cookie(CSRF_COOKIE, new_csrf_token(), max_age=max_age, httponly=False,
                        secure=settings.COOKIE_SECURE, samesite="lax", path="/")


@router.post("/register")
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    limiter.check(f"register:{client_ip(request)}", 5, 3600)
    if problem := password_problem(body.password):
        raise HTTPException(400, problem)
    email = body.email.lower()
    if db.query(User).filter(func.lower(User.email) == email).first():
        raise HTTPException(409, "An account with this email already exists. Sign in or reset your password.")
    user = User(email=email, full_name=body.full_name.strip(), phone=body.phone,
                password_hash=hash_password(body.password), role="customer")
    db.add(user)
    db.flush()
    link_customer_to_crm(db, user, body.company_name, body.country)
    audit(db, user, "auth.register", "user", user.id, ip=client_ip(request))
    db.commit()
    set_session(response, user, mfa_ok=False)
    return user_out(user)


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    ip = client_ip(request)
    limiter.check(f"login:{ip}", 10, 300)
    user = db.query(User).filter(func.lower(User.email) == body.email.lower()).first()
    generic = HTTPException(401, "Email or password is incorrect.")
    if not user:
        verify_password(body.password, "$2b$12$" + "x" * 53)  # equalise timing
        raise generic
    if user.locked_until and user.locked_until > now():
        raise HTTPException(423, "Too many failed attempts. Try again in 15 minutes.")
    if not user.is_active:
        raise HTTPException(403, "This account is suspended. Contact TIG Group.")
    if not verify_password(body.password, user.password_hash):
        user.failed_logins += 1
        if user.failed_logins >= 5:
            user.locked_until = now() + timedelta(minutes=15)
            user.failed_logins = 0
            audit(db, user, "auth.locked", "user", user.id, ip=ip)
        audit(db, user, "auth.login_failed", "user", user.id, ip=ip)
        db.commit()
        raise generic
    mfa_ok = False
    if user.is_staff and user.mfa_enabled:
        if not body.otp:
            return {"mfa_required": True}
        if not verify_totp(user.mfa_secret, body.otp):
            audit(db, user, "auth.mfa_failed", "user", user.id, ip=ip)
            db.commit()
            raise HTTPException(401, "The 6-digit code is incorrect or expired.")
        mfa_ok = True
    user.failed_logins = 0
    user.last_login_at = now()
    audit(db, user, "auth.login", "user", user.id, ip=ip)
    db.commit()
    set_session(response, user, mfa_ok)
    return user_out(user)


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(current_user)):
    return user_out(user)


class ProfileIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    phone: str | None = Field(None, max_length=60)


@router.put("/me")
def update_me(body: ProfileIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.full_name, user.phone = body.full_name.strip(), body.phone
    db.add(user)
    audit(db, user, "user.profile_updated", "user", user.id)
    db.commit()
    return user_out(user)


class PasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=10, max_length=128)


@router.post("/password")
def change_password(body: PasswordIn, request: Request, response: Response,
                    user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect.")
    if problem := password_problem(body.new_password):
        raise HTTPException(400, problem)
    user.password_hash = hash_password(body.new_password)
    user.token_version += 1  # signs out every other session
    db.add(user)
    audit(db, user, "auth.password_changed", "user", user.id, ip=client_ip(request))
    db.commit()
    set_session(response, user, mfa_ok=user.mfa_enabled)
    return {"ok": True}


@router.post("/mfa/setup")
def mfa_setup(user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not user.is_staff:
        raise HTTPException(403, "Two-step sign-in is for staff accounts.")
    user.mfa_secret = new_totp_secret()
    user.mfa_enabled = False
    db.add(user)
    db.commit()
    return {"secret": user.mfa_secret, "otpauth_uri": totp_uri(user.mfa_secret, user.email)}


class OtpIn(BaseModel):
    otp: str


@router.post("/mfa/enable")
def mfa_enable(body: OtpIn, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not user.mfa_secret or not verify_totp(user.mfa_secret, body.otp):
        raise HTTPException(400, "The 6-digit code is incorrect. Check the time on your phone and try again.")
    user.mfa_enabled = True
    db.add(user)
    audit(db, user, "auth.mfa_enabled", "user", user.id)
    db.commit()
    set_session(response, user, mfa_ok=True)
    return {"ok": True}


@router.get("/notifications")
def notifications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = (db.query(Notification).filter(Notification.user_id == user.id)
            .order_by(Notification.created_at.desc()).limit(30).all())
    return {"unread": sum(1 for n in rows if not n.read),
            "items": [{"id": n.id, "title": n.title, "body": n.body, "link": n.link, "read": n.read,
                       "created_at": n.created_at.isoformat()} for n in rows]}


@router.post("/notifications/read")
def notifications_read(user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.user_id == user.id, Notification.read.is_(False)).update({Notification.read: True})
    db.commit()
    return {"ok": True}
