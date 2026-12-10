"""Public website (the TIG site design, server-rendered for SEO) plus the portal shells."""
import json
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.templating import Jinja2Templates
from markupsafe import Markup, escape
from sqlalchemy.orm import Session

from ..config import BASE_DIR, settings
from ..db import get_db
from ..models import DIVISION_LABELS, ContentBlock, Product

router = APIRouter(include_in_schema=False)
templates = Jinja2Templates(directory=str(BASE_DIR / "app" / "templates"))


def paras(text: str | None) -> Markup:
    """Plain text → paragraphs. Lines starting with '- ' become a list. Everything is escaped."""
    if not text:
        return Markup("")
    out = []
    for chunk in text.strip().split("\n\n"):
        lines = [l for l in chunk.splitlines() if l.strip()]
        if lines and all(l.lstrip().startswith("- ") for l in lines):
            out.append("<ul>" + "".join(f"<li>{escape(l.lstrip()[2:])}</li>" for l in lines) + "</ul>")
        else:
            out.append("<p>" + "<br>".join(str(escape(l.strip())) for l in lines) + "</p>")
    return Markup("".join(out))


templates.env.filters["paras"] = paras
templates.env.globals.update(settings=settings, year=date.today().year)

# path: (template, <title>, meta description, nav label or None)
PAGES = {
    "/": ("site/index.html", "TIG Group | Metals, commodities and integrated logistics",
          "TIG Group: metals, coffee, commodities, diamonds and integrated logistics. Request a quotation "
          "or ask the TIG Assistant.", "Home"),
    "/about": ("site/about.html", "About | TIG Group", "About TIG Group Limited and Global TIGS Holdings.", "About"),
    "/divisions": ("site/divisions.html", "Divisions | TIG Group",
                   "TIG divisions: Metals, Coffee, Commodities, Diamonds and Logistics.", "Divisions"),
    "/commodities": ("site/commodities.html", "Commodities | TIG Group",
                     "Commodities traded by TIG Group with origin, specifications and packaging. "
                     "Request a quotation for any product.", "Commodities"),
    "/logistics": ("site/logistics.html", "Logistics | TIG Group",
                   "TIG Logistics: ocean, air, inland, warehousing, cold chain and customs.", "Logistics"),
    "/customs": ("site/customs.html", "Customs | TIG Group", "Customs clearance services and document checklist.", "Customs"),
    "/compliance": ("site/compliance.html", "Licences & compliance | TIG Group",
                    "TIG Group licences, due diligence and data protection.", None),
    "/contact": ("site/contact.html", "Contact | TIG Group",
                 "Send TIG Group an enquiry or request a quotation. Every request gets a reference number.", "Contact"),
}
NAV = [(p, v[3]) for p, v in PAGES.items() if v[3]]


def render(request: Request, db: Session, path: str, extra: dict | None = None, status: int = 200,
           title=None, description=None, template=None):
    tpl, t, d, _ = PAGES.get(path, (template, title, description, None))
    b = {x.key: x for x in db.query(ContentBlock).all()}
    ctx = {"request": request, "path": path, "title": title or t, "description": description or d,
           "canonical": settings.SITE_URL + path, "nav": NAV, "b": b,
           "has_drafts": settings.SHOW_DRAFT_BANNER and any(not x.approved for x in b.values()),
           "org_jsonld": json.dumps({"@context": "https://schema.org", "@type": "Organization",
                                     "name": "TIG Group", "legalName": "Global TIGS Holdings Limited",
                                     "url": settings.SITE_URL, "logo": settings.SITE_URL + "/assets/logo-512.png",
                                     "sameAs": [u for u in settings.SOCIAL.values() if u]})}
    ctx.update(extra or {})
    return templates.TemplateResponse(request, template or tpl, ctx, status_code=status)


def published(db):
    return db.query(Product).filter(Product.published.is_(True)).order_by(Product.position, Product.name).all()


def _simple(path):
    def view(request: Request, db: Session = Depends(get_db)):
        return render(request, db, path)
    return view


for _p in ("/", "/about", "/divisions", "/logistics", "/customs", "/compliance"):
    router.add_api_route(_p, _simple(_p), methods=["GET"], response_class=HTMLResponse)


@router.get("/commodities", response_class=HTMLResponse)
def commodities(request: Request, category: str | None = None, db: Session = Depends(get_db)):
    items = published(db)
    cats = sorted({p.category for p in items})
    if category:
        items = [p for p in items if p.category == category]
    return render(request, db, "/commodities", {"products": items, "categories": cats, "active": category})


@router.get("/commodities/{slug}", response_class=HTMLResponse)
def commodity(slug: str, request: Request, db: Session = Depends(get_db)):
    p = db.query(Product).filter(Product.slug == slug, Product.published.is_(True)).first()
    if not p:
        raise HTTPException(404)
    specs = json.loads(p.specs_json) if p.specs_json else []
    ld = json.dumps({"@context": "https://schema.org", "@type": "Product", "name": p.name,
                     "description": p.summary or "", "category": p.category,
                     "brand": {"@type": "Organization", "name": "TIG Group"}})
    return render(request, db, f"/commodities/{slug}", {"p": p, "specs": specs, "product_jsonld": ld},
                  template="site/commodity.html", title=f"{p.name} | TIG Group",
                  description=(p.summary or f"{p.name} traded by TIG Group.")[:155])


@router.get("/contact", response_class=HTMLResponse)
def contact(request: Request, type: str = "enquiry", product: str | None = None, division: str | None = None,
            origin: str | None = None, destination: str | None = None, cargo: str | None = None,
            db: Session = Depends(get_db)):
    return render(request, db, "/contact", {
        "products": published(db), "form_kind": "quotation" if type == "quotation" else "enquiry",
        "divisions": list(DIVISION_LABELS.items()),
        "preselect_division": division if division in DIVISION_LABELS else ("commodities" if product else "general"),
        "prefill": {"product": (product or "")[:200], "origin": (origin or "")[:120],
                    "destination": (destination or "")[:160], "cargo": cargo or ""}})


# Old static-site links (about.html, contact.html …) keep working.
@router.get("/{name}.html")
def legacy(name: str):
    target = "/" if name == "index" else f"/{name}"
    if target not in PAGES:
        raise HTTPException(404)
    return RedirectResponse(target, status_code=301)


@router.get("/portal", response_class=HTMLResponse)
def portal(request: Request):
    return templates.TemplateResponse(request, "apps/portal.html", {"request": request})


@router.get("/staff", response_class=HTMLResponse)
def staff(request: Request):
    return templates.TemplateResponse(request, "apps/staff.html", {"request": request})


@router.get("/robots.txt", response_class=PlainTextResponse)
def robots():
    lines = ["User-agent: *", "Disallow: /portal", "Disallow: /staff", "Disallow: /api/"]
    if settings.ENV != "production":
        lines = ["User-agent: *", "Disallow: /"]  # keep staging out of search results
    return "\n".join(lines + [f"Sitemap: {settings.SITE_URL}/sitemap.xml"]) + "\n"


@router.get("/sitemap.xml")
def sitemap(db: Session = Depends(get_db)):
    urls = list(PAGES) + [f"/commodities/{p.slug}" for p in published(db)]
    body = "".join(f"<url><loc>{settings.SITE_URL}{u}</loc></url>" for u in urls)
    return Response(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/'
                    f'sitemap/0.9">{body}</urlset>', media_type="application/xml")
