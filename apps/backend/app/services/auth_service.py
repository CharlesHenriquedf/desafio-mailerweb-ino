from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.repositories.user_repository import create_user, get_user_by_email
from app.schemas.auth import AuthLoginRequest, LoginResponse, UserResponse


def ensure_seed_user(db: Session, email: str, password: str) -> User:
    normalized_email = email.strip().lower()
    user = get_user_by_email(db, normalized_email)
    if user is not None:
        return user

    user = User(email=normalized_email, password_hash=hash_password(password))
    create_user(db, user)
    db.commit()
    db.refresh(user)
    return user


def login_user(db: Session, payload: AuthLoginRequest) -> LoginResponse:
    user = get_user_by_email(db, payload.email)
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )

    token = create_access_token(subject=str(user.id), email=user.email)
    return LoginResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )
