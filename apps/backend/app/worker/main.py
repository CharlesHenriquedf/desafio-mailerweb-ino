from __future__ import annotations

import argparse

from app.core.config import settings
from app.services.worker_service import run_worker_loop


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Process pending outbox events")
    parser.add_argument("--once", action="store_true", help="Process at most one batch and exit")
    parser.add_argument(
        "--batch-size",
        type=int,
        default=settings.worker_batch_size,
        help="Maximum number of pending events to process per cycle",
    )
    parser.add_argument(
        "--poll-interval-seconds",
        type=int,
        default=settings.worker_poll_interval_seconds,
        help="Sleep interval between worker cycles",
    )
    return parser


def main() -> None:
    args = build_parser().parse_args()
    run_worker_loop(
        batch_size=args.batch_size,
        poll_interval_seconds=args.poll_interval_seconds,
        once=args.once,
    )


if __name__ == "__main__":
    main()
