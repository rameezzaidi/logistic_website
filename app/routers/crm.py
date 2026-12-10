"""Staff CRM API: enquiries, companies, contacts, leads, pipeline, opportunities, quotations,
tasks, activity timeline and dashboards. Staff see records assigned to them (plus unassigned);
managers and administrators see everything."""
import json
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import client_ip, manager_required, sees_all, staff_required
from ..models import (COMPANY_KINDS, DIVISION_LABELS, ENQUIRY_STATUSES, Activity, Attachment, Company, Contact, Enquiry,
                      Lead, Opportunity, PipelineStage, Quotation, Task, User, now)
from ..services.core import audit, log_activity, name_key, next_ref, notify, save_upload
from ..services.crm import close_opportunity_timestamp, expire_quotations
from ..services.mailer import deliver_pending, queue_email

router = APIRouter(prefix="/api/crm", tags=["crm"])


def ser(o, *fields) -> dict:
    out = {}
    for f in fields:
        v = getattr(o, f)
        out[f] = v.isoformat() if isinstance(v, (date, datetime)) else v
    return out


def scoped(q, model, user: User, field="assigned_to_id"):
    if sees_all(user):
        return q
    col = getattr(model, field)
    return q.filter(or_(col == user.id, col.is_(None)))


def get_or_404(db, model, oid, user=None, field=None):
    o = db.get(model, oid)
    if not o:
        raise HTTPException(404, "Record not found.")
    if user and field and not sees_all(user) and getattr(o, field) not in (None, user.id):
        raise HTTPException(404, "Record not found.")
    return o


def timeline(db, etype, eid):
    rows = (db.query(Activity).filter(Activity.entity_type == etype, Activity.entity_id == eid)
            .order_by(Activity.created_at.desc()).all())
    return [{"id": a.id, "kind": a.kind, "body": a.body, "at": a.created_at.isoformat(),
             "by": a.user.full_name if a.user else "System"} for a in rows]


def attachments(db, etype, eid):
    rows = db.query(Attachment).filter(Attachment.entity_type == etype, Attachment.entity_id == eid).all()
    return [{"id": a.id, "name": a.original_name, "size": a.size, "customer_visible": a.customer_visible}
            for a in rows]


def apply(o, data: dict, allowed: set):
    for k, v in data.items():
        if k in allowed:
            setattr(o, k, v)


# ---------------- reference data ----------------

@router.get("/meta")
def meta(user: User = Depends(staff_required), db: Session = Depends(get_db)):
    staff = db.query(User).filter(User.role.in_(("staff", "manager", "admin")), User.is_active.is_(True)).all()
    stages = db.query(PipelineStage).order_by(PipelineStage.position).all()
    return {"me": {"id": user.id, "role": user.role, "full_name": user.full_name},
            "staff": [{"id": u.id, "name": u.full_name} for u in staff],
            "stages": [ser(s, "id", "name", "position", "probability", "is_won", "is_lost") for s in stages],
            "enquiry_statuses": ENQUIRY_STATUSES, "company_kinds": COMPANY_KINDS,
            "divisions": [[k, v] for k, v in DIVISION_LABELS.items()]}


# ---------------- enquiries ----------------

ENQ_FIELDS = ("id", "ref", "kind", "division", "status", "source", "full_name", "email", "phone",
              "company_name", "position", "country", "products", "quantity", "incoterm", "origin", "destination", "cargo_type",
              "message", "assigned_to_id", "company_id", "contact_id", "lead_id", "created_at")


@router.get("/enquiries")
def list_enquiries(status: str | None = None, q: str | None = None, mine: bool = False,
                   user: User = Depends(staff_required), db: Session = Depends(get_db)):
    query = scoped(db.query(Enquiry), Enquiry, user)
    if status:
        query = query.filter(Enquiry.status == status)
    if mine:
        query = query.filter(Enquiry.assigned_to_id == user.id)
    if q:
        like = f"%{q}%"
        query = query.filter(or_(Enquiry.ref.ilike(like), Enquiry.full_name.ilike(like),
                                 Enquiry.company_name.ilike(like), Enquiry.email.ilike(like)))
    return [ser(e, *ENQ_FIELDS) for e in query.order_by(Enquiry.created_at.desc()).limit(500)]


@router.get("/enquiries/{eid}")
def get_enquiry(eid: int, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    e = get_or_404(db, Enquiry, eid, user, "assigned_to_id")
    return {**ser(e, *ENQ_FIELDS), "timeline": timeline(db, "enquiry", e.id),
            "attachments": attachments(db, "enquiry", e.id)}


class EnquiryPatch(BaseModel):
    status: str | None = None
    assigned_to_id: int | None = None
    division: str | None = None


@router.patch("/enquiries/{eid}")
def patch_enquiry(eid: int, body: EnquiryPatch, request: Request, user: User = Depends(staff_required),
                  db: Session = Depends(get_db)):
    e = get_or_404(db, Enquiry, eid, user, "assigned_to_id")
    data = body.model_dump(exclude_unset=True)
    if "status" in data and data["status"] not in ENQUIRY_STATUSES:
        raise HTTPException(400, "Unknown status.")
    if "assigned_to_id" in data and data["assigned_to_id"] != e.assigned_to_id:
        if not sees_all(user) and data["assigned_to_id"] not in (user.id, None):
            raise HTTPException(403, "Only managers can assign enquiries to other people.")
        notify(db, data["assigned_to_id"], f"{e.ref} assigned to you", e.company_name or e.full_name,
               f"/staff#/enquiries/{e.id}")
        if e.lead_id:
            lead = db.get(Lead, e.lead_id)
            lead.assigned_to_id = lead.assigned_to_id or data["assigned_to_id"]
    changes = ", ".join(f"{k}: {getattr(e, k)} → {v}" for k, v in data.items() if getattr(e, k) != v)
    apply(e, data, {"status", "assigned_to_id", "division"})
    if changes:
        log_activity(db, "enquiry", e.id, changes, kind="status", user=user)
        if "status" in data and e.customer_user_id:
            notify(db, e.customer_user_id, f"{e.ref} is now {e.status}", None, "/portal#/enquiries")
    audit(db, user, "enquiry.updated", "enquiry", e.id, changes, client_ip(request))
    db.commit()
    return ser(e, *ENQ_FIELDS)


@router.get("/attachments/{aid}")
def staff_download(aid: int, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    a = get_or_404(db, Attachment, aid)
    audit(db, user, "document.download", "attachment", a.id)
    db.commit()
    return FileResponse(settings.UPLOAD_DIR / a.stored_name, filename=a.original_name, media_type=a.mime)


@router.post("/attachments")
async def staff_upload(entity_type: str = Form(...), entity_id: int = Form(...),
                       customer_visible: bool = Form(False), file: UploadFile = File(...),
                       user: User = Depends(staff_required), db: Session = Depends(get_db)):
    if entity_type not in ("enquiry", "company", "lead", "opportunity", "quotation", "shipment"):
        raise HTTPException(400, "Unsupported record type.")
    company_id = None
    model = {"enquiry": Enquiry, "lead": Lead, "opportunity": Opportunity, "quotation": Quotation}.get(entity_type)
    if model:
        company_id = get_or_404(db, model, entity_id).company_id
    elif entity_type == "company":
        company_id = get_or_404(db, Company, entity_id).id
    a = await save_upload(db, file, entity_type, entity_id, user, company_id, customer_visible)
    log_activity(db, entity_type, entity_id, f"Document attached: {a.original_name}", user=user)
    audit(db, user, "document.upload", entity_type, entity_id, a.original_name)
    db.commit()
    return {"id": a.id, "name": a.original_name}


# ---------------- activity / notes ----------------

class NoteIn(BaseModel):
    entity_type: str
    entity_id: int
    kind: str = "note"
    body: str = Field(min_length=1, max_length=5000)


@router.post("/activities")
def add_activity(body: NoteIn, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    if body.kind not in ("note", "email", "call", "meeting"):
        raise HTTPException(400, "Unknown activity type.")
    log_activity(db, body.entity_type, body.entity_id, body.body, kind=body.kind, user=user)
    db.commit()
    return {"ok": True}


# ---------------- companies & contacts ----------------

CO_FIELDS = ("id", "name", "kind", "sector", "country", "city", "website", "category", "notes", "owner_id",
             "created_at")


class CompanyIn(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    kind: str = "prospect"
    sector: str | None = None
    country: str | None = None
    city: str | None = None
    website: str | None = None
    category: str | None = None
    notes: str | None = None
    owner_id: int | None = None


@router.get("/companies")
def list_companies(q: str | None = None, kind: str | None = None, user: User = Depends(staff_required),
                   db: Session = Depends(get_db)):
    query = db.query(Company)
    if q:
        query = query.filter(Company.name.ilike(f"%{q}%"))
    if kind:
        query = query.filter(Company.kind == kind)
    return [ser(c, *CO_FIELDS) for c in query.order_by(Company.name).limit(500)]


@router.get("/companies/{cid}")
def get_company(cid: int, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    c = get_or_404(db, Company, cid)
    return {**ser(c, *CO_FIELDS),
            "contacts": [ser(x, "id", "full_name", "position", "email", "phone") for x in c.contacts],
            "opportunities": [ser(o, "id", "title", "value", "currency", "stage_id")
                              for o in db.query(Opportunity).filter(Opportunity.company_id == c.id)],
            "quotations": [ser(q, "id", "ref", "title", "status", "amount", "currency")
                           for q in db.query(Quotation).filter(Quotation.company_id == c.id)],
            "enquiries": [ser(e, "id", "ref", "status", "kind", "created_at")
                          for e in db.query(Enquiry).filter(Enquiry.company_id == c.id)],
            "timeline": timeline(db, "company", c.id), "attachments": attachments(db, "company", c.id)}


@router.post("/companies")
def create_company(body: CompanyIn, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    key = name_key(body.name)
    if key and db.query(Company).filter(Company.name_key == key).first():
        raise HTTPException(409, f"A company named like “{body.name}” already exists. Search before adding.")
    if body.kind not in COMPANY_KINDS:
        raise HTTPException(400, "Unknown company type.")
    c = Company(**body.model_dump(), name_key=key)
    db.add(c)
    db.flush()
    audit(db, user, "company.created", "company", c.id)
    db.commit()
    return ser(c, *CO_FIELDS)


@router.patch("/companies/{cid}")
def patch_company(cid: int, body: dict, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    c = get_or_404(db, Company, cid)
    if "kind" in body and body["kind"] not in COMPANY_KINDS:
        raise HTTPException(400, "Unknown company type.")
    apply(c, body, set(CO_FIELDS) - {"id", "created_at"})
    if "name" in body:
        c.name_key = name_key(c.name)
    audit(db, user, "company.updated", "company", c.id, json.dumps(body)[:500])
    db.commit()
    return ser(c, *CO_FIELDS)


CT_FIELDS = ("id", "company_id", "full_name", "position", "email", "phone", "country", "created_at")


class ContactIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    company_id: int | None = None
    position: str | None = None
    email: str | None = None
    phone: str | None = None
    country: str | None = None


@router.get("/contacts")
def list_contacts(q: str | None = None, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    query = db.query(Contact)
    if q:
        like = f"%{q}%"
        query = query.filter(or_(Contact.full_name.ilike(like), Contact.email.ilike(like)))
    out = []
    for c in query.order_by(Contact.full_name).limit(500):
        out.append({**ser(c, *CT_FIELDS), "company": c.company.name if c.company else None})
    return out


@router.post("/contacts")
def create_contact(body: ContactIn, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    if body.email and db.query(Contact).filter(func.lower(Contact.email) == body.email.lower()).first():
        raise HTTPException(409, "A contact with this email already exists.")
    c = Contact(**{**body.model_dump(), "email": body.email.lower() if body.email else None})
    db.add(c)
    db.commit()
    return ser(c, *CT_FIELDS)


@router.patch("/contacts/{cid}")
def patch_contact(cid: int, body: dict, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    c = get_or_404(db, Contact, cid)
    apply(c, body, set(CT_FIELDS) - {"id", "created_at"})
    db.commit()
    return ser(c, *CT_FIELDS)


# ---------------- leads ----------------

LEAD_FIELDS = ("id", "title", "source", "division", "potential", "status", "company_id", "contact_id",
               "assigned_to_id", "follow_up_on", "notes", "created_at")


class LeadIn(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    source: str = "manual"
    division: str = "general"
    potential: str = "unrated"
    company_id: int | None = None
    contact_id: int | None = None
    assigned_to_id: int | None = None
    follow_up_on: date | None = None
    notes: str | None = None


def lead_out(l: Lead):
    return {**ser(l, *LEAD_FIELDS), "company": l.company.name if l.company else None,
            "contact": l.contact.full_name if l.contact else None}


@router.get("/leads")
def list_leads(status: str | None = None, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    query = scoped(db.query(Lead), Lead, user)
    if status:
        query = query.filter(Lead.status == status)
    return [lead_out(l) for l in query.order_by(Lead.created_at.desc()).limit(500)]


@router.get("/leads/{lid}")
def get_lead(lid: int, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    l = get_or_404(db, Lead, lid, user, "assigned_to_id")
    return {**lead_out(l), "timeline": timeline(db, "lead", l.id),
            "enquiries": [ser(e, "id", "ref", "status", "kind", "message", "created_at")
                          for e in db.query(Enquiry).filter(Enquiry.lead_id == l.id)]}


@router.post("/leads")
def create_lead(body: LeadIn, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    l = Lead(**body.model_dump())
    l.assigned_to_id = l.assigned_to_id or user.id
    db.add(l)
    db.flush()
    log_activity(db, "lead", l.id, f"Lead created manually (source: {l.source}).", user=user)
    db.commit()
    return lead_out(l)


@router.patch("/leads/{lid}")
def patch_lead(lid: int, body: dict, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    l = get_or_404(db, Lead, lid, user, "assigned_to_id")
    if "follow_up_on" in body and body["follow_up_on"]:
        body["follow_up_on"] = date.fromisoformat(body["follow_up_on"])
    if "status" in body and body["status"] == "disqualified" and not body.get("notes") and not l.notes:
        raise HTTPException(400, "Record a reason when disqualifying a lead.")
    changes = ", ".join(f"{k} → {v}" for k, v in body.items() if k in LEAD_FIELDS)
    apply(l, body, set(LEAD_FIELDS) - {"id", "created_at"})
    log_activity(db, "lead", l.id, f"Updated: {changes}", kind="status", user=user)
    db.commit()
    return lead_out(l)


class ConvertIn(BaseModel):
    title: str | None = None
    value: float | None = None
    currency: str = "USD"
    expected_close: date | None = None


@router.post("/leads/{lid}/convert")
def convert_lead(lid: int, body: ConvertIn, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    l = get_or_404(db, Lead, lid, user, "assigned_to_id")
    if l.status == "converted":
        raise HTTPException(409, "This lead is already converted.")
    first = db.query(PipelineStage).order_by(PipelineStage.position).first()
    o = Opportunity(title=body.title or l.title, division=l.division, stage_id=first.id, value=body.value,
                    currency=body.currency, expected_close=body.expected_close, company_id=l.company_id,
                    contact_id=l.contact_id, lead_id=l.id, owner_id=l.assigned_to_id or user.id)
    db.add(o)
    l.status = "converted"
    db.flush()
    log_activity(db, "lead", l.id, f"Converted to opportunity #{o.id}.", kind="status", user=user)
    log_activity(db, "opportunity", o.id, f"Created from lead #{l.id}.", user=user)
    db.commit()
    return {"opportunity_id": o.id}


# ---------------- pipeline / opportunities ----------------

OPP_FIELDS = ("id", "title", "division", "stage_id", "value", "currency", "volume", "expected_close",
              "follow_up_on", "outcome_reason", "company_id", "contact_id", "lead_id", "owner_id",
              "closed_at", "created_at")


def opp_out(o):
    return {**ser(o, *OPP_FIELDS), "company": o.company.name if o.company else None,
            "stage": o.stage.name if o.stage else None}


class OppIn(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    division: str = "general"
    stage_id: int | None = None
    value: float | None = None
    currency: str = "USD"
    volume: str | None = None
    expected_close: date | None = None
    follow_up_on: date | None = None
    company_id: int | None = None
    contact_id: int | None = None


@router.get("/opportunities")
def list_opps(user: User = Depends(staff_required), db: Session = Depends(get_db)):
    q = scoped(db.query(Opportunity), Opportunity, user, "owner_id")
    return [opp_out(o) for o in q.order_by(Opportunity.updated_at.desc()).limit(1000)]


@router.get("/opportunities/{oid}")
def get_opp(oid: int, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    o = get_or_404(db, Opportunity, oid, user, "owner_id")
    return {**opp_out(o), "timeline": timeline(db, "opportunity", o.id),
            "quotations": [ser(q, "id", "ref", "title", "status", "amount", "currency")
                           for q in db.query(Quotation).filter(Quotation.opportunity_id == o.id)]}


@router.post("/opportunities")
def create_opp(body: OppIn, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    data = body.model_dump()
    data["stage_id"] = data["stage_id"] or db.query(PipelineStage).order_by(PipelineStage.position).first().id
    o = Opportunity(**data, owner_id=user.id)
    db.add(o)
    db.flush()
    log_activity(db, "opportunity", o.id, "Opportunity created.", user=user)
    db.commit()
    return opp_out(o)


@router.patch("/opportunities/{oid}")
def patch_opp(oid: int, body: dict, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    o = get_or_404(db, Opportunity, oid, user, "owner_id")
    for k in ("expected_close", "follow_up_on"):
        if body.get(k):
            body[k] = date.fromisoformat(body[k])
    if "stage_id" in body:
        st = db.get(PipelineStage, body["stage_id"])
        if not st:
            raise HTTPException(400, "Unknown stage.")
        if (st.is_won or st.is_lost) and not (body.get("outcome_reason") or o.outcome_reason):
            raise HTTPException(400, f"Record why this opportunity was {st.name.lower()} before moving it.")
        if st.id != o.stage_id:
            log_activity(db, "opportunity", o.id, f"Stage: {o.stage.name} → {st.name}", kind="status", user=user)
    apply(o, body, set(OPP_FIELDS) - {"id", "created_at", "closed_at", "lead_id"})
    db.flush()
    db.refresh(o)
    close_opportunity_timestamp(o)
    db.commit()
    return opp_out(o)


# ---------------- quotations (human approval before anything is sent) ----------------

Q_FIELDS = ("id", "ref", "title", "status", "amount", "currency", "valid_until", "terms", "lines_json",
            "company_id", "contact_id", "opportunity_id", "enquiry_id", "created_by_id", "approved_by_id",
            "approved_at", "sent_at", "created_at")


def q_out(q):
    return {**ser(q, *Q_FIELDS), "company": q.company.name if q.company else None}


class QuoteIn(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    company_id: int
    contact_id: int | None = None
    opportunity_id: int | None = None
    enquiry_id: int | None = None
    currency: str = Field("USD", min_length=3, max_length=3)
    valid_until: date | None = None
    terms: str | None = None
    lines: list[dict] = []


def _total(lines):
    total = 0.0
    for ln in lines:
        try:
            total += float(ln.get("qty") or 0) * float(ln.get("unit_price") or 0)
        except (TypeError, ValueError):
            raise HTTPException(400, "Quantity and unit price must be numbers.")
    return round(total, 2) if lines else None


def _q_scope(db, user):
    q = db.query(Quotation)
    return q if sees_all(user) else q.filter(Quotation.created_by_id == user.id)


@router.get("/quotations")
def list_quotes(status: str | None = None, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    expire_quotations(db)
    db.commit()
    q = _q_scope(db, user)
    if status:
        q = q.filter(Quotation.status == status)
    return [q_out(x) for x in q.order_by(Quotation.created_at.desc()).limit(500)]


@router.get("/quotations/{qid}")
def get_quote(qid: int, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    q = _q_scope(db, user).filter(Quotation.id == qid).first() or get_or_404(db, Quotation, -1)
    return {**q_out(q), "timeline": timeline(db, "quotation", q.id), "attachments": attachments(db, "quotation", q.id)}


@router.post("/quotations")
def create_quote(body: QuoteIn, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    get_or_404(db, Company, body.company_id)
    if body.enquiry_id and not body.contact_id:
        src = db.get(Enquiry, body.enquiry_id)
        body.contact_id = src.contact_id if src else None
    q = Quotation(ref=next_ref(db, "QT"), title=body.title, company_id=body.company_id,
                  contact_id=body.contact_id, opportunity_id=body.opportunity_id, enquiry_id=body.enquiry_id,
                  currency=body.currency.upper(), valid_until=body.valid_until, terms=body.terms,
                  lines_json=json.dumps(body.lines), amount=_total(body.lines), created_by_id=user.id)
    db.add(q)
    db.flush()
    log_activity(db, "quotation", q.id, "Draft created.", user=user)
    if body.enquiry_id:
        e = db.get(Enquiry, body.enquiry_id)
        if e and e.status in ("New", "Under Review", "In Progress"):
            e.status = "Quoted"
            log_activity(db, "enquiry", e.id, f"Quotation {q.ref} drafted.", kind="status", user=user)
    audit(db, user, "quotation.created", "quotation", q.id)
    db.commit()
    return q_out(q)


@router.patch("/quotations/{qid}")
def patch_quote(qid: int, body: QuoteIn, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    q = _q_scope(db, user).filter(Quotation.id == qid).first() or get_or_404(db, Quotation, -1)
    if q.status not in ("Draft", "Under Review"):
        raise HTTPException(409, "Sent quotations cannot be edited. Create a revised quotation instead.")
    for k in ("title", "company_id", "contact_id", "opportunity_id", "valid_until", "terms"):
        setattr(q, k, getattr(body, k))
    q.currency = body.currency.upper()
    q.lines_json, q.amount = json.dumps(body.lines), _total(body.lines)
    q.status, q.approved_by_id, q.approved_at = "Draft", None, None  # edits void any approval
    log_activity(db, "quotation", q.id, "Draft edited (approval reset).", user=user)
    db.commit()
    return q_out(q)


@router.post("/quotations/{qid}/submit")
def submit_quote(qid: int, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    q = _q_scope(db, user).filter(Quotation.id == qid).first() or get_or_404(db, Quotation, -1)
    if q.status != "Draft":
        raise HTTPException(409, "Only drafts can be submitted for review.")
    if q.amount is None or not q.valid_until:
        raise HTTPException(400, "Add priced lines and a validity date before submitting for review.")
    q.status = "Under Review"
    for m in db.query(User).filter(User.role.in_(("manager", "admin")), User.is_active.is_(True)):
        notify(db, m.id, f"{q.ref} needs approval", q.title, f"/staff#/quotations/{q.id}")
    log_activity(db, "quotation", q.id, "Submitted for approval.", kind="status", user=user)
    db.commit()
    return q_out(q)


@router.post("/quotations/{qid}/approve")
def approve_quote(qid: int, request: Request, user: User = Depends(manager_required), db: Session = Depends(get_db)):
    q = get_or_404(db, Quotation, qid)
    if q.status != "Under Review":
        raise HTTPException(409, "Only quotations under review can be approved.")
    if q.created_by_id == user.id and user.role != "admin":
        raise HTTPException(403, "A second person must approve a quotation you prepared.")
    q.approved_by_id, q.approved_at = user.id, now()
    log_activity(db, "quotation", q.id, f"Approved by {user.full_name}.", kind="status", user=user)
    notify(db, q.created_by_id, f"{q.ref} approved", "Ready to send to the customer.", f"/staff#/quotations/{q.id}")
    audit(db, user, "quotation.approved", "quotation", q.id, ip=client_ip(request))
    db.commit()
    return q_out(q)


@router.post("/quotations/{qid}/send")
def send_quote(qid: int, request: Request, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    q = _q_scope(db, user).filter(Quotation.id == qid).first() or get_or_404(db, Quotation, -1)
    if q.status != "Under Review" or not q.approved_by_id:
        raise HTTPException(409, "This quotation needs manager approval before it can be sent.")
    q.status, q.sent_at = "Sent", now()
    recipients = db.query(User).filter(User.company_id == q.company_id, User.role == "customer",
                                       User.is_active.is_(True)).all()
    contact = db.get(Contact, q.contact_id) if q.contact_id else None
    emails = {u.email for u in recipients} | ({contact.email} if contact and contact.email else set())
    for u in recipients:
        notify(db, u.id, f"New quotation {q.ref}", q.title, "/portal#/quotations")
    for em in emails:
        queue_email(db, em, f"TIG Group quotation {q.ref}",
                    f"Your quotation {q.ref} – {q.title} is ready to review in the TIG Group customer portal: "
                    f"{settings.SITE_URL}/portal#/quotations\n\nValid until {q.valid_until}.", "quotation", q.id)
    log_activity(db, "quotation", q.id, f"Sent to customer ({', '.join(sorted(emails)) or 'portal only'}).",
                 kind="email", user=user)
    audit(db, user, "quotation.sent", "quotation", q.id, ip=client_ip(request))
    db.commit()
    deliver_pending(db, limit=10)
    return q_out(q)


# ---------------- tasks ----------------

TASK_FIELDS = ("id", "title", "due_on", "done", "assignee_id", "entity_type", "entity_id", "created_at")


class TaskIn(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    due_on: date | None = None
    assignee_id: int | None = None
    entity_type: str | None = None
    entity_id: int | None = None


@router.get("/tasks")
def list_tasks(scope: str = Query("mine"), user: User = Depends(staff_required), db: Session = Depends(get_db)):
    q = db.query(Task)
    if scope == "mine" or not sees_all(user):
        q = q.filter(Task.assignee_id == user.id)
    rows = q.order_by(Task.done, Task.due_on.is_(None), Task.due_on).limit(500).all()
    today = date.today()
    return [{**ser(t, *TASK_FIELDS), "overdue": bool(t.due_on and t.due_on < today and not t.done),
             "assignee": t.assignee.full_name if t.assignee else None} for t in rows]


@router.post("/tasks")
def create_task(body: TaskIn, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    t = Task(**body.model_dump(), created_by_id=user.id)
    t.assignee_id = t.assignee_id or user.id
    db.add(t)
    if t.assignee_id != user.id:
        notify(db, t.assignee_id, "New task assigned", t.title, "/staff#/tasks")
    db.commit()
    return ser(t, *TASK_FIELDS)


@router.patch("/tasks/{tid}")
def patch_task(tid: int, body: dict, user: User = Depends(staff_required), db: Session = Depends(get_db)):
    t = get_or_404(db, Task, tid, user, "assignee_id")
    if body.get("due_on"):
        body["due_on"] = date.fromisoformat(body["due_on"])
    apply(t, body, {"title", "due_on", "done", "assignee_id"})
    db.commit()
    return ser(t, *TASK_FIELDS)


# ---------------- dashboard (computed only from recorded data) ----------------

def _series(q, col, since, days):
    """Counts per bucket: daily up to 31 days, weekly beyond. Missing buckets are zero, never interpolated."""
    step = 1 if days <= 31 else 7
    buckets = []
    start = since
    while start < now():
        end = start + timedelta(days=step)
        buckets.append({"start": start.date().isoformat(), "count": q.filter(col >= start, col < end).count()})
        start = end
    return {"step_days": step, "points": buckets}


def _pct(cur, prev):
    return None if not prev else round((cur - prev) * 100 / prev)


@router.get("/dashboard")
def dashboard(days: int = Query(30, ge=7, le=365), user: User = Depends(staff_required), db: Session = Depends(get_db)):
    since, prev_since = now() - timedelta(days=days), now() - timedelta(days=2 * days)
    enq = scoped(db.query(Enquiry), Enquiry, user)
    leads = scoped(db.query(Lead), Lead, user)
    opps_q = scoped(db.query(Opportunity), Opportunity, user, "owner_id")
    opps = opps_q.all()
    stages = {s.id: s for s in db.query(PipelineStage)}
    open_opps = [o for o in opps if not (stages[o.stage_id].is_won or stages[o.stage_id].is_lost)]

    def closed(kind, a, b):
        return [o for o in opps if getattr(stages[o.stage_id], kind) and o.closed_at and a <= o.closed_at < b]
    won, lost = closed("is_won", since, now()), closed("is_lost", since, now())
    won_prev = closed("is_won", prev_since, since)

    def money(rows):
        """Sum per currency; opportunities without a recorded value are counted, not guessed."""
        totals, unknown = {}, 0
        for o in rows:
            if o.value is None:
                unknown += 1
            else:
                totals[o.currency] = round(totals.get(o.currency, 0) + o.value, 2)
        return {"by_currency": totals, "without_value": unknown}

    def count(q, col, a, b):
        return q.filter(col >= a, col < b).count()

    new_enq, prev_enq = count(enq, Enquiry.created_at, since, now()), count(enq, Enquiry.created_at, prev_since, since)
    new_leads, prev_leads = count(leads, Lead.created_at, since, now()), count(leads, Lead.created_at, prev_since, since)
    leads_period = leads.filter(Lead.created_at >= since)
    converted = leads_period.filter(Lead.status == "converted").count()
    quotes = _q_scope(db, user)
    decided = quotes.filter(Quotation.status.in_(("Accepted", "Rejected")), Quotation.updated_at >= since)
    accepted = decided.filter(Quotation.status == "Accepted").count()
    decided_n = decided.count()
    tasks = db.query(Task).filter(Task.done.is_(False))
    if not sees_all(user):
        tasks = tasks.filter(Task.assignee_id == user.id)
    my_tasks = (db.query(Task).filter(Task.done.is_(False), Task.assignee_id == user.id)
                .order_by(Task.due_on.is_(None), Task.due_on).limit(6).all())
    acts = db.query(Activity).order_by(Activity.created_at.desc())
    if not sees_all(user):
        own_enq = [e.id for e in enq.with_entities(Enquiry.id)]
        own_leads = [l.id for l in leads.with_entities(Lead.id)]
        acts = acts.filter(or_((Activity.entity_type == "enquiry") & Activity.entity_id.in_(own_enq or [-1]),
                               (Activity.entity_type == "lead") & Activity.entity_id.in_(own_leads or [-1]),
                               Activity.user_id == user.id))
    href = {"enquiry": "enquiries", "lead": "leads", "opportunity": "opportunities", "quotation": "quotations",
            "company": "companies"}
    by_div = {}
    for o in open_opps:
        d = by_div.setdefault(o.division, {"count": 0})
        d["count"] += 1
    return {
        "period_days": days,
        "kpi": {
            "new_enquiries": {"value": new_enq, "prev": prev_enq, "change_pct": _pct(new_enq, prev_enq)},
            "new_leads": {"value": new_leads, "prev": prev_leads, "change_pct": _pct(new_leads, prev_leads)},
            "won": {"value": len(won), "prev": len(won_prev), "change_pct": _pct(len(won), len(won_prev))},
            "open_opportunities": {"value": len(open_opps)},
            "lead_conversion_pct": round(converted * 100 / leads_period.count()) if leads_period.count() else None,
            "quote_win_rate_pct": round(accepted * 100 / decided_n) if decided_n else None,
            "quotes_decided": decided_n,
        },
        "new_leads": new_leads, "new_enquiries": new_enq,
        "enquiry_series": _series(enq, Enquiry.created_at, since, days),
        "lead_sources": dict(leads_period.with_entities(Lead.source, func.count()).group_by(Lead.source).all()),
        "enquiries_by_status": dict(enq.with_entities(Enquiry.status, func.count()).group_by(Enquiry.status).all()),
        "enquiries_by_division": dict(enq.filter(Enquiry.created_at >= since)
                                      .with_entities(Enquiry.division, func.count()).group_by(Enquiry.division).all()),
        "open_opportunities": len(open_opps),
        "pipeline_value": money(open_opps),
        "opportunities_by_division": {k: v["count"] for k, v in by_div.items()},
        "opportunities_by_stage": [{"stage": s.name, "count": sum(1 for o in open_opps if o.stage_id == s.id),
                                    "value": money([o for o in open_opps if o.stage_id == s.id])}
                                   for s in sorted(stages.values(), key=lambda s: s.position)
                                   if not (s.is_won or s.is_lost)],
        "top_opportunities": [{"id": o.id, "title": o.title, "company": o.company.name if o.company else None,
                               "value": o.value, "currency": o.currency, "stage": stages[o.stage_id].name}
                              for o in sorted(open_opps, key=lambda o: -(o.value or 0))[:5]],
        "won": {"count": len(won), **money(won)},
        "lost": {"count": len(lost), "reasons": [o.outcome_reason for o in lost if o.outcome_reason][:10]},
        "quotations_by_status": dict(quotes.with_entities(Quotation.status, func.count()).group_by(Quotation.status).all()),
        "awaiting_approval": quotes.filter(Quotation.status == "Under Review", Quotation.approved_by_id.is_(None)).count(),
        "awaiting_approval_list": [{"id": q.id, "ref": q.ref, "title": q.title, "amount": q.amount, "currency": q.currency,
                                    "company": q.company.name if q.company else None}
                                   for q in quotes.filter(Quotation.status == "Under Review",
                                                          Quotation.approved_by_id.is_(None)).limit(5)],
        "overdue_tasks": tasks.filter(Task.due_on < date.today()).count(),
        "followups_due": leads.filter(Lead.status.in_(("open", "qualified")), Lead.follow_up_on <= date.today()).count(),
        "unassigned_enquiries": enq.filter(Enquiry.assigned_to_id.is_(None), Enquiry.status == "New").count(),
        "my_tasks": [{"id": t.id, "title": t.title, "due_on": t.due_on.isoformat() if t.due_on else None,
                      "overdue": bool(t.due_on and t.due_on < date.today())} for t in my_tasks],
        "recent_activity": [{"kind": a.kind, "body": a.body[:160], "at": a.created_at.isoformat(), "label": _label(db, a),
                             "by": a.user.full_name if a.user else "System", "entity_type": a.entity_type,
                             "href": f"#/{href.get(a.entity_type, a.entity_type + 's')}/{a.entity_id}"}
                            for a in acts.limit(8)],
        "weekly_enquiries": [],  # kept for API compatibility
    }


def _label(db, a):
    """Human reference for an activity's record (ENQ number, quotation number, company or lead name)."""
    model = {"enquiry": (Enquiry, "ref"), "quotation": (Quotation, "ref"), "company": (Company, "name"),
             "lead": (Lead, "title"), "opportunity": (Opportunity, "title")}.get(a.entity_type)
    if not model:
        return a.entity_type
    row = db.get(model[0], a.entity_id)
    return getattr(row, model[1]) if row else a.entity_type


# ---------------- global search (command palette) ----------------

@router.get("/search")
def search(q: str = Query(..., min_length=2, max_length=80), user: User = Depends(staff_required),
           db: Session = Depends(get_db)):
    like = f"%{q.strip()}%"
    out = []
    for e in scoped(db.query(Enquiry), Enquiry, user).filter(or_(Enquiry.ref.ilike(like), Enquiry.full_name.ilike(like),
                                                                 Enquiry.company_name.ilike(like), Enquiry.email.ilike(like))).limit(5):
        out.append({"type": "Enquiry", "label": e.ref, "sub": f"{e.full_name}, {e.company_name or e.email}", "href": f"#/enquiries/{e.id}"})
    for c in db.query(Company).filter(Company.name.ilike(like)).limit(5):
        out.append({"type": "Company", "label": c.name, "sub": f"{c.kind}{', ' + c.country if c.country else ''}", "href": f"#/companies/{c.id}"})
    for c in db.query(Contact).filter(or_(Contact.full_name.ilike(like), Contact.email.ilike(like))).limit(5):
        out.append({"type": "Contact", "label": c.full_name, "sub": c.email or "", "href": f"#/companies/{c.company_id}" if c.company_id else "#/contacts"})
    for x in _q_scope(db, user).filter(or_(Quotation.ref.ilike(like), Quotation.title.ilike(like))).limit(5):
        out.append({"type": "Quotation", "label": x.ref, "sub": x.title, "href": f"#/quotations/{x.id}"})
    for l in scoped(db.query(Lead), Lead, user).filter(Lead.title.ilike(like)).limit(5):
        out.append({"type": "Lead", "label": l.title, "sub": l.source, "href": f"#/leads/{l.id}"})
    for o in scoped(db.query(Opportunity), Opportunity, user, "owner_id").filter(Opportunity.title.ilike(like)).limit(5):
        out.append({"type": "Opportunity", "label": o.title, "sub": o.division, "href": f"#/opportunities/{o.id}"})
    return out
