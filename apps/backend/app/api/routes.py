from fastapi import APIRouter

from app.api.auth import router as auth_router
from app.api.bookings import router as bookings_router
from app.api.rooms import router as rooms_router
from app.core.config import settings

router = APIRouter()


@router.get("/", tags=["meta"])
def read_root() -> dict[str, object]:
    return {
        "service": settings.app_name,
        "phase": "phase-08-concurrency-outbox",
        "status": "concurrency-outbox-ready",
    }


@router.get("/health", tags=["health"])
def health_check() -> dict[str, object]:
    return {
        "status": "ok",
        "service": "backend",
        "environment": settings.app_env,
        "database_backend": settings.database_url.split("://", 1)[0].split("+", 1)[0],
    }


router.include_router(auth_router)
router.include_router(rooms_router)
router.include_router(bookings_router)
