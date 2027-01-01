"""Ollama provider over its local HTTP API. Never pulls models.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
from collections.abc import AsyncIterator
from typing import Any

import httpx

from app.ai_engine.base import GenerationRequest
from app.core.errors import AppError, Unavailable


def _unreachable(exc: Exception) -> Unavailable:
    return Unavailable(
        "Không kết nối được Ollama.",
        code="ollama_unreachable",
        hint="Mở Ollama rồi thử lại, hoặc dùng chế độ AI bên ngoài / nhập thủ công.",
        details=type(exc).__name__,
    )


class OllamaProvider:
    name = "ollama"

    def __init__(self, base_url: str, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._base_url = base_url
        self._transport = transport

    def _client(self, read_timeout: float) -> httpx.AsyncClient:
        timeout = httpx.Timeout(5, read=read_timeout)
        return httpx.AsyncClient(base_url=self._base_url, timeout=timeout, transport=self._transport)

    async def list_models(self) -> list[dict[str, Any]]:
        try:
            async with self._client(5) as client:
                response = await client.get("/api/tags")
                response.raise_for_status()
                models = response.json().get("models", [])
        except (httpx.HTTPError, ValueError) as exc:
            raise _unreachable(exc) from exc
        return [
            {
                "name": m["name"],
                "size": m.get("size", 0),
                "parameters": m.get("details", {}).get("parameter_size", ""),
                "quantization": m.get("details", {}).get("quantization_level", ""),
            }
            for m in models
            # Embedding-only models cannot chat. Older Ollama versions omit the list.
            if "completion" in m.get("capabilities", ["completion"])
        ]

    async def stream(self, request: GenerationRequest) -> AsyncIterator[str]:
        messages = [{"role": "system", "content": request.system}] if request.system else []
        messages += [{"role": role, "content": text} for role, text in request.history]
        messages.append({"role": "user", "content": request.prompt})
        body: dict[str, Any] = {
            "model": request.model,
            "messages": messages,
            "stream": True,
            "options": {"temperature": request.temperature},
        }
        if request.context_tokens:
            body["options"]["num_ctx"] = request.context_tokens
        if request.json_output:
            body["format"] = "json"
        try:
            # The first token can be slow while the model loads on CPU.
            async with (
                self._client(request.timeout) as client,
                client.stream("POST", "/api/chat", json=body) as response,
            ):
                if response.status_code != 200:
                    detail = (await response.aread()).decode(errors="replace")[:300]
                    if response.status_code == 404:
                        raise AppError(
                            f"Ollama chưa có mô hình “{request.model}”.",
                            code="model_missing",
                            hint="Chọn mô hình đã cài, hoặc tự tải bằng lệnh ollama pull.",
                        )
                    raise AppError(f"Ollama trả lỗi {response.status_code}: {detail}", code="ollama_error")
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    chunk = json.loads(line)
                    if chunk.get("error"):
                        raise AppError(f"Ollama: {chunk['error']}", code="ollama_error")
                    if text := chunk.get("message", {}).get("content", ""):
                        yield text
                    if chunk.get("done"):
                        return
        except httpx.HTTPError as exc:
            raise _unreachable(exc) from exc
