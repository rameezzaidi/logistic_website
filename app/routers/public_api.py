"""Unauthenticated website endpoints: enquiry / quotation forms and the AI assistant."""
import re
from datetime import date

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import client_ip, optional_user
from sqlalchemy import func

from ..models import DIVISIONS, Contact, Product, Shipment, Subscriber, User
from ..services import assistant
from ..services.core import limiter, save_upload
from ..services.crm import register_enquiry
from ..services.mailer import deliver_pending

router = APIRouter(prefix="/api/public", tags=["public"])
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[a-z]{2,}$", re.I)


def _verify_turnstile(token: str | None, ip: str) -> None:
    if not settings.TURNSTILE_SECRET:
        return
    try:
        r = httpx.post("https://challenges.cloudflare.com/turnstile/v0/siteverify", timeout=8,
                       data={"secret": settings.TURNSTILE_SECRET, "response": token or "", "remoteip": ip})
        ok = r.json().get("success")
    except Exception:  # noqa: BLE001
        ok = False
    if not ok:
        raise HTTPException(400, "Spam check failed. Reload the page and submit again.")


@router.post("/enquiries")
async def submit_enquiry(
    request: Request,
    full_name: str = Form(..., min_length=2, max_length=200),
    email: str = Form(..., max_length=255),
    message: str = Form(..., min_length=10, max_length=5000),
    kind: str = Form("enquiry"),
    division: str = Form("general"),
    phone: str | None = Form(None, max_length=60),
    company_name: str | None = Form(None, max_length=255),
    position: str | None = Form(None, max_length=120),
    country: str | None = Form(None, max_length=80),
    products: str | None = Form(None, max_length=1000),
    quantity: str | None = Form(None, max_length=120),
    incoterm: str | None = Form(None, max_length=20),
    origin: str | None = Form(None, max_length=120),
    destination: str | None = Form(None, max_length=160),
    cargo_type: str | None = Form(None, max_length=60),
    consent: str | None = Form(None),
    website: str | None = Form(None),  # honeypot: humans never fill this
    cf_turnstile_response: str | None = Form(None, alias="cf-turnstile-response"),
    files: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    user: User | None = Depends(optional_user),
):
    ip = client_ip(request)
    limiter.check(f"enquiry:{ip}", 5, 600)
    if website:
        raise HTTPException(400, "Submission rejected.")
    _verify_turnstile(cf_turnstile_response, ip)
    errors = {}
    if not EMAIL_RE.match(email.strip()):
        errors["email"] = "Enter a valid email address, for example name@company.com."
    if kind not in ("enquiry", "quotation"):
        errors["kind"] = "Choose enquiry or quotation."
    if division not in DIVISIONS:
        errors["division"] = "Choose a business area."
    if kind == "quotation" and not (products or "").strip() and not (cargo_type or "").strip():
        errors["products"] = "Name the product or service, or choose a cargo type."
    if consent not in ("on", "true", "1", "yes"):
        errors["consent"] = "Confirm that TIG Group may store your details to respond."
    if len(files) > 3:
        errors["files"] = "Attach up to 3 files."
    if errors:
        raise HTTPException(422, {"message": "Check the highlighted fields.", "fields": errors})

    enquiry = register_enquiry(db, {
        "full_name": full_name, "email": email, "message": message, "kind": kind, "division": division,
        "phone": phone, "company_name": company_name, "position": position, "country": country,
        "products": products, "quantity": quantity, "incoterm": incoterm, "origin": origin,
        "destination": destination, "cargo_type": cargo_type,
    }, source="website", customer=user if user and user.role == "customer" else None, ip=ip)
    for f in files:
        if f.filename:
            await save_upload(db, f, "enquiry", enquiry.id, user, enquiry.company_id)
    db.commit()
    deliver_pending(db, limit=5)
    return {"ref": enquiry.ref, "message": f"Your {kind} is registered as {enquiry.ref}. "
                                          f"A confirmation email is on its way to {enquiry.email}."}


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=600)


@router.post("/assistant")
def chat(body: ChatIn, request: Request, db: Session = Depends(get_db)):
    ip = client_ip(request)
    limiter.check(f"ai-burst:{ip}", 8, 60)
    limiter.check(f"ai-day:{ip}:{date.today()}", settings.AI_DAILY_LIMIT_PER_IP, 86400)
    return assistant.answer(db, body.message)


class HandoffIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    email: str = Field(max_length=255)
    question: str = Field(min_length=3, max_length=2000)
    company_name: str | None = Field(None, max_length=255)
    phone: str | None = Field(None, max_length=60)


@router.post("/assistant/handoff")
def handoff(body: HandoffIn, request: Request, db: Session = Depends(get_db)):
    ip = client_ip(request)
    limiter.check(f"enquiry:{ip}", 5, 600)
    if not EMAIL_RE.match(body.email.strip()):
        raise HTTPException(422, {"message": "Enter a valid email address.", "fields": {"email": "Invalid email"}})
    enquiry = register_enquiry(db, {"full_name": body.full_name, "email": body.email,
                                    "company_name": body.company_name, "phone": body.phone,
                                    "message": f"[From TIG AI Assistant] {body.question}"},
                               source="ai-assistant", ip=ip)
    db.commit()
    deliver_pending(db, limit=5)
    return {"ref": enquiry.ref, "message": f"Passed to the team as {enquiry.ref}. They will reply by email."}


@router.get("/products")
def products(db: Session = Depends(get_db)):
    rows = db.query(Product).filter(Product.published.is_(True)).order_by(Product.position).all()
    return [{"slug": p.slug, "name": p.name, "category": p.category} for p in rows]


class TrackIn(BaseModel):
    reference: str = Field(min_length=3, max_length=60)
    email: str = Field(max_length=255)


@router.post("/track")
def track(body: TrackIn, request: Request, db: Session = Depends(get_db)):
    """Public lookup: needs the shipment reference AND an email belonging to the customer company
    on the booking, so a reference alone reveals nothing. Same answer for every kind of miss."""
    ip = client_ip(request)
    limiter.check(f"track:{ip}", 10, 600)
    miss = HTTPException(404, "No shipment matches this reference and email. Check both, or sign in to the customer portal.")
    s = db.query(Shipment).filter(func.upper(Shipment.reference) == body.reference.strip().upper()).first()
    email = body.email.strip().lower()
    if not s or not s.company_id:
        raise miss
    allowed = (db.query(User).filter(func.lower(User.email) == email, User.company_id == s.company_id).first()
               or db.query(Contact).filter(func.lower(Contact.email) == email, Contact.company_id == s.company_id).first())
    if not allowed:
        raise miss
    return {"reference": s.reference, "status": s.status, "mode": s.mode, "origin": s.origin,
            "destination": s.destination, "eta": s.eta.isoformat() if s.eta else None,
            "data_source": s.data_source,
            "last_synced_at": s.last_synced_at.isoformat() if s.last_synced_at else None,
            "events": [{"status": e.status, "location": e.location, "at": e.occurred_at.isoformat()}
                       for e in s.events[:10]]}


class SubscribeIn(BaseModel):
    email: str = Field(max_length=255)
    website: str | None = None  # honeypot


@router.post("/subscribe")
def subscribe(body: SubscribeIn, request: Request, db: Session = Depends(get_db)):
    ip = client_ip(request)
    limiter.check(f"subscribe:{ip}", 5, 3600)
    if body.website:
        raise HTTPException(400, "Submission rejected.")
    email = body.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(422, {"message": "Enter a valid email address.", "fields": {"email": "Invalid email"}})
    row = db.query(Subscriber).filter(Subscriber.email == email).first()
    if row:
        row.active = True
    else:
        db.add(Subscriber(email=email, consent_ip=ip))
        from ..services.mailer import queue_email
        queue_email(db, email, "You are subscribed to TIG Group updates",
                    "Thank you for subscribing to commodity and logistics updates from TIG Group.\n\n"
                    "To unsubscribe, reply to this email with the word UNSUBSCRIBE.", "subscriber", None)
    db.commit()
    deliver_pending(db, limit=3)
    return {"message": "Thank you. You are subscribed to TIG Group updates."}
