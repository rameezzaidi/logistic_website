"""Initialise the database.

    python -m scripts.seed                 # stages, content blocks (draft), first administrator
    python -m scripts.seed --demo          # + clearly-labelled sample data for demonstrations

In production set ADMIN_EMAIL and ADMIN_PASSWORD; no default passwords are ever created there.
"""
import json
import os
import secrets
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.models import (Company, ContentBlock, KnowledgeDoc, Opportunity, PipelineStage, Product,  # noqa: E402
                        Shipment, ShipmentEvent, Task, User)
from app.security import hash_password  # noqa: E402
from app.services.crm import ensure_stages, link_customer_to_crm, register_enquiry  # noqa: E402

# Editable blocks used by the website (footer, contact page, compliance page). Every block starts
# unapproved; TIG Group edits and approves it in Staff > Page content.
CONTENT = {
    "site.contact_email": ("Public email", "[TIG Group to confirm the public sales email]"),
    "site.contact_phone": ("Public phone / WhatsApp", "[TIG Group to confirm the public phone number]"),
    "site.address": ("Head office", "No. 4 Talbot Street, New Providence, Nassau, The Bahamas"),
    "compliance.licences": ("Licences and registrations", ""),
    "compliance.privacy": ("Data protection", "TIG Group stores the details you submit only to respond to your request "
                           "and manage the business relationship. Access is limited to authorised staff, data is "
                           "encrypted in transit and backed up securely. To ask for a copy or deletion of your data, "
                           "contact the team."),
}

# Knowledge for the TIG AI Assistant, taken from the website copy. Starts unapproved (not used)
# until a manager approves each entry in Staff > AI knowledge.
KNOWLEDGE = [
    ("About TIG Group", "/about",
     "TIG Group Limited operates across raw materials, trade and integrated logistics, with five divisions: "
     "TIG Metals, TIG Coffee, TIG Commodities, TIG Diamonds and TIG Logistics. The divisions share one compliance "
     "and due-diligence team and one digital platform for bookings, customs and tracking. TIG Group is part of "
     "Global TIGS Holdings Limited, Nassau, The Bahamas."),
    ("TIG Metals", "/divisions#metals",
     "TIG Metals handles copper, coltan and precious-metals sourcing, offtake and supply, with documented provenance, "
     "assay and compliance checks, and long-term supply agreements."),
    ("TIG Coffee", "/divisions#coffee",
     "TIG Coffee works with East African growers and cooperatives to move green coffee and cashew to roasters and "
     "traders worldwide, including grading, export documentation, logistics and traceability from grower to buyer."),
    ("TIG Commodities (timber)", "/divisions#commodities",
     "TIG Commodities covers timber and lumber trading, milling and wood processing, and furniture manufacturing in "
     "bulk or custom orders, with legal-origin documentation."),
    ("TIG Diamonds", "/divisions#diamonds",
     "TIG Diamonds trades rough and polished stones with certification and grading, secure handling and shipping, and "
     "compliance and origin checks."),
    ("TIG Logistics services", "/logistics",
     "TIG Logistics offers contract logistics and warehousing, depot services, cold chain, customs services, air "
     "freight, inland transport by road, rail or barge, e-commerce parcel delivery and Value Protect cover for "
     "high-value shipments."),
    ("Cold chain", "/logistics#cold",
     "Cold chain handling uses reefer containers and cold storage with temperature monitoring for perishables, "
     "pharma and other temperature-sensitive goods."),
    ("Customs documents", "/customs",
     "Customs clearance usually needs a commercial invoice, packing list, customs declaration, any import or export "
     "licence required for the goods or destination, a certificate of origin when required, and the bill of lading "
     "or airway bill. Rules differ by country; some goods are prohibited or need licences. TIG trade consultants "
     "advise on tariff classification, duties and regulations."),
    ("How to get a quotation", "/contact?type=quotation",
     "Request a quotation through the contact page or the TIG Assistant. The team prepares a written quotation, "
     "which is approved internally before it is sent. Prices and availability are confirmed only in that quotation."),
    ("Shipment tracking", "/contact#track",
     "Customers can track a shipment on the contact page with the shipment reference and the email used for the "
     "booking, or see all their shipments after signing in to the customer portal."),
]


def base(db):
    ensure_stages(db)
    for key, (title, body) in CONTENT.items():
        if not db.query(ContentBlock).filter_by(key=key).first():
            db.add(ContentBlock(key=key, title=title or None, body=body, approved=False))
    email = os.getenv("ADMIN_EMAIL")
    pw = os.getenv("ADMIN_PASSWORD")
    if settings.ENV == "production" and not (email and pw):
        raise SystemExit("Set ADMIN_EMAIL and ADMIN_PASSWORD to create the first administrator in production.")
    if not db.query(User).filter(User.role == "admin").first():
        email = email or "admin@tiggroup.example"
        pw = pw or ("Dev-" + secrets.token_urlsafe(9) + "1a")
        db.add(User(email=email, full_name="TIG Administrator", role="admin", password_hash=hash_password(pw)))
        print(f"Administrator: {email}  password: {pw}  (change it after first sign-in)")
    if not db.query(KnowledgeDoc).count():
        for title, url, body in KNOWLEDGE:
            db.add(KnowledgeDoc(title=title, url=url, body=body, approved=False))


DEMO_PRODUCTS = [
    ("Sample – Copper cathodes", "Metals", "Sample origin", "Illustrative listing for demonstration.",
     [{"label": "Grade", "value": "Sample value"}, {"label": "Assay", "value": "Sample value"}], "Bundles"),
    ("Sample – Green coffee (Arabica)", "Coffee", "Sample origin", "Illustrative listing for demonstration.",
     [{"label": "Screen size", "value": "Sample value"}, {"label": "Moisture", "value": "Sample value"}], "60 kg jute bags"),
    ("Sample – Raw cashew nuts", "Coffee", "Sample origin", "Illustrative listing for demonstration.",
     [{"label": "Outturn", "value": "Sample value"}], "80 kg bags"),
    ("Sample – Sawn hardwood timber", "Timber", "Sample origin", "Illustrative listing for demonstration.",
     [{"label": "Species", "value": "Sample value"}, {"label": "Dimensions", "value": "Sample value"}], "Bundles in 40 ft containers"),
    ("Sample – Rough diamonds", "Diamonds", "Sample origin", "Illustrative listing for demonstration.",
     [{"label": "Certification", "value": "Sample value"}], "Sealed parcels"),
]


def demo(db):
    pw = "Demo-Pass-2026"
    people = [("manager@tiggroup.example", "Mina Manager", "manager"), ("staff@tiggroup.example", "Sam Staff", "staff"),
              ("staff2@tiggroup.example", "Tara Trade", "staff")]
    for email, name, role in people:
        if not db.query(User).filter_by(email=email).first():
            db.add(User(email=email, full_name=name, role=role, password_hash=hash_password(pw)))
    db.flush()
    for i, (name, cat, origin, summary, specs, pack) in enumerate(DEMO_PRODUCTS):
        slug = name.lower().replace("sample – ", "sample-").replace(" ", "-").replace("%", "")
        if not db.query(Product).filter_by(slug=slug).first():
            db.add(Product(slug=slug, name=name, category=cat, origin=origin, summary=summary,
                           description="This is sample catalogue content used to demonstrate the layout. "
                                       "Replace it with products approved by TIG Group.",
                           specs_json=json.dumps(specs), packaging=pack, published=True, position=i))
    db.query(KnowledgeDoc).update({KnowledgeDoc.approved: True})  # demo only: TIG approves for real
    if not db.query(User).filter_by(email="buyer@example.com").first():
        u = User(email="buyer@example.com", full_name="Bola Buyer", role="customer", password_hash=hash_password(pw))
        db.add(u)
        db.flush()
        link_customer_to_crm(db, u, "Sample Foods Ltd", "Nigeria")
        e = register_enquiry(db, {"full_name": "Bola Buyer", "email": "buyer@example.com", "company_name": "Sample Foods Ltd",
                                  "country": "Nigeria", "division": "coffee", "kind": "quotation",
                                  "products": "Sample – Green coffee (Arabica)", "quantity": "4 containers per month",
                                  "origin": "Mombasa, KE", "destination": "Hamburg, DE", "incoterm": "CIF",
                                  "message": "Please quote monthly supply for 6 months."}, customer=u)
        register_enquiry(db, {"full_name": "Chen Wei", "email": "chen@example.org", "company_name": "Example Trading Co",
                              "country": "Singapore", "division": "logistics",
                              "message": "We need sea freight for 4 containers per month. Can you assist?"})
        stage = db.query(PipelineStage).filter_by(name="Quotation").first()
        db.add(Opportunity(title="Green coffee 6-month supply (sample)", division="coffee", stage_id=stage.id,
                           value=None, company_id=u.company_id, lead_id=e.lead_id,
                           owner_id=db.query(User).filter_by(role="staff").first().id,
                           expected_close=date.today() + timedelta(days=30)))
        s = Shipment(reference="TIG-SAMPLE-001", company_id=u.company_id, mode="sea", carrier="Sample Line",
                     origin="Mombasa, KE", destination="Hamburg, DE", status="In transit",
                     eta=date.today() + timedelta(days=12))
        db.add(s)
        db.flush()
        db.add_all([ShipmentEvent(shipment_id=s.id, status="Booked", location="Mombasa, KE"),
                    ShipmentEvent(shipment_id=s.id, status="In transit", location="At sea")])
        db.add(Task(title="Call Sample Foods about volumes", due_on=date.today() - timedelta(days=1),
                    assignee_id=db.query(User).filter_by(role="staff").first().id))
    print(f"Demo users (password {pw}): manager@tiggroup.example, staff@tiggroup.example, buyer@example.com (customer)")


if __name__ == "__main__":
    Base.metadata.create_all(engine)
    db = SessionLocal()
    base(db)
    db.commit()
    if "--demo" in sys.argv:
        if settings.ENV == "production":
            raise SystemExit("Demo data cannot be loaded in production.")
        demo(db)
        db.commit()
    db.close()
