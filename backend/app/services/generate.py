"""One answer from the local model, for work that runs in the background.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import asyncio
from collections.abc import Callable

from app.ai_engine.base import AIProvider, GenerationRequest
from app.ai_engine.ollama import OllamaProvider
from app.core.db import session_scope
from app.core.errors import AppError, Invalid
from app.core.time import utcnow
from app.models import PromptRun
from app.services.settings import load_settings
from app.video_engine.tools import TaskCancelled


def make_provider(url: str) -> AIProvider:
    return OllamaProvider(url)


def generate(
    prompt: str, *, json_output: bool, on_text: Callable[[int], None], should_cancel: Callable[[], bool]
) -> str:
    """Keeps the question and the answer in the history, like a question asked on screen."""
    with session_scope() as session:
        settings = load_settings(session)
        if not settings.ollama_model:
            raise Invalid("Chưa chọn mô hình Ollama.", hint="Chọn mô hình trong Cài đặt.")
        request = GenerationRequest(
            model=settings.ollama_model,
            prompt=prompt,
            system=settings.ai_system_prompt,
            temperature=settings.ai_temperature,
            json_output=json_output,
            context_tokens=settings.ai_context_tokens,
            timeout=settings.ai_timeout_seconds,
        )
        run = PromptRun(
            mode="local",
            provider="ollama",
            model=request.model,
            temperature=request.temperature,
            prompt=prompt,
            parsed={},
        )
        session.add(run)
        session.flush()
        run_id, provider = run.id, make_provider(settings.ollama_url)

    async def read() -> str:
        pieces: list[str] = []
        async for piece in provider.stream(request):
            pieces.append(piece)
            on_text(len(pieces))
            if should_cancel():
                raise TaskCancelled
        return "".join(pieces)

    status, text, error = "cancelled", "", ""
    try:
        text = asyncio.run(read())
        status = "succeeded"
    except AppError as exc:
        status, error = "failed", exc.message
        raise
    finally:
        with session_scope() as session:
            if row := session.get(PromptRun, run_id):
                row.status, row.result, row.error, row.finished_at = status, text, error, utcnow()
    return text
