from sqlalchemy.orm import Session

from app.core.db import SessionLocal
from app.core.config import settings
from app.services.auth_service import ensure_seed_user


def main() -> None:
    db: Session = SessionLocal()
    try:
        user = ensure_seed_user(
            db=db,
            email=settings.seed_user_email,
            password=settings.seed_user_password,
        )
        print(f"seed-user-ready {user.email}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
