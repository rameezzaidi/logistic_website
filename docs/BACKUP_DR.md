# Backups and disaster recovery (brief section 10)

| Item | Setting |
|---|---|
| What | Full database (PostgreSQL `pg_dump`, or SQLite online backup) + all uploaded documents + checksum manifest |
| Frequency | Every 6 hours (`deploy/crontab`), plus on demand in **Staff → System → Back up now** |
| Retention | 30 days locally (`BACKUP_RETENTION_DAYS`); off-site bucket lifecycle 90 days recommended |
| Off-site copy | Uploaded to S3-compatible storage independent of the production server, encrypted at rest |
| Access | Archive files `chmod 600`; bucket credentials limited to write + read by administrators |
| Restoration test | Weekly automatic (`python -m scripts.backup --test`): restores into a temporary folder, verifies checksums and database integrity, reports record counts |

## Restore procedure
1. Pick the archive (local `BACKUP_DIR` or off-site bucket).
2. `python -m scripts.backup --restore tig-backup-YYYYMMDD-HHMMSS.tar.gz --target /tmp/restore`
3. Stop the app: `docker compose stop app worker`.
4. PostgreSQL: `pg_restore --clean --no-owner -d "$DATABASE_URL" /tmp/restore/tig.pgdump`
   SQLite: replace `data/tig.db` with `/tmp/restore/tig.db`.
5. Replace the uploads folder with `/tmp/restore/uploads`.
6. Start: `docker compose start app worker`; check `/api/health`, sign in, open recent records.

## Scenarios
- **Accidental deletion** – restore to a temporary location and copy back only the affected records.
- **Technical failure / server loss** – provision a new server, `docker compose up`, restore latest backup, point DNS.
- **Cyberattack** – isolate the server, rotate all secrets (see `SECURITY.md`), rebuild from the repository on a clean server, restore the last backup taken before the incident.
- **Service interruption at a provider** – emails stay in the outbox and are retried; AI falls back to extractive answers; tracking falls back to manual updates.

Target recovery: RPO ≤ 6 hours, RTO ≤ 4 hours.
