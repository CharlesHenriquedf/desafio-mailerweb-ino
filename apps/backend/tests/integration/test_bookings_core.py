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
def clean_booking_state() -> None:
    with SessionLocal() as db:
        db.execute(text("TRUNCATE TABLE bookings, rooms CASCADE"))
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


@pytest.fixture
def room_id(auth_token: str) -> str:
    room_payload = {
        "name": f"Sala booking {uuid4().hex[:8]}",
        "capacity": 12,
    }
    status, payload = api_request("POST", "/rooms", room_payload, token=auth_token)

    assert status == 201
    assert isinstance(payload, dict)
    return str(payload["id"])


def booking_payload(
    room_id: str,
    *,
    title: str = "Reunião de Produto",
    start_at: str = "2026-04-15T14:00:00Z",
    end_at: str = "2026-04-15T15:00:00Z",
    participants: list[str] | None = None,
) -> dict[str, object]:
    return {
        "title": title,
        "room_id": room_id,
        "start_at": start_at,
        "end_at": end_at,
        "participants": participants or ["ana@empresa.com", "bruno@empresa.com"],
    }


def test_booking_01_create_valid_booking(auth_token: str, room_id: str) -> None:
    payload = booking_payload(room_id)
    status, response = api_request("POST", "/bookings", payload, token=auth_token)

    assert status == 201
    assert isinstance(response, dict)
    assert response["id"]
    assert response["status"] == "active"
    assert response["room_id"] == room_id
    assert response["participants"] == payload["participants"]


def test_booking_02_reject_inverted_range(auth_token: str, room_id: str) -> None:
    status, response = api_request(
        "POST",
        "/bookings",
        booking_payload(room_id, start_at="2026-04-15T15:00:00Z", end_at="2026-04-15T14:00:00Z"),
        token=auth_token,
    )

    assert status == 422
    assert isinstance(response, dict)
    assert "detail" in response


def test_booking_03_reject_short_duration(auth_token: str, room_id: str) -> None:
    status, response = api_request(
        "POST",
        "/bookings",
        booking_payload(room_id, end_at="2026-04-15T14:10:00Z"),
        token=auth_token,
    )

    assert status == 422
    assert isinstance(response, dict)
    assert "detail" in response


def test_booking_04_reject_long_duration(auth_token: str, room_id: str) -> None:
    status, response = api_request(
        "POST",
        "/bookings",
        booking_payload(room_id, end_at="2026-04-15T23:30:00Z"),
        token=auth_token,
    )

    assert status == 422
    assert isinstance(response, dict)
    assert "detail" in response


def test_booking_05_reject_datetime_without_timezone(auth_token: str, room_id: str) -> None:
    status, response = api_request(
        "POST",
        "/bookings",
        booking_payload(room_id, start_at="2026-04-15T14:00:00", end_at="2026-04-15T15:00:00"),
        token=auth_token,
    )

    assert status == 422
    assert isinstance(response, dict)
    assert "detail" in response


def test_booking_06_update_valid_booking(auth_token: str, room_id: str) -> None:
    create_status, created = api_request("POST", "/bookings", booking_payload(room_id), token=auth_token)
    update_status, updated = api_request(
        "PUT",
        f"/bookings/{created['id']}",
        booking_payload(
            room_id,
            title="Reunião Atualizada",
            start_at="2026-04-15T16:00:00Z",
            end_at="2026-04-15T17:00:00Z",
            participants=["ana@empresa.com", "ANA@empresa.com", "carla@empresa.com"],
        ),
        token=auth_token,
    )

    assert create_status == 201
    assert update_status == 200
    assert isinstance(updated, dict)
    assert updated["title"] == "Reunião Atualizada"
    assert updated["participants"] == ["ana@empresa.com", "carla@empresa.com"]


def test_booking_07_cancel_booking_logically(auth_token: str, room_id: str) -> None:
    create_status, created = api_request("POST", "/bookings", booking_payload(room_id), token=auth_token)
    cancel_status, canceled = api_request(
        "POST",
        f"/bookings/{created['id']}/cancel",
        token=auth_token,
    )
    detail_status, detail = api_request("GET", f"/bookings/{created['id']}", token=auth_token)

    assert create_status == 201
    assert cancel_status == 200
    assert detail_status == 200
    assert isinstance(canceled, dict)
    assert isinstance(detail, dict)
    assert canceled["id"] == created["id"]
    assert canceled["status"] == "canceled"
    assert canceled["canceled_at"] is not None
    assert detail["status"] == "canceled"
    assert detail["canceled_at"] is not None


def test_booking_08_reject_repeated_cancel(auth_token: str, room_id: str) -> None:
    create_status, created = api_request("POST", "/bookings", booking_payload(room_id), token=auth_token)
    first_cancel_status, _ = api_request("POST", f"/bookings/{created['id']}/cancel", token=auth_token)
    second_cancel_status, second_cancel_response = api_request(
        "POST",
        f"/bookings/{created['id']}/cancel",
        token=auth_token,
    )

    assert create_status == 201
    assert first_cancel_status == 200
    assert second_cancel_status == 422
    assert isinstance(second_cancel_response, dict)
    assert "detail" in second_cancel_response


def test_booking_09_list_bookings(auth_token: str, room_id: str) -> None:
    create_status, created = api_request("POST", "/bookings", booking_payload(room_id), token=auth_token)
    list_status, listed = api_request("GET", "/bookings", token=auth_token)

    assert create_status == 201
    assert list_status == 200
    assert isinstance(listed, list)
    assert any(
        item["id"] == created["id"]
        and item["title"] == created["title"]
        and item["status"] == "active"
        for item in listed
    )


def test_booking_10_get_booking_detail(auth_token: str, room_id: str) -> None:
    create_status, created = api_request("POST", "/bookings", booking_payload(room_id), token=auth_token)
    detail_status, detail = api_request("GET", f"/bookings/{created['id']}", token=auth_token)

    assert create_status == 201
    assert detail_status == 200
    assert isinstance(detail, dict)
    assert detail["id"] == created["id"]
    assert detail["status"] == "active"
    assert detail["room_id"] == room_id
