"""Customer portal API. Every query is scoped to the signed-in customer's own user / company,
so one customer can never read another customer's records."""
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import client_ip, customer_required
from ..models import Attachment, Enquiry, Notification, Quotation, Shipment, User
from ..services.core import audit, log_activity, notify

router = APIRouter(prefix="/api/portal", tags=["customer portal"])
CUSTOMER_QUOTE_STATUSES = ("Sent", "Accepted", "Rejected", "Expired")


def _enquiry_scope(db, user: User):
    cond = [Enquiry.customer_user_id == user.id]
    if user.company_id:
        cond.append(Enquiry.company_id == user.company_id)
    return db.query(Enquiry).filter(or_(*cond))


def _quote_scope(db, user: User):
    if not user.company_id:
        return db.query(Quotation).filter(Quotation.id == -1)
    return db.query(Quotation).filter(Quotation.company_id == user.company_id,
                                      Quotation.status.in_(CUSTOMER_QUOTE_STATUSES))


SHIP_STEPS = ["Booked", "Cargo received", "Departed", "In transit", "Arrived", "Customs clearance", "Delivered"]
STEP_ALIAS = {"Loaded": "Cargo received", "Transhipment": "In transit", "Out for delivery": "Customs clearance"}


@router.get("/summary")
def summary(user: User = Depends(customer_required), db: Session = Depends(get_db)):
    enq = _enquiry_scope(db, user)
    awaiting = _quote_scope(db, user).filter(Quotation.status == "Sent").order_by(Quotation.valid_until).all()
    ships = (db.query(Shipment).filter(Shipment.company_id == user.company_id, Shipment.status != "Delivered")
             .order_by(Shipment.eta).limit(4).all() if user.company_id else [])
    def step(status):
        st = STEP_ALIAS.get(status, status)
        return SHIP_STEPS.index(st) if st in SHIP_STEPS else 0
    return {
        "open_enquiries": enq.filter(Enquiry.status.notin_(("Won", "Lost", "Closed"))).count(),
        "total_enquiries": enq.count(),
        "quotations_awaiting": len(awaiting),
        "quotations_total": _quote_scope(db, user).count(),
        "shipments": db.query(Shipment).filter(Shipment.company_id == user.company_id).count() if user.company_id else 0,
        "unread": db.query(Notification).filter(Notification.user_id == user.id, Notification.read.is_(False)).count(),
        "awaiting_quotes": [{"id": q.id, "ref": q.ref, "title": q.title, "amount": q.amount, "currency": q.currency,
                             "valid_until": q.valid_until.isoformat() if q.valid_until else None} for q in awaiting[:3]],
        "active_shipments": [{"reference": s.reference, "status": s.status, "origin": s.origin,
                              "destination": s.destination, "mode": s.mode,
                              "eta": s.eta.isoformat() if s.eta else None, "step": step(s.status),
                              "data_source": s.data_source} for s in ships],
        "steps": SHIP_STEPS,
        "recent": [{"ref": e.ref, "kind": e.kind, "status": e.status, "products": e.products,
                    "created_at": e.created_at.isoformat()} for e in enq.order_by(Enquiry.created_at.desc()).limit(5)],
    }


@router.get("/enquiries")
def my_enquiries(user: User = Depends(customer_required), db: Session = Depends(get_db)):
    rows = _enquiry_scope(db, user).order_by(Enquiry.created_at.desc()).all()
    return [{"id": e.id, "ref": e.ref, "kind": e.kind, "division": e.division, "status": e.status,
             "products": e.products, "quantity": e.quantity, "message": e.message,
             "created_at": e.created_at.isoformat()} for e in rows]


@router.get("/quotations")
def my_quotations(user: User = Depends(customer_required), db: Session = Depends(get_db)):
    rows = _quote_scope(db, user).order_by(Quotation.created_at.desc()).all()
    out = []
    for q in rows:
        docs = db.query(Attachment).filter(Attachment.entity_type == "quotation", Attachment.entity_id == q.id,
                                           Attachment.customer_visible.is_(True)).all()
        out.append({"id": q.id, "ref": q.ref, "title": q.title, "status": q.status, "amount": q.amount,
                    "currency": q.currency, "valid_until": q.valid_until.isoformat() if q.valid_until else None,
                    "terms": q.terms, "lines_json": q.lines_json,
                    "documents": [{"id": d.id, "name": d.original_name} for d in docs]})
    return out


@router.post("/quotations/{qid}/{decision}")
def respond_quotation(qid: int, decision: str, request: Request, user: User = Depends(customer_required),
                      db: Session = Depends(get_db)):
    if decision not in ("accept", "reject"):
        raise HTTPException(404)
    q = _quote_scope(db, user).filter(Quotation.id == qid).first()
    if not q:
        raise HTTPException(404, "Quotation not found.")
    if q.status != "Sent":
        raise HTTPException(409, f"This quotation is {q.status.lower()} and can no longer be changed.")
    q.status = "Accepted" if decision == "accept" else "Rejected"
    log_activity(db, "quotation", q.id, f"Customer {user.full_name} marked the quotation {q.status}.",
                 kind="status", user=user)
    notify(db, q.created_by_id, f"{q.ref} {q.status.lower()} by customer", q.title, f"/staff#/quotations/{q.id}")
    audit(db, user, f"quotation.{decision}", "quotation", q.id, ip=client_ip(request))
    db.commit()
    return {"status": q.status}


@router.get("/documents")
def my_documents(user: User = Depends(customer_required), db: Session = Depends(get_db)):
    if not user.company_id:
        return []
    rows = db.query(Attachment).filter(Attachment.company_id == user.company_id,
                                       Attachment.customer_visible.is_(True)).all()
    return [{"id": a.id, "name": a.original_name, "size": a.size, "created_at": a.created_at.isoformat()}
            for a in rows]


@router.get("/documents/{aid}")
def download(aid: int, user: User = Depends(customer_required), db: Session = Depends(get_db)):
    a = db.get(Attachment, aid)
    own_enquiry = (a and a.entity_type == "enquiry" and
                   _enquiry_scope(db, user).filter(Enquiry.id == a.entity_id).first())
    if not a or not ((a.customer_visible and a.company_id and a.company_id == user.company_id) or own_enquiry):
        raise HTTPException(404, "Document not found.")
    audit(db, user, "document.download", "attachment", a.id)
    db.commit()
    return FileResponse(settings.UPLOAD_DIR / a.stored_name, filename=a.original_name, media_type=a.mime)


@router.get("/shipments")
def my_shipments(user: User = Depends(customer_required), db: Session = Depends(get_db)):
    if not user.company_id:
        return []
    rows = db.query(Shipment).filter(Shipment.company_id == user.company_id).order_by(Shipment.created_at.desc()).all()
    return [{"reference": s.reference, "mode": s.mode, "carrier": s.carrier, "origin": s.origin,
             "destination": s.destination, "status": s.status, "eta": s.eta.isoformat() if s.eta else None,
             "data_source": s.data_source,
             "last_synced_at": s.last_synced_at.isoformat() if s.last_synced_at else None,
             "events": [{"status": e.status, "location": e.location, "note": e.note,
                         "at": e.occurred_at.isoformat()} for e in s.events]} for s in rows]


@router.get("/notifications")
def my_notifications(user: User = Depends(customer_required), db: Session = Depends(get_db)):
    rows = (db.query(Notification).filter(Notification.user_id == user.id)
            .order_by(Notification.created_at.desc()).limit(50).all())
    return [{"id": n.id, "title": n.title, "body": n.body, "read": n.read,
             "created_at": n.created_at.isoformat()} for n in rows]


@router.post("/notifications/read")
def mark_read(user: User = Depends(customer_required), db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.user_id == user.id).update({Notification.read: True})
    db.commit()
    return {"ok": True}
