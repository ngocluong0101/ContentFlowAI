"""Interface for text generation providers.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any, Protocol


@dataclass(frozen=True)
class GenerationRequest:
    model: str
    prompt: str
    system: str = ""
    temperature: float = 0.7
    json_output: bool = False
    # Earlier turns as (role, text), oldest first.
    history: tuple[tuple[str, str], ...] = ()


class AIProvider(Protocol):
    name: str

    async def list_models(self) -> list[dict[str, Any]]: ...

    def stream(self, request: GenerationRequest) -> AsyncIterator[str]:
        """Yield text pieces. Closing the iterator must stop the generation."""
        ...
