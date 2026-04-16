from __future__ import annotations

import json
import os
from pathlib import Path
import sys
import time
from urllib import error, request
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text

BACKEND_ROOT = Path(__file__).resolve().parents[2]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import settings
from app.core.db import SessionLocal
from app.models.email_delivery import EmailDelivery
from app.models.outbox_event import OutboxEvent
from app.services.auth_service import ensure_seed_user
from app.services.worker_service import SmtpNotificationDeliveryService, process_pending_events_once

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
            status_code, payload = api_request("GET", "/health")
            if status_code == 200 and isinstance(payload, dict) and payload.get("status") == "ok":
                return
        except Exception as exc:  # pragma: no cover - readiness loop only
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
def clean_worker_state() -> None:
    with SessionLocal() as db:
        db.execute(text("TRUNCATE TABLE email_deliveries, outbox_events, bookings, rooms CASCADE"))
        db.commit()


@pytest.fixture
def auth_token() -> str:
    status_code, payload = api_request(
        "POST",
        "/auth/login",
        {
            "email": settings.seed_user_email,
            "password": settings.seed_user_password,
        },
    )

    assert status_code == 200
    assert isinstance(payload, dict)
    return str(payload["access_token"])


@pytest.fixture
def room_id(auth_token: str) -> str:
    room_payload = {
        "name": f"Sala worker {uuid4().hex[:8]}",
        "capacity": 10,
    }
    status_code, payload = api_request("POST", "/rooms", room_payload, token=auth_token)

    assert status_code == 201
    assert isinstance(payload, dict)
    return str(payload["id"])


def booking_payload(
    room_id: str,
    *,
    title: str = "Worker booking",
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


def read_outbox_events() -> list[OutboxEvent]:
    with SessionLocal() as db:
        statement = select(OutboxEvent).order_by(OutboxEvent.created_at.asc(), OutboxEvent.id.asc())
        return list(db.scalars(statement))


def read_email_deliveries() -> list[EmailDelivery]:
    with SessionLocal() as db:
        statement = select(EmailDelivery).order_by(EmailDelivery.created_at.asc(), EmailDelivery.id.asc())
        return list(db.scalars(statement))


def update_outbox_event(outbox_event_id: UUID, **changes: object) -> None:
    with SessionLocal() as db:
        event = db.scalar(select(OutboxEvent).where(OutboxEvent.id == outbox_event_id))
        assert event is not None
        for field, value in changes.items():
            setattr(event, field, value)
        db.commit()


def test_worker_01_process_create_update_and_cancel_events(auth_token: str, room_id: str) -> None:
    create_status, created = api_request("POST", "/bookings", booking_payload(room_id), token=auth_token)
    update_status, _ = api_request(
        "PUT",
        f"/bookings/{created['id']}",
        booking_payload(
            room_id,
            title="Worker booking updated",
            start_at="2026-04-15T16:00:00Z",
            end_at="2026-04-15T17:00:00Z",
            participants=["ana@empresa.com", "carla@empresa.com"],
        ),
        token=auth_token,
    )
    cancel_status, _ = api_request("POST", f"/bookings/{created['id']}/cancel", token=auth_token)

    assert create_status == 201
    assert update_status == 200
    assert cancel_status == 200

    result = process_pending_events_once(
        batch_size=10,
        delivery_service=SmtpNotificationDeliveryService(
            host=settings.mail_host,
            port=settings.mail_port,
            mail_from=settings.mail_from,
            timeout_seconds=settings.mail_timeout_seconds,
        ),
    )

    events = read_outbox_events()
    deliveries = read_email_deliveries()

    assert result.claimed == 3
    assert result.processed == 3
    assert result.retried == 0
    assert result.failed == 0
    assert result.deduplicated == 0
    assert [event.event_type for event in events] == [
        "BOOKING_CREATED",
        "BOOKING_UPDATED",
        "BOOKING_CANCELED",
    ]
    assert all(event.status == "processed" for event in events)
    assert all(event.processed_at is not None for event in events)
    assert len(deliveries) == 3
    assert {delivery.provider for delivery in deliveries} == {"mailpit-smtp"}


def test_worker_02_retry_pending_event_after_delivery_failure(auth_token: str, room_id: str) -> None:
    create_status, _ = api_request("POST", "/bookings", booking_payload(room_id), token=auth_token)
    assert create_status == 201

    event_before = read_outbox_events()[0]
    available_at_before = event_before.available_at

    result = process_pending_events_once(
        batch_size=1,
        delivery_service=SmtpNotificationDeliveryService(
            host="127.0.0.1",
            port=1,
            mail_from=settings.mail_from,
            timeout_seconds=1,
        ),
    )

    event_after = read_outbox_events()[0]
    deliveries = read_email_deliveries()

    assert result.claimed == 1
    assert result.processed == 0
    assert result.retried == 1
    assert result.failed == 0
    assert event_after.status == "pending"
    assert event_after.attempts == 1
    assert event_after.last_error
    assert event_after.available_at > available_at_before
    assert len(deliveries) == 0


def test_worker_03_mark_event_failed_after_max_attempts(auth_token: str, room_id: str) -> None:
    create_status, _ = api_request("POST", "/bookings", booking_payload(room_id), token=auth_token)
    assert create_status == 201

    event = read_outbox_events()[0]
    update_outbox_event(event.id, max_attempts=1)

    result = process_pending_events_once(
        batch_size=1,
        delivery_service=SmtpNotificationDeliveryService(
            host="127.0.0.1",
            port=1,
            mail_from=settings.mail_from,
            timeout_seconds=1,
        ),
    )

    event_after = read_outbox_events()[0]
    assert result.claimed == 1
    assert result.processed == 0
    assert result.retried == 0
    assert result.failed == 1
    assert event_after.status == "failed"
    assert event_after.attempts == 1
    assert event_after.last_error


def test_worker_04_skip_duplicate_delivery_for_event_already_recorded(
    auth_token: str,
    room_id: str,
) -> None:
    create_status, _ = api_request("POST", "/bookings", booking_payload(room_id), token=auth_token)
    assert create_status == 201

    first_result = process_pending_events_once(
        batch_size=1,
        delivery_service=SmtpNotificationDeliveryService(
            host=settings.mail_host,
            port=settings.mail_port,
            mail_from=settings.mail_from,
            timeout_seconds=settings.mail_timeout_seconds,
        ),
    )
    first_event = read_outbox_events()[0]
    update_outbox_event(first_event.id, status="pending", processed_at=None)

    second_result = process_pending_events_once(
        batch_size=1,
        delivery_service=SmtpNotificationDeliveryService(
            host=settings.mail_host,
            port=settings.mail_port,
            mail_from=settings.mail_from,
            timeout_seconds=settings.mail_timeout_seconds,
        ),
    )

    deliveries = read_email_deliveries()
    second_event = read_outbox_events()[0]

    assert first_result.processed == 1
    assert second_result.claimed == 1
    assert second_result.processed == 1
    assert second_result.deduplicated == 1
    assert len(deliveries) == 1
    assert second_event.status == "processed"
    assert second_event.processed_at is not None
