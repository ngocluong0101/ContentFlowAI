"""Stopping the API and the worker from outside. They are separate processes, so they share a small file.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import threading
import time
from collections.abc import Callable
from pathlib import Path

from app.core.config import get_settings


def _flag() -> Path:
    return get_settings().data_dir / "stop-request"


def request_stop() -> None:
    _flag().write_text(str(time.time()), encoding="utf-8")


def on_stop_request(action: Callable[[], None], poll: float = 1.0) -> threading.Thread:
    """Runs `action` once after a request made from now on. An old request means nothing to a new process."""
    started, flag = time.time(), _flag()

    def watch() -> None:
        while True:
            try:
                asked = float(flag.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                asked = 0.0
            if asked > started:
                action()
                return
            time.sleep(poll)

    thread = threading.Thread(target=watch, name="stop-watch", daemon=True)
    thread.start()
    return thread
