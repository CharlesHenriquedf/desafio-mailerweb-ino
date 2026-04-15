from fastapi import APIRouter

from app.core.config import settings

router = APIRouter()


@router.get("/", tags=["meta"])
def read_root() -> dict[str, object]:
    return {
        "service": settings.app_name,
        "phase": "phase-05-bootstrap-monorepo",
        "status": "bootstrap-ready",
    }


@router.get("/health", tags=["health"])
def health_check() -> dict[str, object]:
    return {
        "status": "ok",
        "service": "backend",
        "environment": settings.app_env,
        "database_backend": settings.database_url.split("://", 1)[0],
    }
