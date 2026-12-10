"""Vercel entry point: exposes the FastAPI app (app/main.py) as `app`."""
from app.main import app, startup  # noqa: F401

try:  # serverless hosts may skip ASGI lifespan events; startup() is idempotent
    startup()
except Exception:  # never block a cold start; /api/health shows DB problems
    pass
