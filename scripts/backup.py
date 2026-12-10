"""Backups: database + uploaded documents into one archive, copied off-site, with retention.

    python -m scripts.backup              # create a backup (schedule this: cron / systemd timer)
    python -m scripts.backup --restore FILE [--target DIR]   # restore into a directory (default: ./data)
    python -m scripts.backup --test       # restoration test: restore latest into a temp dir and verify

Off-site copy: set BACKUP_S3_BUCKET (+ AWS_* / S3-compatible endpoint BACKUP_S3_ENDPOINT) and the
archive is uploaded with boto3 to storage independent of the production server.
"""
import hashlib
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.config import settings  # noqa: E402


def _sqlite_path() -> Path | None:
    url = settings.DATABASE_URL
    return Path(url.replace("sqlite:///", "")) if url.startswith("sqlite") else None


def create_backup() -> Path:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    work = Path(tempfile.mkdtemp())
    try:
        db_path = _sqlite_path()
        if db_path:
            dst = sqlite3.connect(work / "tig.db")
            src = sqlite3.connect(db_path)
            src.backup(dst)  # consistent online copy
            src.close(); dst.close()
        else:
            subprocess.run(["pg_dump", "--no-owner", "--format=custom", "--file", str(work / "tig.pgdump"),
                            settings.DATABASE_URL], check=True)
        if settings.UPLOAD_DIR.exists():
            shutil.copytree(settings.UPLOAD_DIR, work / "uploads")
        files = {str(p.relative_to(work)): hashlib.sha256(p.read_bytes()).hexdigest()
                 for p in work.rglob("*") if p.is_file()}
        (work / "manifest.json").write_text(json.dumps({"created": stamp, "files": files}, indent=1))
        out = settings.BACKUP_DIR / f"tig-backup-{stamp}.tar.gz"
        with tarfile.open(out, "w:gz") as tar:
            tar.add(work, arcname=".")
        os.chmod(out, 0o600)  # restricted access
    finally:
        shutil.rmtree(work, ignore_errors=True)
    _offsite(out)
    _prune()
    return out


def _offsite(path: Path):
    bucket = os.getenv("BACKUP_S3_BUCKET")
    if not bucket:
        return
    import boto3  # optional dependency
    boto3.client("s3", endpoint_url=os.getenv("BACKUP_S3_ENDPOINT") or None).upload_file(
        str(path), bucket, f"tig/{path.name}", ExtraArgs={"ServerSideEncryption": "AES256"})


def _prune():
    cutoff = time.time() - settings.BACKUP_RETENTION_DAYS * 86400
    for f in settings.BACKUP_DIR.glob("tig-backup-*.tar.gz"):
        if f.stat().st_mtime < cutoff:
            f.unlink()


def restore(archive: Path, target: Path) -> dict:
    target.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive) as tar:
        tar.extractall(target, filter="data")
    manifest = json.loads((target / "manifest.json").read_text())
    bad = [f for f, h in manifest["files"].items()
           if hashlib.sha256((target / f).read_bytes()).hexdigest() != h]
    if bad:
        raise SystemExit(f"Checksum mismatch in {len(bad)} files: {bad[:5]}")
    return manifest


def restoration_test() -> dict:
    latest = max(settings.BACKUP_DIR.glob("tig-backup-*.tar.gz"), key=lambda p: p.stat().st_mtime, default=None)
    if not latest:
        latest = create_backup()
    with tempfile.TemporaryDirectory() as tmp:
        manifest = restore(latest, Path(tmp))
        result = {"archive": latest.name, "files_verified": len(manifest["files"])}
        db = Path(tmp) / "tig.db"
        if db.exists():
            con = sqlite3.connect(db)
            assert con.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
            for t in ("users", "companies", "enquiries", "quotations"):
                result[t] = con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            con.close()
    return result


if __name__ == "__main__":
    if "--restore" in sys.argv:
        arc = Path(sys.argv[sys.argv.index("--restore") + 1])
        tgt = Path(sys.argv[sys.argv.index("--target") + 1]) if "--target" in sys.argv else Path("data-restored")
        print(restore(arc, tgt)["created"], "restored to", tgt)
        print("Stop the app, replace data/tig.db and data/uploads with the restored copies (or pg_restore tig.pgdump), then start it.")
    elif "--test" in sys.argv:
        print(json.dumps(restoration_test(), indent=1))
    else:
        print(create_backup())
