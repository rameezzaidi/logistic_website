# Deployment and handover

## Server
A single VPS (2 vCPU, 4 GB RAM, 80 GB SSD) runs the full stack for the expected load; Ubuntu 24.04
with Docker. Any provider works (AWS Lightsail, DigitalOcean, Hetzner, Azure).

```bash
git clone <TIG repository> /opt/tig-platform && cd /opt/tig-platform
cp .env.example .env && nano .env         # see below
export POSTGRES_PASSWORD=...               # also used inside DATABASE_URL
nano deploy/Caddyfile                      # set TIG Group's domain
docker compose up -d --build
docker compose exec app python -m scripts.seed
crontab deploy/crontab
```

## Required `.env` values
`TIG_ENV=production`, `SITE_URL`, `SECRET_KEY` (64 random chars), `DATABASE_URL`, `ADMIN_EMAIL`,
`ADMIN_PASSWORD`, SMTP settings, `TEAM_INBOX`, `DIVISION_INBOXES`. Optional: AI, Turnstile, tracking
webhook secret, GA4, Search Console, social URLs, off-site backup bucket.

## DNS
- `A` records for `@` and `www` → server IP (Caddy issues HTTPS certificates automatically).
- Email sending domain: SPF, DKIM and DMARC records from the chosen email provider.

## Go-live checklist
- [ ] `pytest -q` passes on the release
- [ ] All page content approved; real products published; sample data absent
- [ ] Logo replaced; favicon and Open Graph image checked
- [ ] Administrator and managers have two-step sign-in on
- [ ] Test enquiry received by the right inbox and visible in CRM
- [ ] Backup run and restoration test passed
- [ ] Search Console verified, sitemap submitted, GA4 receiving data
- [ ] Uptime monitor on `https://<domain>/api/health`

## Handover to TIG Group
Repository (admin rights), server account, database credentials, DNS/registrar access, email provider,
AI provider, backup bucket, tracking provider, social media accounts, this documentation, and the
administrator training session.
