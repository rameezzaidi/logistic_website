"""Central configuration. All secrets come from environment variables (see .env.example)."""
import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv() -> None:
    env_file = BASE_DIR / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).lower() in {"1", "true", "yes", "on"}


class Settings:
    ENV = os.getenv("TIG_ENV", "development")  # development | staging | production
    SITE_NAME = "TIG Group"
    SITE_URL = os.getenv("SITE_URL", "http://localhost:8000").rstrip("/")
    SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_urlsafe(48)
    DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'data' / 'tig.db'}")
    # Neon / Heroku style URLs ("postgres://", "postgresql://") -> SQLAlchemy + psycopg 3 driver
    for _p in ("postgres://", "postgresql://"):
        if DATABASE_URL.startswith(_p):
            DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL[len(_p):]
            break
    UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "data" / "uploads")))
    BACKUP_DIR = Path(os.getenv("BACKUP_DIR", str(BASE_DIR / "data" / "backups")))
    BACKUP_RETENTION_DAYS = int(os.getenv("BACKUP_RETENTION_DAYS", "30"))

    ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "60"))
    COOKIE_SECURE = _bool("COOKIE_SECURE", ENV == "production")
    REQUIRE_MFA_FOR_PRIVILEGED = _bool("REQUIRE_MFA_FOR_PRIVILEGED", ENV == "production")

    # Email (SMTP). Empty host = emails are written to the email log only.
    SMTP_HOST = os.getenv("SMTP_HOST", "")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM = os.getenv("SMTP_FROM", "TIG Group <no-reply@tiggroup.example>")
    TEAM_INBOX = os.getenv("TEAM_INBOX", "enquiries@tiggroup.example")
    # Per-division routing: "commodities=trade@x.com,logistics=ops@x.com"
    DIVISION_INBOXES = dict(
        p.split("=", 1) for p in os.getenv("DIVISION_INBOXES", "").split(",") if "=" in p
    )

    # AI assistant
    AI_PROVIDER = os.getenv("AI_PROVIDER", "none")  # none | anthropic | openai
    AI_MODEL = os.getenv("AI_MODEL", "claude-haiku-5-5")
    AI_API_KEY = os.getenv("AI_API_KEY", "")
    AI_DAILY_LIMIT_PER_IP = int(os.getenv("AI_DAILY_LIMIT_PER_IP", "40"))

    # Spam / abuse
    TURNSTILE_SECRET = os.getenv("TURNSTILE_SECRET", "")  # Cloudflare Turnstile (optional)
    TURNSTILE_SITEKEY = os.getenv("TURNSTILE_SITEKEY", "")
    MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "10"))
    ALLOWED_UPLOAD_EXT = {".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".png", ".jpg", ".jpeg"}

    # Feature flags (TIG Group approves before switching on)
    CAREERS_ENABLED = _bool("CAREERS_ENABLED", False)
    # Front-end look (tig-site templates): aurum | meridian | terra | nova | atlas, and dark | light
    SITE_TEMPLATE = os.getenv("SITE_TEMPLATE", "aurum")
    SITE_MODE = os.getenv("SITE_MODE", "dark")
    SHOW_TEMPLATE_SWITCHER = _bool("SHOW_TEMPLATE_SWITCHER", ENV != "production")
    SHOW_DRAFT_BANNER = _bool("SHOW_DRAFT_BANNER", ENV != "production")

    # Analytics
    GA_MEASUREMENT_ID = os.getenv("GA_MEASUREMENT_ID", "")
    GSC_VERIFICATION = os.getenv("GSC_VERIFICATION", "")

    SOCIAL = {
        "linkedin": os.getenv("SOCIAL_LINKEDIN", ""),
        "facebook": os.getenv("SOCIAL_FACEBOOK", ""),
        "instagram": os.getenv("SOCIAL_INSTAGRAM", ""),
    }


settings = Settings()
# On read-only hosts (e.g. Vercel) only /tmp is writable; point UPLOAD_DIR / BACKUP_DIR there.
for _d in (settings.UPLOAD_DIR, settings.BACKUP_DIR, BASE_DIR / "data"):
    try:
        _d.mkdir(parents=True, exist_ok=True)
    except OSError:
        pass
