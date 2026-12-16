from __future__ import annotations

import asyncio
import signal
import sys
from pathlib import Path

# Allow running directly from /worker or repo root
ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_session_factory  # noqa: E402
from app.core.logging import configure_logging, get_logger  # noqa: E402
from app.services.followup_service import process_due_followups  # noqa: E402
from app.services.outbound_service import process_outbound_queue  # noqa: E402

logger = get_logger("leadmind.worker")
_shutdown = asyncio.Event()


def _handle_stop(*_args) -> None:
    logger.info("Shutdown signal received; stopping worker loop.")
    _shutdown.set()


async def run_worker() -> None:
    settings = get_settings()
    configure_logging("DEBUG" if settings.debug else "INFO")
    poll_seconds = max(5, settings.worker_poll_interval_seconds)
    logger.info(
        "LeadMind AI follow-up worker started",
        extra={"extra_fields": {"poll_interval_seconds": poll_seconds}},
    )
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, _handle_stop)
        except NotImplementedError:
            pass

    factory = get_session_factory()
    while not _shutdown.is_set():
        try:
            with factory() as db:
                outbound_summary = await process_outbound_queue(db, settings=settings)
                if outbound_summary["checked"] > 0 or outbound_summary["recovered"] > 0:
                    logger.info(
                        "Processed outbound WhatsApp outbox",
                        extra={"extra_fields": outbound_summary},
                    )
            with factory() as db:
                summary = await process_due_followups(db)
                if summary["checked"] > 0 or summary["recovered"] > 0:
                    logger.info("Processed due follow-ups", extra={"extra_fields": summary})
        except Exception as exc:
            logger.exception("Worker poll iteration failed", exc_info=exc)

        try:
            await asyncio.wait_for(_shutdown.wait(), timeout=poll_seconds)
        except TimeoutError:
            continue

    logger.info("LeadMind AI follow-up worker exited cleanly.")


if __name__ == "__main__":
    asyncio.run(run_worker())
