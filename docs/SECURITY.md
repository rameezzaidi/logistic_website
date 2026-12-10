# Security measures (brief section 9)

| Requirement | Implementation | Verified by |
|---|---|---|
| Secure authentication and password handling | bcrypt (cost 12); password policy; generic login errors; timing-equalised unknown users; lockout 15 min after 5 failures | `test_suspension_revokes_sessions_and_lockout` |
| Sessions | Signed JWT in `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookie; 60-min expiry; token version revokes all sessions on password change, role change, suspension, MFA reset | same test |
| Role-based access | `customer`, `staff`, `manager`, `admin`; staff see own + unassigned records; managers/admins see all; admin-only user, audit, export, backup, pipeline settings | `test_staff_see_own_and_unassigned…`, `test_customer_cannot_reach_staff_api` |
| Customer data separation | Every portal query filtered by the customer's user/company; foreign IDs return 404 | `test_customers_only_see_their_own_records` |
| Multi-factor authentication | TOTP (RFC 6238) for staff; required for managers/admins in production (`REQUIRE_MFA_FOR_PRIVILEGED`) | `test_mfa_for_privileged_accounts` |
| CSRF | Double-submit token on every cookie-authenticated state change | `test_csrf_required_for_cookie_sessions` |
| SQL injection | SQLAlchemy ORM with bound parameters only | Code review |
| XSS | Jinja2 autoescaping; portal templating escapes every value; strict Content-Security-Policy with no inline scripts | `test_public_pages_seo_and_headers` |
| Clickjacking, sniffing, referrer | `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS in production | same test |
| Rate limiting / anti-spam | Per-IP limits on login, registration, forms, AI; honeypot; optional Cloudflare Turnstile | `test_validation_honeypot_and_rate_limit` |
| Secure file uploads | Extension allow-list, size limit, content signature check, random stored names outside the web root, downloads only through permission checks, SHA-256 recorded | `test_upload_rejects_disguised_files` |
| Credentials and keys | Environment variables only; production refuses to start without `SECRET_KEY`; no default admin password in production | `scripts/seed.py`, `app/main.py` |
| Integrations | Tracking webhook requires HMAC-SHA256 signature; failures logged | `test_tracking_webhook_signed_and_idempotent` |
| Export safety | CSV formula injection neutralised; every export audited | `test_export_escapes_formula_injection` |
| Logging and monitoring | Audit log of sign-ins, failures, lockouts, permission changes, approvals, sends, downloads, exports, content edits; integration error log; `/api/health` for uptime monitors | Staff → Activity log / System |
| AI controls | No database or admin access; answers only from approved content; price/availability questions handed to humans; prompt-injection and data-probe questions refused | `test_ai_answers_only_from_approved_content…` |

## Incident and access-revocation procedure
1. Suspend the affected user in **Staff → Users** (signs them out everywhere immediately).
2. If a staff device is lost: reset that user's two-step sign-in and password.
3. If the server or a secret may be exposed: rotate `SECRET_KEY` (signs everyone out), database,
   SMTP, AI and webhook secrets; review **Activity log** and **System → Integration errors**.
4. If data is damaged: follow `docs/BACKUP_DR.md`.
5. Record the incident, affected records and actions taken; notify TIG Group management.

## Before launch
Run `pytest -q`, an external TLS check (ssllabs.com), a headers check (securityheaders.com) and an
OWASP ZAP baseline scan against staging; attach results to the acceptance report.
