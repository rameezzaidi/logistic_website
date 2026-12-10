"""TIG Group digital platform – application entry point.

Run:  uvicorn app.main:app --reload
"""
import logging
import secrets

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import BASE_DIR, settings
from .db import Base, SessionLocal, engine
from .routers import admin, auth, crm, pages, portal, public_api
from .security import CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE
from .services.crm import ensure_stages

log = logging.getLogger("tig")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

from contextlib import asynccontextmanager


@asynccontextmanager
async def lifespan(_app):
    startup()
    yield


app = FastAPI(title="TIG Group Platform API", version="1.0.0", lifespan=lifespan,
              docs_url="/api/docs" if settings.ENV != "production" else None, redoc_url=None)

CSRF_EXEMPT = {"/api/auth/login", "/api/auth/register", "/api/admin/tracking/webhook"}


@app.middleware("http")
async def security_middleware(request: Request, call_next):
    # CSRF double-submit check for any cookie-authenticated state-changing API call.
    if (request.method not in ("GET", "HEAD", "OPTIONS") and request.url.path.startswith("/api/")
            and request.url.path not in CSRF_EXEMPT and request.cookies.get(SESSION_COOKIE)):
        cookie = request.cookies.get(CSRF_COOKIE, "")
        header = request.headers.get(CSRF_HEADER, "")
        if not cookie or not secrets.compare_digest(cookie, header):
            return JSONResponse({"detail": "Security token missing or expired. Reload the page."}, 403)
    if int(request.headers.get("content-length") or 0) > (settings.MAX_UPLOAD_MB * 3 + 1) * 1024 * 1024:
        return JSONResponse({"detail": "Request too large."}, 413)

    response = await call_next(request)
    h = response.headers
    h["X-Content-Type-Options"] = "nosniff"
    h["X-Frame-Options"] = "DENY"
    h["Referrer-Policy"] = "strict-origin-when-cross-origin"
    h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    h["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; "
        "font-src 'self'; script-src 'self' https://challenges.cloudflare.com "
        "https://www.googletagmanager.com; connect-src 'self' https://www.google-analytics.com; "
        "frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
    if settings.COOKIE_SECURE:
        h["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if request.url.path.startswith(("/api/", "/portal", "/staff")):
        h["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    fields = {}
    for e in exc.errors():
        loc = [str(x) for x in e["loc"] if x not in ("body", "query", "form")]
        fields[loc[-1] if loc else "form"] = e["msg"].replace("String", "Text").replace("Value error, ", "")
    return JSONResponse({"detail": {"message": "Check the highlighted fields.", "fields": fields}}, 422)


@app.exception_handler(StarletteHTTPException)
async def http_handler(request: Request, exc: StarletteHTTPException):
    if request.url.path.startswith("/api/") or exc.status_code not in (404, 500):
        return JSONResponse({"detail": exc.detail}, exc.status_code, headers=getattr(exc, "headers", None))
    db = SessionLocal()
    try:
        return pages.render(request, db, request.url.path, template="site/404.html", status=404,
                            title="Page not found | TIG Group", description="This page does not exist.")
    finally:
        db.close()


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("Unhandled error on %s", request.url.path)
    return JSONResponse({"detail": "Something failed on our side. The error has been logged."}, 500)


app.mount("/static", StaticFiles(directory=str(BASE_DIR / "app" / "static")), name="static")
app.mount("/assets", StaticFiles(directory=str(BASE_DIR / "app" / "static" / "site")), name="assets")
for r in (auth.router, public_api.router, portal.router, crm.router, admin.router, pages.router):
    app.include_router(r)


@app.get("/api/health", include_in_schema=False)
def health():
    db = SessionLocal()
    try:
        db.execute(__import__("sqlalchemy").text("SELECT 1"))
        return {"status": "ok", "env": settings.ENV}
    finally:
        db.close()


def startup():
    Base.metadata.create_all(engine)
    db = SessionLocal()
    try:
        ensure_stages(db)
        db.commit()
    finally:
        db.close()
    if settings.ENV == "production":
        import os
        if not os.getenv("SECRET_KEY"):
            raise RuntimeError("SECRET_KEY must be set in production.")
