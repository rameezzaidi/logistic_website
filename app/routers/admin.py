"""Administration: users & permissions, website content, catalogue, AI knowledge, pipeline
configuration, shipments, exports, audit/integration logs and backups."""
import csv
import hashlib
import hmac
import io
import json
import os
import re
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import admin_required, client_ip, manager_required, staff_required
from ..models import (ROLES, AuditLog, Company, Contact, ContentBlock, EmailLog, Enquiry, IntegrationLog,
                      KnowledgeDoc, Lead, Opportunity, PipelineStage, Product, Quotation, Shipment,
                      ShipmentEvent, Subscriber, User, now)
from ..security import hash_password, password_problem
from ..services.core import audit, notify
from ..services.mailer import deliver_pending
from .crm import ser

router = APIRouter(prefix="/api/admin", tags=["admin"])


# ---------------- users ----------------

USER_FIELDS = ("id", "email", "full_name", "phone", "role", "is_active", "mfa_enabled", "company_id",
               "last_login_at", "created_at")


class UserIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2)
    role: str = "staff"
    password: str
    company_id: int | None = None


@router.get("/users")
def users(user: User = Depends(admin_required), db: Session = Depends(get_db)):
    return [ser(u, *USER_FIELDS) for u in db.query(User).order_by(User.role.desc(), User.full_name)]


@router.post("/users")
def create_user(body: UserIn, request: Request, user: User = Depends(admin_required), db: Session = Depends(get_db)):
    if body.role not in ROLES:
        raise HTTPException(400, "Unknown role.")
    if problem := password_problem(body.password):
        raise HTTPException(400, problem)
    if db.query(User).filter(func.lower(User.email) == body.email.lower()).first():
        raise HTTPException(409, "A user with this email already exists.")
    u = User(email=body.email.lower(), full_name=body.full_name, role=body.role,
             password_hash=hash_password(body.password), company_id=body.company_id)
    db.add(u)
    db.flush()
    audit(db, user, "user.created", "user", u.id, f"role={u.role}", client_ip(request))
    db.commit()
    return ser(u, *USER_FIELDS)


class UserPatch(BaseModel):
    role: str | None = None
    is_active: bool | None = None
    full_name: str | None = None
    company_id: int | None = None
    reset_mfa: bool = False
    new_password: str | None = None


@router.patch("/users/{uid}")
def patch_user(uid: int, body: UserPatch, request: Request, user: User = Depends(admin_required),
               db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "User not found.")
    if u.id == user.id and (body.role not in (None, "admin") or body.is_active is False):
        raise HTTPException(400, "You cannot remove your own administrator access.")
    changes = []
    if body.role is not None:
        if body.role not in ROLES:
            raise HTTPException(400, "Unknown role.")
        changes.append(f"role {u.role}→{body.role}")
        u.role = body.role
        u.token_version += 1
    if body.is_active is not None and body.is_active != u.is_active:
        u.is_active = body.is_active
        u.token_version += 1  # suspension revokes every open session immediately
        changes.append("activated" if body.is_active else "suspended")
    if body.full_name:
        u.full_name = body.full_name
    if "company_id" in body.model_fields_set:
        u.company_id = body.company_id
        changes.append(f"company→{body.company_id}")
    if body.reset_mfa:
        u.mfa_enabled, u.mfa_secret = False, None
        u.token_version += 1
        changes.append("mfa reset")
    if body.new_password:
        if problem := password_problem(body.new_password):
            raise HTTPException(400, problem)
        u.password_hash = hash_password(body.new_password)
        u.token_version += 1
        changes.append("password reset")
    audit(db, user, "user.updated", "user", u.id, "; ".join(changes), client_ip(request))
    db.commit()
    return ser(u, *USER_FIELDS)


# ---------------- logs ----------------

@router.get("/audit")
def audit_log(action: str | None = None, user: User = Depends(admin_required), db: Session = Depends(get_db)):
    q = db.query(AuditLog)
    if action:
        q = q.filter(AuditLog.action.ilike(f"{action}%"))
    return [{**ser(a, "id", "action", "entity_type", "entity_id", "detail", "ip_address", "created_at"),
             "user": a.user.email if a.user else None} for a in q.order_by(AuditLog.id.desc()).limit(500)]


@router.get("/integrations")
def integrations(user: User = Depends(admin_required), db: Session = Depends(get_db)):
    return {
        "email_outbox": [ser(e, "id", "to", "subject", "status", "attempts", "error", "created_at")
                         for e in db.query(EmailLog).order_by(EmailLog.id.desc()).limit(100)],
        "errors": [ser(i, "id", "integration", "status", "detail", "created_at")
                   for i in db.query(IntegrationLog).order_by(IntegrationLog.id.desc()).limit(100)],
        "config": {"smtp": bool(settings.SMTP_HOST), "ai_provider": settings.AI_PROVIDER,
                   "ai_key": bool(settings.AI_API_KEY), "turnstile": bool(settings.TURNSTILE_SECRET),
                   "analytics": bool(settings.GA_MEASUREMENT_ID),
                   "tracking_webhook": bool(os.getenv("TRACKING_WEBHOOK_SECRET"))},
    }


@router.post("/integrations/retry-email")
def retry_email(user: User = Depends(admin_required), db: Session = Depends(get_db)):
    return deliver_pending(db, limit=200)


# ---------------- export ----------------

EXPORTS = {
    "companies": (Company, ("id", "name", "kind", "sector", "country", "city", "category", "created_at")),
    "contacts": (Contact, ("id", "company_id", "full_name", "position", "email", "phone", "country")),
    "enquiries": (Enquiry, ("id", "ref", "kind", "division", "status", "source", "full_name", "email",
                            "company_name", "country", "products", "quantity", "created_at")),
    "leads": (Lead, ("id", "title", "source", "division", "potential", "status", "company_id",
                     "assigned_to_id", "follow_up_on", "created_at")),
    "opportunities": (Opportunity, ("id", "title", "division", "stage_id", "value", "currency",
                                    "expected_close", "outcome_reason", "company_id", "owner_id", "closed_at")),
    "quotations": (Quotation, ("id", "ref", "title", "status", "amount", "currency", "valid_until",
                               "company_id", "approved_by_id", "sent_at")),
    "subscribers": (Subscriber, ("id", "email", "active", "created_at")),
}


@router.get("/export/{name}.csv")
def export(name: str, request: Request, user: User = Depends(admin_required), db: Session = Depends(get_db)):
    if name not in EXPORTS:
        raise HTTPException(404)
    model, cols = EXPORTS[name]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(cols)
    for row in db.query(model).all():
        vals = [getattr(row, c) for c in cols]
        # neutralise spreadsheet formula injection
        w.writerow([f"'{v}" if isinstance(v, str) and v[:1] in "=+-@" else v for v in vals])
    audit(db, user, "data.export", name, None, ip=client_ip(request))
    db.commit()
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="tig-{name}-{date.today()}.csv"'})


# ---------------- pipeline configuration ----------------

class StageIn(BaseModel):
    id: int | None = None
    name: str = Field(min_length=1, max_length=80)
    probability: int = Field(0, ge=0, le=100)
    is_won: bool = False
    is_lost: bool = False


@router.put("/stages")
def save_stages(stages: list[StageIn], user: User = Depends(admin_required), db: Session = Depends(get_db)):
    if sum(s.is_won for s in stages) != 1 or sum(s.is_lost for s in stages) != 1:
        raise HTTPException(400, "Keep exactly one Won stage and one Lost stage.")
    keep = set()
    for i, s in enumerate(stages):
        row = db.get(PipelineStage, s.id) if s.id else None
        if not row:
            row = PipelineStage()
            db.add(row)
        row.name, row.position, row.probability, row.is_won, row.is_lost = s.name, i, s.probability, s.is_won, s.is_lost
        db.flush()
        keep.add(row.id)
    for row in db.query(PipelineStage).filter(PipelineStage.id.notin_(keep)):
        if db.query(Opportunity).filter(Opportunity.stage_id == row.id).count():
            raise HTTPException(409, f"Move opportunities out of “{row.name}” before removing it.")
        db.delete(row)
    audit(db, user, "pipeline.updated")
    db.commit()
    return {"ok": True}


# ---------------- catalogue ----------------

P_FIELDS = ("id", "slug", "name", "category", "origin", "summary", "description", "specs_json", "packaging",
            "image_url", "published", "position", "updated_at")


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:110]


@router.get("/products")
def products(user: User = Depends(staff_required), db: Session = Depends(get_db)):
    return [ser(p, *P_FIELDS) for p in db.query(Product).order_by(Product.position, Product.name)]


@router.post("/products")
def save_product(body: dict, user: User = Depends(manager_required), db: Session = Depends(get_db)):
    p = db.get(Product, body["id"]) if body.get("id") else None
    if not p:
        if not body.get("name") or not body.get("category"):
            raise HTTPException(400, "Name and category are required.")
        p = Product(slug=slugify(body.get("slug") or body["name"]), name=body["name"], category=body["category"])
        if db.query(Product).filter(Product.slug == p.slug).first():
            raise HTTPException(409, "A product with this web address already exists.")
        db.add(p)
    if body.get("specs_json"):
        try:
            json.loads(body["specs_json"])
        except ValueError:
            raise HTTPException(400, "Specifications must be valid JSON: [{\"label\":\"…\",\"value\":\"…\"}]")
    for k in ("name", "category", "origin", "summary", "description", "specs_json", "packaging",
              "image_url", "published", "position"):
        if k in body:
            setattr(p, k, body[k])
    db.flush()
    audit(db, user, "product.saved", "product", p.id, f"published={p.published}")
    db.commit()
    return ser(p, *P_FIELDS)


# ---------------- website content & AI knowledge ----------------

@router.get("/content")
def content(user: User = Depends(staff_required), db: Session = Depends(get_db)):
    return [ser(c, "id", "key", "title", "body", "approved", "updated_at")
            for c in db.query(ContentBlock).order_by(ContentBlock.key)]


@router.put("/content/{key}")
def save_content(key: str, body: dict, user: User = Depends(manager_required), db: Session = Depends(get_db)):
    c = db.query(ContentBlock).filter(ContentBlock.key == key).first()
    if not c:
        raise HTTPException(404, "Content block not found.")
    if "title" in body:
        c.title = body["title"]
    if "body" in body:
        c.body = body["body"]
    if "approved" in body:
        c.approved = bool(body["approved"])
    c.updated_by_id = user.id
    audit(db, user, "content.saved", "content", c.id, f"{key} approved={c.approved}")
    db.commit()
    return ser(c, "id", "key", "title", "body", "approved", "updated_at")


@router.get("/knowledge")
def knowledge(user: User = Depends(staff_required), db: Session = Depends(get_db)):
    return [ser(k, "id", "title", "body", "url", "approved", "updated_at") for k in db.query(KnowledgeDoc)]


@router.post("/knowledge")
def save_knowledge(body: dict, user: User = Depends(manager_required), db: Session = Depends(get_db)):
    k = db.get(KnowledgeDoc, body["id"]) if body.get("id") else KnowledgeDoc(title="", body="")
    if not k.id:
        db.add(k)
    for f in ("title", "body", "url", "approved"):
        if f in body:
            setattr(k, f, body[f])
    if not k.title or not k.body:
        raise HTTPException(400, "Title and text are required.")
    db.flush()
    audit(db, user, "knowledge.saved", "knowledge", k.id, f"approved={k.approved}")
    db.commit()
    return ser(k, "id", "title", "body", "url", "approved")


@router.delete("/knowledge/{kid}")
def delete_knowledge(kid: int, user: User = Depends(manager_required), db: Session = Depends(get_db)):
    k = db.get(KnowledgeDoc, kid)
    if k:
        db.delete(k)
        audit(db, user, "knowledge.deleted", "knowledge", kid)
        db.commit()
    return {"ok": True}


# ---------------- shipments ----------------

S_FIELDS = ("id", "reference", "company_id", "mode", "carrier", "container_no", "origin", "destination",
            "status", "eta", "data_source", "last_synced_at", "created_at")


@router.get("/shipments")
def shipments(user: User = Depends(staff_required), db: Session = Depends(get_db)):
    return [{**ser(s, *S_FIELDS), "company": s.company.name if s.company else None,
             "events": [ser(e, "status", "location", "note", "occurred_at", "source") for e in s.events]}
            for s in db.query(Shipment).order_by(Shipment.created_at.desc()).limit(500)]


@router.post("/shipments")
def save_shipment(body: dict, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    s = db.get(Shipment, body["id"]) if body.get("id") else None
    if not s:
        if not body.get("reference"):
            raise HTTPException(400, "Shipment reference is required.")
        if db.query(Shipment).filter(Shipment.reference == body["reference"]).first():
            raise HTTPException(409, "This shipment reference already exists.")
        s = Shipment(reference=body["reference"])
        db.add(s)
    if body.get("eta"):
        body["eta"] = date.fromisoformat(body["eta"])
    for k in ("company_id", "mode", "carrier", "container_no", "origin", "destination", "eta"):
        if k in body:
            setattr(s, k, body[k] or None)
    db.flush()
    db.commit()
    return ser(s, *S_FIELDS)


def _add_event(db, s: Shipment, status: str, location=None, note=None, source="manual", at=None):
    s.status = status
    if source == "provider":
        s.data_source, s.last_synced_at = "provider", now()
    db.add(ShipmentEvent(shipment_id=s.id, status=status, location=location, note=note, source=source,
                         occurred_at=at or now()))
    for u in db.query(User).filter(User.company_id == s.company_id, User.role == "customer"):
        notify(db, u.id, f"Shipment {s.reference}: {status}", location, "/portal#/shipments")


@router.post("/shipments/{sid}/events")
def shipment_event(sid: int, body: dict, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    s = db.get(Shipment, sid)
    if not s or not body.get("status"):
        raise HTTPException(400, "Shipment and status are required.")
    _add_event(db, s, body["status"], body.get("location"), body.get("note"))
    audit(db, user, "shipment.event", "shipment", s.id, body["status"])
    db.commit()
    return {"ok": True}


@router.post("/tracking/webhook")
async def tracking_webhook(request: Request, db: Session = Depends(get_db)):
    """Generic inbound endpoint for the selected tracking provider. Expects JSON
    {"reference","status","location","occurred_at"} signed with HMAC-SHA256 in X-Signature."""
    secret = os.getenv("TRACKING_WEBHOOK_SECRET")
    raw = await request.body()
    sig = request.headers.get("x-signature", "")
    if not secret or not hmac.compare_digest(hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest(), sig):
        db.add(IntegrationLog(integration="tracking", status="error", detail="Rejected webhook: bad signature"))
        db.commit()
        raise HTTPException(401, "Invalid signature.")
    data = json.loads(raw)
    s = db.query(Shipment).filter(Shipment.reference == data.get("reference")).first()
    if not s:
        db.add(IntegrationLog(integration="tracking", status="error", detail=f"Unknown reference {data.get('reference')}"))
        db.commit()
        raise HTTPException(404, "Unknown shipment reference.")
    at = datetime.fromisoformat(data["occurred_at"]) if data.get("occurred_at") else None
    dup = at and db.query(ShipmentEvent).filter_by(shipment_id=s.id, status=data["status"], occurred_at=at).first()
    if not dup:  # providers retry; ignore duplicates
        _add_event(db, s, data["status"], data.get("location"), None, "provider", at)
    db.add(IntegrationLog(integration="tracking", status="ok", detail=f"{s.reference}: {data['status']}"))
    db.commit()
    return {"ok": True}


# ---------------- backups ----------------

@router.get("/backups")
def list_backups(user: User = Depends(admin_required)):
    files = sorted(settings.BACKUP_DIR.glob("tig-backup-*.tar.gz"), reverse=True)
    return [{"name": f.name, "size": f.stat().st_size,
             "created_at": datetime.fromtimestamp(f.stat().st_mtime).isoformat()} for f in files[:50]]


@router.post("/backups")
def run_backup(request: Request, user: User = Depends(admin_required), db: Session = Depends(get_db)):
    from scripts.backup import create_backup  # local import keeps the CLI usable on its own
    path = create_backup()
    audit(db, user, "backup.created", detail=path.name, ip=client_ip(request))
    db.commit()
    return {"name": path.name, "size": path.stat().st_size}
