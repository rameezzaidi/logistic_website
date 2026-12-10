# Delivery phases

The brief (section 16) defines nine phases. The website is the first priority; CRM, integrations and
social media run in the same plan. Durations assume TIG Group returns each approval within 3 working
days. Total: **14 weeks** from signed scope to handover, with the public website live at the end of week 7.

| # | Phase | Weeks | Depends on | Approval milestone |
|---|---|---|---|---|
| 1 | Requirements and planning | 1–2 | Signed scope | **M1** Final scope + architecture approved |
| 2 | Design and approval | 2–3 | M1 | **M2** Design direction + key layouts approved |
| 3 | Website development | 3–7 | M2 | **M3** Website on staging, content approved → website go-live |
| 4 | CRM implementation | 5–9 | M1 | **M4** CRM workflows signed off on staging |
| 5 | System integration | 7–10 | M3, M4, provider choices | **M5** Integrations demonstrated |
| 6 | Security and infrastructure | 3–11 (continuous) | — | Security report reviewed |
| 7 | SEO and social media | 6–11 | M3, TIG business emails | **M6** Accounts handed to TIG Group |
| 8 | Testing and QA | 11–13 | M5 | **M7** Acceptance test report signed |
| 9 | Deployment and handover | 13–14 | M7 | **M8** Final acceptance + ownership transfer |

## What is already built in this codebase, phase by phase

### Phase 1 – Requirements and planning
- Architecture, data model and integration plan: `docs/ARCHITECTURE.md`
- CRM recommendation with both priced options: `docs/CRM_OPTIONS.md`
- Open questions for TIG Group listed in `README.md` → *Before go-live*

### Phase 2 – Design and approval
- Visual identity applied across site and portals: harbour navy, brass, condensed display type
  (Big Shoulders Display) with Instrument Sans for text; tokens in `app/static/css/site.css`
- Responsive layouts for desktop, tablet and mobile; reduced-motion and keyboard focus respected

### Phase 3 – Website development
- Pages: Home, About, Divisions, Commodities (list + product pages), Logistics, Licences & Compliance,
  Contact, Careers (behind `CAREERS_ENABLED`), 404
- Enquiry and quotation forms: validation, secure attachments, acknowledgement email, team email
  routed by division, server-side storage, automatic CRM registration, status tracking
- Customer portal: register/sign in, profile, password, enquiries, quotation accept/decline,
  documents, shipments, notifications
- Staff portal: enquiries, assignment, status, notes, content and catalogue management
- Content approval gate: draft text shows a preview banner on staging and is hidden in production

### Phase 4 – CRM (Option B, custom)
- Companies (customer / supplier / partner / prospect), contacts, de-duplication
- Leads with source, division, potential, owner, follow-up dates; conversion to opportunities
- Configurable pipeline (Kanban), won/lost reasons enforced, expected value and volume
- Quotations: lines, currency, validity, Draft → Under Review → approved by a second person → Sent →
  Accepted / Rejected / Expired; edits reset approval; automatic expiry
- Tasks, reminders, activity timeline (notes, calls, emails, meetings), documents
- Dashboards from recorded data only (values never estimated; missing values are counted)
- Permissions: staff see their own and unassigned records; managers and admins see all; CSV export

### Phase 5 – System integration
- One database and API: website forms, portals, CRM and AI share the same records (no re-entry)
- Email outbox with retries and failure log; in-app notifications
- TIG AI Assistant grounded on approved knowledge + published products, with human hand-off into CRM
- Shipment tracking: manual updates now; signed, idempotent webhook ready for the chosen provider
- Integration log in **Staff → System**

### Phase 6 – Security and infrastructure
- See `docs/SECURITY.md` and `docs/BACKUP_DR.md`

### Phase 7 – SEO and social media
- Titles, meta descriptions, canonical URLs, Open Graph, Organization + Product structured data,
  XML sitemap, robots.txt (staging blocked from indexing), Search Console verification tag, GA4
- Social links configured from `.env`; account creation, branding and initial content are service work
  (see quotation)

### Phase 8 – Testing and QA
- `pytest -q`: 21 acceptance tests; browser checks of every page and the end-to-end quotation flow

### Phase 9 – Deployment and handover
- Docker Compose stack with automatic HTTPS, `docs/DEPLOYMENT.md`, `docs/ADMIN_GUIDE.md`
- Handover: repository, server, database, DNS and administrator access transferred to TIG Group
