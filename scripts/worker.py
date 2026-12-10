"""Background jobs (run as a separate process or every few minutes from cron):
retry queued/failed emails, expire quotations past their validity date, remind owners about
follow-ups due today.

    python -m scripts.worker          # loop forever
    python -m scripts.worker --once   # single pass (for cron)
"""
import sys
import time
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.db import SessionLocal  # noqa: E402
from app.models import Lead, Notification, Task  # noqa: E402
from app.services.core import notify  # noqa: E402
from app.services.crm import expire_quotations  # noqa: E402
from app.services.mailer import deliver_pending  # noqa: E402


def reminders(db):
    today = date.today()
    sent = 0
    for lead in db.query(Lead).filter(Lead.follow_up_on == today, Lead.status.in_(("open", "qualified"))):
        title = f"Follow up today: {lead.title}"
        if lead.assigned_to_id and not db.query(Notification).filter_by(user_id=lead.assigned_to_id, title=title).first():
            notify(db, lead.assigned_to_id, title, None, f"/staff#/leads/{lead.id}")
            sent += 1
    for t in db.query(Task).filter(Task.due_on == today, Task.done.is_(False)):
        title = f"Task due today: {t.title}"
        if t.assignee_id and not db.query(Notification).filter_by(user_id=t.assignee_id, title=title).first():
            notify(db, t.assignee_id, title, None, "/staff#/tasks")
            sent += 1
    return sent


def run_once():
    db = SessionLocal()
    try:
        expired = expire_quotations(db)
        r = reminders(db)
        db.commit()
        mail = deliver_pending(db)
        return {"expired": expired, "reminders": r, **mail}
    finally:
        db.close()


if __name__ == "__main__":
    if "--once" in sys.argv:
        print(run_once())
    else:
        while True:
            print(run_once(), flush=True)
            time.sleep(120)
