import base64
from datetime import UTC, datetime, timedelta
import hashlib
import hmac
import os

import jwt
from jwt import InvalidTokenError

from app.core.config import settings

ALGORITHM = "HS256"
SCRYPT_N = 2**14
SCRYPT_R = 8
SCRYPT_P = 1


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    derived_key = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
    )
    return "scrypt${}${}${}${}${}".format(
        SCRYPT_N,
        SCRYPT_R,
        SCRYPT_P,
        base64.urlsafe_b64encode(salt).decode("utf-8"),
        base64.urlsafe_b64encode(derived_key).decode("utf-8"),
    )


def verify_password(password: str, password_hash: str) -> bool:
    try:
        _, n, r, p, salt_value, key_value = password_hash.split("$")
    except ValueError:
        return False

    derived_key = hashlib.scrypt(
        password.encode("utf-8"),
        salt=base64.urlsafe_b64decode(salt_value.encode("utf-8")),
        n=int(n),
        r=int(r),
        p=int(p),
    )
    stored_key = base64.urlsafe_b64decode(key_value.encode("utf-8"))
    return hmac.compare_digest(derived_key, stored_key)


def create_access_token(subject: str, email: str) -> str:
    expires_at = datetime.now(UTC) + timedelta(minutes=settings.jwt_expires_minutes)
    payload = {"sub": subject, "email": email, "exp": expires_at}
    return jwt.encode(payload, settings.jwt_secret, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict[str, object]:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[ALGORITHM])
    except InvalidTokenError as exc:
        raise ValueError("invalid token") from exc
