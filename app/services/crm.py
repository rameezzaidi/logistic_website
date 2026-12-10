"""CRM intake: every website enquiry, quotation request, AI hand-off and customer registration
lands here, so the CRM stays the single record of companies, contacts and leads."""
from datetime import date, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..models import Company, Contact, Enquiry, Lead, PipelineStage, Quotation, User, now
from .core import audit, log_activity, name_key, next_ref, notify
from .mailer import queue_email


def find_or_create_company(db: Session, name: str | None, country: str | None = None,
                           kind: str = "prospect") -> Company | None:
    if not name or not name.strip():
        return None
    key = name_key(name)
    company = db.query(Company).filter(Company.name_key == key).first() if key else None
    if company:
        if country and not company.country:
            company.country = country
        return company
    company = Company(name=name.strip(), name_key=key, country=country, kind=kind)
    db.add(company)
    db.flush()
    log_activity(db, "company", company.id, "Company record created from website activity.")
    return company


def find_or_create_contact(db: Session, full_name: str, email: str, phone=None, position=None,
                           country=None, company: Company | None = None) -> Contact:
    email_n = email.strip().lower()
    contact = db.query(Contact).filter(func.lower(Contact.email) == email_n).first()
    if contact:
        contact.phone = contact.phone or phone
        contact.position = contact.position or position
        if company and not contact.company_id:
            contact.company_id = company.id
        return contact
    contact = Contact(full_name=full_name.strip(), email=email_n, phone=phone, position=position,
                      country=country, company_id=company.id if company else None)
    db.add(contact)
    db.flush()
    return contact


def default_owner(db: Session, division: str) -> User | None:
    """Simple routing: the staff member with the fewest open leads in the division."""
    staff = db.query(User).filter(User.role.in_(("staff", "manager")), User.is_active.is_(True)).all()
    if not staff:
        return None
    def load(u):
        return db.query(Lead).filter(Lead.assigned_to_id == u.id, Lead.status == "open").count()
    return sorted(staff, key=load)[0]


def register_enquiry(db: Session, data: dict, source: str = "website", customer: User | None = None,
                     ip: str | None = None) -> Enquiry:
    company = find_or_create_company(db, data.get("company_name"), data.get("country"))
    contact = find_or_create_contact(db, data["full_name"], data["email"], data.get("phone"),
                                     data.get("position"), data.get("country"), company)
    division = data.get("division") or "general"
    owner = default_owner(db, division)
    enquiry = Enquiry(ref=next_ref(db, "ENQ"), kind=data.get("kind", "enquiry"), division=division,
                      source=source, full_name=data["full_name"].strip(), email=data["email"].strip().lower(),
                      phone=data.get("phone"), company_name=data.get("company_name"),
                      position=data.get("position"), country=data.get("country"),
                      products=data.get("products"), quantity=data.get("quantity"),
                      incoterm=data.get("incoterm"), origin=data.get("origin"),
                      destination=data.get("destination"), cargo_type=data.get("cargo_type"),
                      message=data["message"].strip(), company_id=company.id if company else None,
                      contact_id=contact.id, customer_user_id=customer.id if customer else None,
                      assigned_to_id=owner.id if owner else None, ip_address=ip)
    db.add(enquiry)
    db.flush()

    # Avoid duplicate leads: reuse the open lead for this contact + division if one exists.
    lead = (db.query(Lead).filter(Lead.contact_id == contact.id, Lead.division == division,
                                  Lead.status.in_(("open", "qualified"))).first())
    if not lead:
        label = "Quotation request" if enquiry.kind == "quotation" else "Enquiry"
        lead = Lead(title=f"{label}: {data.get('company_name') or data['full_name']}", source=source,
                    division=division, company_id=enquiry.company_id, contact_id=contact.id,
                    assigned_to_id=enquiry.assigned_to_id, follow_up_on=date.today() + timedelta(days=2))
        db.add(lead)
        db.flush()
        log_activity(db, "lead", lead.id, f"Lead created from {source} {enquiry.kind} {enquiry.ref}.")
    else:
        log_activity(db, "lead", lead.id, f"New {enquiry.kind} {enquiry.ref} added to this lead.")
    enquiry.lead_id = lead.id
    log_activity(db, "enquiry", enquiry.id, f"Received via {source}.")

    queue_email(db, enquiry.email, f"We received your {enquiry.kind} – {enquiry.ref}",
                f"Dear {enquiry.full_name},\n\nThank you for contacting TIG Group. Your {enquiry.kind} "
                f"has been registered under reference {enquiry.ref}. A member of our team will review it "
                f"and respond.\n\nThis is an acknowledgement only and does not constitute a commercial offer."
                f"\n\nTIG Group", "enquiry", enquiry.id)
    team = settings.DIVISION_INBOXES.get(division, settings.TEAM_INBOX)
    queue_email(db, team, f"[{enquiry.ref}] New {division} {enquiry.kind} from {enquiry.company_name or enquiry.full_name}",
                f"Reference: {enquiry.ref}\nFrom: {enquiry.full_name} <{enquiry.email}>\n"
                f"Company: {enquiry.company_name or '-'}\nCountry: {enquiry.country or '-'}\n"
                f"Products/services: {enquiry.products or '-'}\nQuantity: {enquiry.quantity or '-'}\n"
                f"Route: {enquiry.origin or '-'} -> {enquiry.destination or '-'}\nCargo: {enquiry.cargo_type or '-'}\n\n"
                f"{enquiry.message}\n\nOpen in staff portal: {settings.SITE_URL}/staff#/enquiries/{enquiry.id}",
                "enquiry", enquiry.id)
    if owner:
        notify(db, owner.id, f"New {enquiry.kind} {enquiry.ref}", enquiry.company_name or enquiry.full_name,
               f"/staff#/enquiries/{enquiry.id}")
    audit(db, customer, "enquiry.created", "enquiry", enquiry.id, f"source={source}", ip)
    return enquiry


def link_customer_to_crm(db: Session, user: User, company_name: str | None, country: str | None):
    company = find_or_create_company(db, company_name, country, kind="customer")
    contact = find_or_create_contact(db, user.full_name, user.email, user.phone, None, country, company)
    if company and company.kind == "prospect":
        company.kind = "customer"
    user.company_id = company.id if company else None
    user.contact_id = contact.id
    # Earlier anonymous enquiries from the same email now appear in the portal.
    db.query(Enquiry).filter(Enquiry.email == user.email, Enquiry.customer_user_id.is_(None)).update(
        {Enquiry.customer_user_id: user.id}, synchronize_session=False)


def expire_quotations(db: Session) -> int:
    rows = db.query(Quotation).filter(Quotation.status == "Sent", Quotation.valid_until.isnot(None),
                                      Quotation.valid_until < date.today()).all()
    for q in rows:
        q.status = "Expired"
        log_activity(db, "quotation", q.id, "Validity period ended; marked Expired.")
    return len(rows)


DEFAULT_STAGES = [("Qualification", 10), ("Needs analysis", 25), ("Quotation", 50),
                  ("Negotiation", 75), ("Won", 100), ("Lost", 0)]


def ensure_stages(db: Session):
    if db.query(PipelineStage).count():
        return
    for i, (name, p) in enumerate(DEFAULT_STAGES):
        db.add(PipelineStage(name=name, position=i, probability=p, is_won=name == "Won", is_lost=name == "Lost"))
    db.flush()


def won_stage(db):
    return db.query(PipelineStage).filter(PipelineStage.is_won.is_(True)).first()


def close_opportunity_timestamp(opp):
    opp.closed_at = now() if (opp.stage and (opp.stage.is_won or opp.stage.is_lost)) else None
