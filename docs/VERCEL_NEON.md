# Vercel + Neon deployment

`vercel.json` + `index.py` run the FastAPI app (`app/main.py`) on Vercel. `.vercelignore` keeps the old PHP/static
site out of the deployment (the files stay in the repo).

## Vercel > Project > Settings > Environment Variables
| Name | Value |
|---|---|
| `TIG_ENV` | `production` |
| `DATABASE_URL` | Neon pooled connection string (`postgresql://...-pooler...`) |
| `SECRET_KEY` | long random string (64+ chars) |
| `SITE_URL` | your Vercel / custom domain, e.g. `https://xxx.vercel.app` |
| `UPLOAD_DIR` | `/tmp/uploads` |
| `BACKUP_DIR` | `/tmp/backups` |
| `REQUIRE_MFA_FOR_PRIVILEGED` | `false` until staff have set up two-step sign-in |

Vercel's disk is read-only/temporary: uploaded documents in `/tmp` do not persist. For permanent uploads move them to
S3 / Vercel Blob later. Vercel > Settings > General > Framework Preset: "Other"; Root Directory: repo root.

## Database
Tables and the first administrator are already created in Neon. To (re)create them elsewhere:
`DATABASE_URL=... ADMIN_EMAIL=... ADMIN_PASSWORD=... python -m scripts.seed`
