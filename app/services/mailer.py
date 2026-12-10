"""Email delivery with a persistent outbox. Every message is stored first, then sent; failures
are retried by `scripts/worker.py` (or the /api/admin/integrations/retry endpoint)."""
import smtplib
from email.message import EmailMessage

from sqlalchemy.orm import Session

from ..config import settings
from ..models import EmailLog, IntegrationLog

MAX_ATTEMPTS = 5


def queue_email(db: Session, to: str, subject: str, body: str, entity_type=None, entity_id=None) -> EmailLog:
    row = EmailLog(to=to, subject=subject, body=body, entity_type=entity_type, entity_id=entity_id)
    db.add(row)
    db.flush()
    return row


def _send(row: EmailLog) -> None:
    msg = EmailMessage()
    msg["From"] = settings.SMTP_FROM
    msg["To"] = row.to
    msg["Subject"] = row.subject
    msg.set_content(row.body)
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as s:
        s.starttls()
        if settings.SMTP_USER:
            s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        s.send_message(msg)


def deliver_pending(db: Session, limit: int = 50) -> dict:
    rows = (db.query(EmailLog).filter(EmailLog.status.in_(("queued", "failed")),
                                      EmailLog.attempts < MAX_ATTEMPTS).limit(limit).all())
    sent = failed = 0
    for row in rows:
        row.attempts += 1
        if not settings.SMTP_HOST:
            row.status = "logged"  # development: kept in the outbox for review
            continue
        try:
            _send(row)
            row.status, row.error = "sent", None
            sent += 1
        except Exception as e:  # noqa: BLE001 - any transport failure is retried
            row.status, row.error = "failed", str(e)[:500]
            failed += 1
            db.add(IntegrationLog(integration="email", status="error", detail=f"#{row.id}: {e}"[:500]))
    db.commit()
    return {"sent": sent, "failed": failed, "processed": len(rows)}
