"""Background worker process: publishing, platform polling, media tasks, maintenance.

Run with `python -m app.worker`. Independent from the API and the browser.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import logging
import os
import signal
import socket
import threading
import time
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import timedelta
from functools import partial
from types import FrameType
from uuid import uuid4

from sqlalchemy import delete, update
from sqlalchemy.exc import OperationalError

from app.core.db import session_scope
from app.core.lifecycle import on_stop_request
from app.core.logging import log_event, setup_logging
from app.core.time import utcnow
from app.models import ProcessingTask, PublishingJob, WorkerHeartbeat
from app.scheduler import queue
from app.scheduler.media import run_task
from app.scheduler.publishing import PublishRunner
from app.services import automation, workflow, youtube
from app.services.analytics import reverify_youtube, sync_due
from app.services.maintenance import backup_database, backup_is_due, cleanup
from app.services.quality import fingerprint_old_videos
from app.services.settings import load_settings
from app.services.upload_sessions import forget_idle_sessions

logger = logging.getLogger("contentflow.worker")
TICK = 1.0
HEARTBEAT = 5.0


class Worker:
    def __init__(self, runner: PublishRunner | None = None) -> None:
        self.id = f"{socket.gethostname()}-{os.getpid()}-{uuid4().hex[:6]}"
        self.stop = threading.Event()
        self._runner = runner or PublishRunner()
        # One post at a time keeps Page limits and ordering simple.
        self._publish_pool = ThreadPoolExecutor(1, "publish")
        self._media_pool = ThreadPoolExecutor(4, "media")
        self._publishing: Future[None] | None = None
        self._media: set[Future[None]] = set()
        self._metrics_pool = ThreadPoolExecutor(1, "metrics")
        self._metrics: Future[None] | None = None
        self._next_metrics = time.monotonic() + 60
        self._next_sweep = 0.0
        self._next_automation = 0.0
        self._next_maintenance = time.monotonic() + 30

    def beat(self) -> None:
        now = utcnow()
        with session_scope() as session:
            row = session.get(WorkerHeartbeat, self.id)
            if row is None:
                session.execute(delete(WorkerHeartbeat).where(WorkerHeartbeat.beat_at < now - timedelta(days=1)))
                session.add(WorkerHeartbeat(worker_id=self.id, pid=os.getpid(), started_at=now, beat_at=now))
            else:
                row.beat_at = now
            for model, status in ((PublishingJob, workflow.UPLOADING), (ProcessingTask, "running")):
                session.execute(
                    update(model).where(model.locked_by == self.id, model.status == status).values(heartbeat_at=now)
                )

    def _heartbeat_loop(self) -> None:
        while not self.stop.is_set() or self._busy():
            self._guard(self.beat)
            time.sleep(HEARTBEAT if not self.stop.is_set() else 1)

    def _busy(self) -> bool:
        return bool(self._publishing and not self._publishing.done()) or any(not f.done() for f in self._media)

    @staticmethod
    def _guard(action: Callable[[], object]) -> None:
        try:
            action()
        except OperationalError as exc:
            logger.warning("Database busy, will retry: %s", exc.orig)
        except Exception:
            logger.exception("Worker step failed")

    def tick(self) -> None:
        if time.monotonic() >= self._next_sweep:
            self._next_sweep = time.monotonic() + 15
            with session_scope() as session:
                queue.recover_interrupted(session, self.id)
                queue.mark_missed(session)
        if self._publishing is None or self._publishing.done():
            with session_scope() as session:
                poll_id = queue.claim_poll(session)
                job_id = queue.claim_publishing_job(session, self.id) if poll_id is None else None
                comment_id = queue.claim_comment(session) if poll_id is None and job_id is None else None
            if poll_id is not None:
                self._publishing = self._publish_pool.submit(self._runner.poll, poll_id)
            elif job_id is not None:
                self._publishing = self._publish_pool.submit(self._runner.run, job_id)
            elif comment_id is not None:
                self._publishing = self._publish_pool.submit(self._runner.comment, comment_id)
        self._media = {f for f in self._media if not f.done()}
        with session_scope() as session:
            if len(self._media) < load_settings(session).max_concurrent_tasks:
                task_id = queue.claim_task(session, self.id)
                if task_id is not None:
                    self._media.add(self._media_pool.submit(run_task, task_id))
        if time.monotonic() >= self._next_automation:
            self._next_automation = time.monotonic() + 2
            self._run_automation()
        if time.monotonic() >= self._next_maintenance:
            self._next_maintenance = time.monotonic() + 3600
            self._maintain()

        if time.monotonic() >= self._next_metrics and (self._metrics is None or self._metrics.done()):
            self._next_metrics = time.monotonic() + 1800
            self._metrics = self._metrics_pool.submit(self._guard, self._collect_metrics)

    def _run_automation(self) -> None:
        with session_scope() as session:
            ids = automation.active_ids(session)
        for run_id in ids:
            # One broken run must not hold back the others, or the posts.
            self._guard(partial(self._advance, run_id))

    @staticmethod
    def _advance(run_id: int) -> None:
        with session_scope() as session:
            automation.advance(session, run_id)

    @staticmethod
    def _collect_metrics() -> None:
        with session_scope() as session:
            youtube.verify_due(session)
            youtube.prune_posts(session)
            reverify_youtube(session)
            forget_idle_sessions(session)
            fingerprint_old_videos(session)
            if saved := sync_due(session):
                log_event(
                    "info", "analytics", f"Đã tự cập nhật số liệu của {saved} bài theo mốc 24 giờ, 72 giờ, 7 ngày."
                )

    @staticmethod
    def _maintain() -> None:
        cleanup()
        with session_scope() as session:
            settings = load_settings(session)
        if settings.auto_backup and backup_is_due():
            path = backup_database(settings.backup_keep)
            log_event("info", "maintenance", f"Đã sao lưu cơ sở dữ liệu: {path.name}")

    def run(self) -> None:
        logger.info("Worker %s started", self.id)
        self._guard(self.beat)
        heart = threading.Thread(target=self._heartbeat_loop, name="heartbeat", daemon=True)
        heart.start()
        while not self.stop.is_set():
            self._guard(self.tick)
            self.stop.wait(TICK)
        self._shutdown()

    def _shutdown(self) -> None:
        """Let the current upload finish; media tasks are cancelled and can be run again."""
        logger.info("Worker stopping, waiting for running work")
        with session_scope() as session:
            session.execute(
                update(ProcessingTask)
                .where(ProcessingTask.locked_by == self.id, ProcessingTask.status == "running")
                .values(cancel_requested=True)
            )
        self._publish_pool.shutdown(wait=True)
        self._media_pool.shutdown(wait=True)
        self._metrics_pool.shutdown(wait=True)
        with session_scope() as session:
            session.execute(delete(WorkerHeartbeat).where(WorkerHeartbeat.worker_id == self.id))
        logger.info("Worker stopped")


def main() -> None:
    setup_logging()
    worker = Worker()

    def handle(_signal: int, _frame: FrameType | None) -> None:
        worker.stop.set()

    signal.signal(signal.SIGINT, handle)
    signal.signal(signal.SIGTERM, handle)
    if hasattr(signal, "SIGBREAK"):
        signal.signal(signal.SIGBREAK, handle)
    on_stop_request(worker.stop.set)
    worker.run()


if __name__ == "__main__":
    main()
