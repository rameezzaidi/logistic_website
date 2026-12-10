# Architecture and integration

## System diagram

```mermaid
flowchart LR
  V[Website visitor] -->|pages, forms| W[Public website<br/>server-rendered]
  V -->|questions| AI[TIG AI Assistant]
  C[Customer] -->|sign in| P[Customer portal]
  S[TIG staff] -->|sign in + 2-step| SP[Staff portal / CRM]

  W & AI & P & SP --> API[FastAPI application<br/>auth · CSRF · rate limits · audit]
  API --> DB[(PostgreSQL<br/>single source of truth)]
  API --> FS[(Document storage<br/>outside web root)]
  API --> OB[Email outbox] --> SMTP[Transactional email provider]
  AI -->|approved passages only| LLM[AI provider - optional]
  TP[Tracking provider] -->|signed webhook| API
  WK[Worker] --> OB
  WK -->|expiry, reminders| DB
  BK[Backup job] -->|DB + documents| OFF[(Off-site encrypted storage)]
  W -.-> GA[Google Analytics / Search Console]
```

## Primary source of each type of information

| Information | Primary system | Read by |
|---|---|---|
| Companies, contacts, leads, opportunities, quotations, tasks | CRM tables | Portal (own company only), dashboards |
| Enquiries | Created by website / portal / AI hand-off, owned by CRM | Customer portal |
| Customer accounts | `users` (role customer) linked to CRM company + contact | — |
| Product catalogue, page text | Staff portal (content management) | Website, AI assistant |
| AI answers | Approved knowledge entries + published products | AI assistant |
| Shipment status | Tracking provider (when connected) else TIG staff | Customer portal |

## Data flows

1. **Website enquiry** → validated (server) → company + contact found or created (name/email
   de-duplication) → enquiry stored with reference → lead reused or created → owner assigned
   (least open leads) → acknowledgement + team emails queued → owner notified → visible in portal if
   the customer has (or later creates) an account with the same email.
2. **Customer registration** → user created → linked to CRM company/contact → earlier enquiries from
   the same email attached.
3. **Quotation** → drafted by staff → submitted → approved by a different manager/admin → sent →
   email + portal notification → customer accepts/declines → owner notified; expires automatically.
4. **AI assistant** → retrieval over approved content → answer (extractive, or LLM rephrasing of the
   retrieved passages) → price/availability/human requests → hand-off form → enquiry in CRM.
5. **Shipment** → staff update or provider webhook (HMAC-signed, duplicate-safe) → status history →
   customer notification; the portal shows whether data is manual or from the carrier feed.

## Integrations and external services

| Integration | Included in build | Paid service? | Notes |
|---|---|---|---|
| Transactional email (SMTP) | Yes | Usually low monthly fee | Amazon SES, Postmark, or TIG's Microsoft 365 / Google Workspace |
| AI provider | Yes | Usage-based | Works with zero AI cost in extractive mode |
| Spam protection | Honeypot + rate limit built in; Turnstile optional | Free | Cloudflare Turnstile |
| Shipment tracking | Webhook + manual updates | Provider subscription | Carrier/aggregator to be chosen; adapter work per provider |
| Analytics / Search Console | Yes | Free | GA4 + GSC |
| Off-site backups | Yes | Storage fee | Any S3-compatible bucket |
| WhatsApp / SMS | Not included | Per message | Quoted separately per section 4.4 |
| Social media | Links + structured data | Free accounts | Ads budgets priced separately |

## Limitations and dependencies
- Live tracking depends on the provider TIG Group selects and its API access.
- AI answers are limited to approved content by design; quality depends on the knowledge entries.
- Rate limiting is per process; when running several servers, move it to Redis.
- Schema changes after go-live should use Alembic migrations.

## Ownership
TIG Group owns the domain, repository, server, database, documents, social accounts and all
credentials. All services are registered with TIG-controlled business email addresses.
