# TIG Group Digital Platform

Corporate website, customer portal, staff portal, custom CRM, TIG AI Assistant, shipment tracking and
administration for **TIG Group / Global TIGS Holdings Limited**, built to the *Website Development, CRM,
Digital Presence & System Integration* scope brief (12/09/2026).

| Layer | Technology |
|---|---|
| Backend | Python 3.12, FastAPI, SQLAlchemy 2 |
| Database | PostgreSQL 16 (production), SQLite (development) |
| Public website | The TIG site design (5 templates, dark/light) converted to server-rendered Jinja2 pages for SEO; forms, tracking, newsletter and chatbot wired to the API |
| Portals | Customer portal + staff CRM as ES-module single-page apps on the same API |
| Hosting | Docker Compose: app, background worker, PostgreSQL, Caddy (automatic HTTPS) |

## Run locally (5 minutes)

```bash
pip install -r requirements.txt
python -m scripts.seed --demo          # creates tables, draft page content, sample data
uvicorn app.main:app --reload
```

| URL | What |
|---|---|
| http://localhost:8000 | Public website |
| http://localhost:8000/portal | Customer portal |
| http://localhost:8000/staff | Staff workspace (CRM + admin) |
| http://localhost:8000/api/docs | API reference (disabled in production) |

Demo accounts (password `Demo-Pass-2026`): `manager@tiggroup.example`, `staff@tiggroup.example`,
customer `buyer@example.com`. The seed prints the administrator password. Demo data is refused when
`TIG_ENV=production`.

```bash
pytest -q        # 21 acceptance tests mapped to section 18 of the brief
```

## Deploy

```bash
cp .env.example .env               # fill in domain, secrets, SMTP, AI key, etc.
docker compose up -d --build
docker compose exec app python -m scripts.seed      # first administrator from ADMIN_EMAIL / ADMIN_PASSWORD
crontab deploy/crontab             # backups every 6 h + weekly restoration test
```
Edit `deploy/Caddyfile` with TIG Group's domain. Details: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Project layout

```
app/
  main.py            security middleware (CSRF, CSP, HSTS…), error handling, startup
  models.py          data model: users, companies, contacts, enquiries, leads, pipeline, opportunities,
                     quotations, tasks, activity timeline, products, content, AI knowledge, shipments,
                     notifications, email outbox, integration log, audit log
  security.py        bcrypt, signed session cookies, CSRF tokens, TOTP two-step sign-in
  routers/
    pages.py         public website, sitemap.xml, robots.txt
    public_api.py    enquiry / quotation forms, AI assistant + human hand-off
    auth.py          register, sign in (+MFA), profile, password
    portal.py        customer portal API (strictly scoped to the customer's company)
    crm.py           staff CRM API + dashboards
    admin.py         users, content, catalogue, AI knowledge, shipments, tracking webhook, exports, backups
  services/          CRM intake & de-duplication, email outbox, AI assistant, uploads, rate limiting
  templates/site/    website pages in the TIG site design (base, home, about, divisions, commodities,
                     logistics, customs, compliance, contact, 404)
  templates/apps/    customer portal + staff workspace shells
  static/site/       TIG site assets served at /assets: style.css, app.js (animations, slider, live forms,
                     chatbot), platform.css, boot.js, logo, self-hosted fonts
  static/js|css      portal + staff apps (app-core.js, portal.js, staff.js, app.css)
scripts/             seed, backup / restore / restoration test, background worker
tests/               acceptance tests
docs/                phases, architecture, CRM options, security, backups, deployment, acceptance
```

## Documentation

- [docs/PHASES.md](docs/PHASES.md) – the nine delivery phases, what each contains, durations and approvals
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) – system diagram, data flows, integrations, paid services
- [docs/CRM_OPTIONS.md](docs/CRM_OPTIONS.md) – Option A (established CRM) vs Option B (this custom CRM)
- [docs/SECURITY.md](docs/SECURITY.md) – implemented protections and how they were tested
- [docs/BACKUP_DR.md](docs/BACKUP_DR.md) – backups, retention, restoration and recovery procedures
- [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) – section 18 acceptance criteria mapped to tests
- [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) – day-to-day guide for TIG Group staff and administrators
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) – server, domain, DNS, email and go-live checklist

## Before go-live (TIG Group inputs)

1. Pick the final look: `SITE_TEMPLATE` (aurum, meridian, terra, nova, atlas) and `SITE_MODE` (dark, light).
   The template switcher bar only appears outside production.
2. Approve the footer/contact details and compliance text in **Staff → Page content**; unapproved text is never shown in production.
   Confirm or edit the hard-coded marketing claims in `app/templates/site/*.html` (see docs/CONTENT_REVIEW.md).
3. Add and publish the real commodities in **Staff → Catalogue**; approve the **AI knowledge** entries (drafted from the site copy).
4. Confirm licences for the compliance page, public contact details, and whether Careers is enabled.
5. Provide the domain, a TIG-controlled business email for SMTP and social accounts, and choose the
   tracking provider and AI provider.
