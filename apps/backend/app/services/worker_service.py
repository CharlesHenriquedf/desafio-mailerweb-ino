from __future__ import annotations

from collections.abc import Callable
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
import json
import smtplib
import time
from typing import Protocol

from app.core.config import settings
from app.core.db import SessionLocal
from app.models.email_delivery import EmailDelivery
from app.models.outbox_event import OutboxEvent
from app.repositories.email_delivery_repository import (
    create_email_delivery,
    get_email_delivery_by_event_id,
)
from app.repositories.outbox_repository import claim_next_pending_outbox_event

OUTBOX_STATUS_PENDING = "pending"
OUTBOX_STATUS_PROCESSED = "processed"
OUTBOX_STATUS_FAILED = "failed"
DEFAULT_WORKER_PROVIDER = "mailpit-smtp"


class NotificationDeliveryService(Protocol):
    provider_name: str

    def send_event(self, event: OutboxEvent) -> None:
        ...


@dataclass
class WorkerCycleResult:
    claimed: int = 0
    processed: int = 0
    retried: int = 0
    failed: int = 0
    deduplicated: int = 0
    idle: bool = False

    def to_json(self) -> str:
        return json.dumps(asdict(self), sort_keys=True)


class SmtpNotificationDeliveryService:
    provider_name = DEFAULT_WORKER_PROVIDER

    def __init__(
        self,
        *,
        host: str,
        port: int,
        mail_from: str,
        timeout_seconds: int,
    ) -> None:
        self.host = host
        self.port = port
        self.mail_from = mail_from
        self.timeout_seconds = timeout_seconds

    def send_event(self, event: OutboxEvent) -> None:
        payload = event.payload
        recipients = [str(item).strip().lower() for item in payload.get("participants", []) if str(item).strip()]
        if not recipients:
            raise RuntimeError("outbox event has no participants to notify")

        message = EmailMessage()
        message["From"] = self.mail_from
        message["To"] = ", ".join(recipients)
        message["Subject"] = self._build_subject(payload)
        message.set_content(self._build_body(payload))

        with smtplib.SMTP(self.host, self.port, timeout=self.timeout_seconds) as client:
            client.send_message(message)

    def _build_subject(self, payload: dict[str, object]) -> str:
        title = str(payload.get("title", "Booking"))
        event_type = str(payload.get("event_type", "BOOKING_UPDATED"))
        if event_type == "BOOKING_CREATED":
            prefix = "created"
        elif event_type == "BOOKING_CANCELED":
            prefix = "canceled"
        else:
            prefix = "updated"
        return f"[MailerWeb] Booking {prefix}: {title}"

    def _build_body(self, payload: dict[str, object]) -> str:
        room = payload.get("room", {})
        room_name = room.get("name", "unknown room") if isinstance(room, dict) else "unknown room"
        triggered_by = payload.get("triggered_by", {})
        actor_email = (
            triggered_by.get("email", "unknown user")
            if isinstance(triggered_by, dict)
            else "unknown user"
        )
        participants = payload.get("participants", [])
        return "\n".join(
            [
                f"Event: {payload.get('event_type', 'BOOKING_UPDATED')}",
                f"Title: {payload.get('title', '')}",
                f"Room: {room_name}",
                f"Starts at: {payload.get('start_at', '')}",
                f"Ends at: {payload.get('end_at', '')}",
                f"Participants: {', '.join(str(item) for item in participants)}",
                f"Triggered by: {actor_email}",
            ]
        )


def build_default_delivery_service() -> SmtpNotificationDeliveryService:
    return SmtpNotificationDeliveryService(
        host=settings.mail_host,
        port=settings.mail_port,
        mail_from=settings.mail_from,
        timeout_seconds=settings.mail_timeout_seconds,
    )


def process_pending_events_once(
    *,
    batch_size: int | None = None,
    delivery_service: NotificationDeliveryService | None = None,
    now_provider: Callable[[], datetime] | None = None,
) -> WorkerCycleResult:
    result = WorkerCycleResult()
    effective_batch_size = batch_size or settings.worker_batch_size
    effective_delivery_service = delivery_service or build_default_delivery_service()
    effective_now_provider = now_provider or _now_utc

    for _ in range(effective_batch_size):
        step = _process_next_pending_event(
            delivery_service=effective_delivery_service,
            now_provider=effective_now_provider,
        )
        if step.idle:
            if result.claimed == 0:
                result.idle = True
            break
        result.claimed += step.claimed
        result.processed += step.processed
        result.retried += step.retried
        result.failed += step.failed
        result.deduplicated += step.deduplicated

    return result


def run_worker_loop(
    *,
    batch_size: int | None = None,
    poll_interval_seconds: int | None = None,
    once: bool = False,
    delivery_service: NotificationDeliveryService | None = None,
) -> None:
    effective_batch_size = batch_size or settings.worker_batch_size
    effective_poll_interval = poll_interval_seconds or settings.worker_poll_interval_seconds
    effective_delivery_service = delivery_service or build_default_delivery_service()

    while True:
        result = process_pending_events_once(
            batch_size=effective_batch_size,
            delivery_service=effective_delivery_service,
        )
        print(result.to_json(), flush=True)
        if once:
            return
        time.sleep(effective_poll_interval)


def _process_next_pending_event(
    *,
    delivery_service: NotificationDeliveryService,
    now_provider: Callable[[], datetime],
) -> WorkerCycleResult:
    result = WorkerCycleResult()

    with SessionLocal() as db:
        now = now_provider()
        # proximo evento
        event = claim_next_pending_outbox_event(db, now=now)
        if event is None:
            db.rollback()
            result.idle = True
            return result

        result.claimed = 1

        # evita reprocessamento
        existing_delivery = get_email_delivery_by_event_id(db, event.id)
        if existing_delivery is not None:
            _mark_event_processed(event, processed_at=existing_delivery.sent_at)
            db.commit()
            result.processed = 1
            result.deduplicated = 1
            return result

        try:
            delivery_service.send_event(event)
            create_email_delivery(
                db,
                EmailDelivery(
                    outbox_event_id=event.id,
                    delivery_key=event.dedupe_key,
                    sent_at=now,
                    provider=delivery_service.provider_name,
                ),
            )
            _mark_event_processed(event, processed_at=now)
            db.commit()
            result.processed = 1
            return result
        except Exception as exc:
            # agenda nova tentativa
            _mark_event_retry_state(event, error_message=str(exc), now=now)
            db.commit()
            if event.status == OUTBOX_STATUS_FAILED:
                result.failed = 1
            else:
                result.retried = 1
            return result


def _mark_event_processed(event: OutboxEvent, *, processed_at: datetime) -> None:
    event.status = OUTBOX_STATUS_PROCESSED
    event.processed_at = processed_at
    event.last_error = None


def _mark_event_retry_state(event: OutboxEvent, *, error_message: str, now: datetime) -> None:
    next_attempt = event.attempts + 1
    event.attempts = next_attempt
    event.last_error = error_message[:1000]
    if next_attempt >= event.max_attempts:
        event.status = OUTBOX_STATUS_FAILED
        event.available_at = now
        return

    event.status = OUTBOX_STATUS_PENDING
    event.available_at = now + _backoff_for_attempt(next_attempt)


def _backoff_for_attempt(attempt: int) -> timedelta:
    if attempt == 1:
        return timedelta(seconds=30)
    if attempt == 2:
        return timedelta(seconds=60)
    if attempt == 3:
        return timedelta(seconds=120)
    return timedelta(seconds=300)


def _now_utc() -> datetime:
    return datetime.now(UTC)
