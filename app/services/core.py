"""Shared services: audit trail, rate limiting, reference numbers, notifications, uploads."""
import hashlib
import re
import secrets
import threading
import time
from collections import defaultdict, deque
from pathlib import Path

from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session

from ..config import settings
from ..models import Activity, Attachment, AuditLog, Counter, Notification, now


def audit(db: Session, user, action: str, entity_type=None, entity_id=None, detail=None, ip=None):
    db.add(AuditLog(user_id=getattr(user, "id", None), action=action, entity_type=entity_type,
                    entity_id=entity_id, detail=detail, ip_address=ip))


def log_activity(db: Session, entity_type: str, entity_id: int, body: str, kind="system",
                 user=None, internal=True):
    db.add(Activity(entity_type=entity_type, entity_id=entity_id, body=body, kind=kind,
                    user_id=getattr(user, "id", None), internal=internal))


def notify(db: Session, user_id: int | None, title: str, body: str = "", link: str | None = None):
    if user_id:
        db.add(Notification(user_id=user_id, title=title, body=body, link=link))


def next_ref(db: Session, prefix: str) -> str:
    year = now().year
    name = f"{prefix}-{year}"
    row = db.get(Counter, name)
    if not row:
        row = Counter(name=name, value=0)
        db.add(row)
        db.flush()
    row.value += 1
    db.flush()
    return f"{prefix}-{year}-{row.value:05d}"


def name_key(name: str | None) -> str:
    s = (name or "").lower()
    s = re.sub(r"\b(ltd|limited|llc|inc|plc|co|company|corp|corporation|gmbh|sa|pvt)\b\.?", "", s)
    return re.sub(r"[^a-z0-9]", "", s)


# ---------- Rate limiting (in-process; swap for Redis when running several instances) ----------

class RateLimiter:
    def __init__(self):
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, limit: int, window_s: int) -> None:
        t = time.monotonic()
        with self._lock:
            q = self._hits[key]
            while q and t - q[0] > window_s:
                q.popleft()
            if len(q) >= limit:
                raise HTTPException(429, "Too many requests. Wait a few minutes and try again.")
            q.append(t)

    def reset(self):
        with self._lock:
            self._hits.clear()


limiter = RateLimiter()


# ---------- Secure uploads ----------

MAGIC = {
    ".pdf": [b"%PDF"], ".png": [b"\x89PNG"], ".jpg": [b"\xff\xd8\xff"], ".jpeg": [b"\xff\xd8\xff"],
    ".docx": [b"PK"], ".xlsx": [b"PK"], ".doc": [b"\xd0\xcf\x11\xe0"], ".xls": [b"\xd0\xcf\x11\xe0"],
    ".csv": [b""],
}


async def save_upload(db: Session, f: UploadFile, entity_type: str, entity_id: int, user=None,
                      company_id=None, customer_visible=False) -> Attachment:
    original = Path(f.filename or "file").name[:200]
    ext = Path(original).suffix.lower()
    if ext not in settings.ALLOWED_UPLOAD_EXT:
        raise HTTPException(400, f"{original}: file type not accepted. Use PDF, Word, Excel, CSV, PNG or JPG.")
    data = await f.read(settings.MAX_UPLOAD_MB * 1024 * 1024 + 1)
    if len(data) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(400, f"{original}: larger than {settings.MAX_UPLOAD_MB} MB.")
    if not data:
        raise HTTPException(400, f"{original}: the file is empty.")
    if not any(data.startswith(m) for m in MAGIC.get(ext, [b""])):
        raise HTTPException(400, f"{original}: contents do not match the file extension.")
    if ext == ".csv" and b"\x00" in data[:4096]:
        raise HTTPException(400, f"{original}: not a text CSV file.")
    stored = secrets.token_hex(16) + ext
    (settings.UPLOAD_DIR / stored).write_bytes(data)  # outside web root, served only via auth check
    att = Attachment(entity_type=entity_type, entity_id=entity_id, original_name=original,
                     stored_name=stored, mime=f.content_type or "application/octet-stream",
                     size=len(data), sha256=hashlib.sha256(data).hexdigest(),
                     uploaded_by_id=getattr(user, "id", None), company_id=company_id,
                     customer_visible=customer_visible)
    db.add(att)
    return att
