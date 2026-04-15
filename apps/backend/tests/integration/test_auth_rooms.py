from __future__ import annotations

import json
import os
from pathlib import Path
import sys
import time
from urllib import error, request
from uuid import uuid4

import pytest
from sqlalchemy import text

BACKEND_ROOT = Path(__file__).resolve().parents[2]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import settings
from app.core.db import SessionLocal
from app.services.auth_service import ensure_seed_user

BASE_URL = os.getenv("CHECKPOINT_BASE_URL", "http://127.0.0.1:8000")


def api_request(
    method: str,
    path: str,
    payload: dict[str, object] | None = None,
    token: str | None = None,
) -> tuple[int, object]:
    headers = {"Accept": "application/json"}
    body = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        body = json.dumps(payload).encode("utf-8")

    if token is not None:
        headers["Authorization"] = f"Bearer {token}"

    req = request.Request(f"{BASE_URL}{path}", data=body, headers=headers, method=method)
    try:
        with request.urlopen(req, timeout=10) as response:
            raw_body = response.read().decode("utf-8")
            return response.status, json.loads(raw_body)
    except error.HTTPError as exc:
        raw_body = exc.read().decode("utf-8")
        parsed_body: object = json.loads(raw_body) if raw_body else {}
        return exc.code, parsed_body


def wait_for_backend() -> None:
    deadline = time.time() + 60
    last_error: Exception | None = None

    while time.time() < deadline:
        try:
            status, payload = api_request("GET", "/health")
            if status == 200 and isinstance(payload, dict) and payload.get("status") == "ok":
                return
        except Exception as exc:  # pragma: no cover - best-effort readiness loop
            last_error = exc
        time.sleep(1)

    raise RuntimeError(f"backend did not become ready at {BASE_URL}") from last_error


@pytest.fixture(scope="session", autouse=True)
def ensure_backend_ready() -> None:
    wait_for_backend()
    with SessionLocal() as db:
        ensure_seed_user(
            db=db,
            email=settings.seed_user_email,
            password=settings.seed_user_password,
        )


@pytest.fixture(autouse=True)
def clean_rooms_table() -> None:
    with SessionLocal() as db:
        db.execute(text("TRUNCATE TABLE rooms CASCADE"))
        db.commit()


@pytest.fixture
def auth_token() -> str:
    status, payload = api_request(
        "POST",
        "/auth/login",
        {
            "email": settings.seed_user_email,
            "password": settings.seed_user_password,
        },
    )

    assert status == 200
    assert isinstance(payload, dict)
    return str(payload["access_token"])


def create_room_payload() -> dict[str, object]:
    return {
        "name": f"Sala checkpoint {uuid4().hex[:8]}",
        "capacity": 10,
    }


def test_auth_01_login_with_valid_credentials() -> None:
    status, payload = api_request(
        "POST",
        "/auth/login",
        {
            "email": settings.seed_user_email,
            "password": settings.seed_user_password,
        },
    )

    assert status == 200
    assert isinstance(payload, dict)
    assert payload["token_type"] == "bearer"
    assert payload["access_token"]
    assert payload["user"]["email"] == settings.seed_user_email


def test_auth_02_login_with_invalid_credentials() -> None:
    status, payload = api_request(
        "POST",
        "/auth/login",
        {
            "email": settings.seed_user_email,
            "password": "wrong-password",
        },
    )

    assert status == 401
    assert isinstance(payload, dict)


def test_auth_03_auth_me_with_valid_token(auth_token: str) -> None:
    status, payload = api_request("GET", "/auth/me", token=auth_token)

    assert status == 200
    assert isinstance(payload, dict)
    assert payload["email"] == settings.seed_user_email


def test_auth_04_auth_me_without_token() -> None:
    status, payload = api_request("GET", "/auth/me")

    assert status == 401
    assert isinstance(payload, dict)


def test_room_01_create_room_with_valid_payload(auth_token: str) -> None:
    room_payload = create_room_payload()

    status, payload = api_request("POST", "/rooms", room_payload, token=auth_token)

    assert status == 201
    assert isinstance(payload, dict)
    assert payload["id"]
    assert payload["name"] == room_payload["name"]
    assert payload["capacity"] == room_payload["capacity"]


def test_room_02_create_room_with_duplicate_name(auth_token: str) -> None:
    room_payload = create_room_payload()

    first_status, _ = api_request("POST", "/rooms", room_payload, token=auth_token)
    second_status, second_payload = api_request("POST", "/rooms", room_payload, token=auth_token)

    assert first_status == 201
    assert second_status == 409
    assert isinstance(second_payload, dict)


def test_room_03_create_room_with_invalid_capacity(auth_token: str) -> None:
    status, payload = api_request(
        "POST",
        "/rooms",
        {"name": f"Sala inválida {uuid4().hex[:8]}", "capacity": 0},
        token=auth_token,
    )

    assert status == 422
    assert isinstance(payload, dict)


def test_room_04_list_rooms_authenticated(auth_token: str) -> None:
    room_payload = create_room_payload()
    create_status, created_payload = api_request("POST", "/rooms", room_payload, token=auth_token)
    list_status, listed_payload = api_request("GET", "/rooms", token=auth_token)

    assert create_status == 201
    assert list_status == 200
    assert isinstance(created_payload, dict)
    assert isinstance(listed_payload, list)
    assert any(
        item["id"] == created_payload["id"] and item["name"] == created_payload["name"]
        for item in listed_payload
    )


def test_room_05_list_rooms_without_token() -> None:
    status, payload = api_request("GET", "/rooms")

    assert status == 401
    assert isinstance(payload, dict)


def test_room_06_get_existing_room_detail(auth_token: str) -> None:
    room_payload = create_room_payload()
    create_status, created_payload = api_request("POST", "/rooms", room_payload, token=auth_token)
    detail_status, detail_payload = api_request(
        "GET",
        f"/rooms/{created_payload['id']}",
        token=auth_token,
    )

    assert create_status == 201
    assert detail_status == 200
    assert isinstance(detail_payload, dict)
    assert detail_payload["id"] == created_payload["id"]


def test_room_07_get_missing_room_detail(auth_token: str) -> None:
    status, payload = api_request(
        "GET",
        "/rooms/00000000-0000-0000-0000-000000000001",
        token=auth_token,
    )

    assert status == 404
    assert isinstance(payload, dict)
