"""Application errors and the single error envelope returned by the API.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

logger = logging.getLogger("contentflow.api")


class AppError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message: str, *, code: str | None = None, hint: str = "", details: Any = None) -> None:
        super().__init__(message)
        self.message = message
        self.code = code or self.code
        self.hint = hint
        self.details = details


class NotFound(AppError):
    status_code = 404
    code = "not_found"


class Conflict(AppError):
    status_code = 409
    code = "conflict"


class Invalid(AppError):
    status_code = 422
    code = "invalid"


class Unavailable(AppError):
    """An optional or external component is not ready."""

    status_code = 503
    code = "unavailable"


def envelope(code: str, message: str, hint: str = "", details: Any = None) -> dict[str, Any]:
    return {"error": {"code": code, "message": message, "hint": hint, "details": details}}


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(envelope(exc.code, exc.message, exc.hint, exc.details), exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Input values are omitted on purpose: they may contain tokens.
        details = [
            {
                "field": ".".join(str(p) for p in e["loc"][1:]),
                "message": str(e["msg"]).removeprefix("Value error, "),
            }
            for e in exc.errors()
        ]
        first = details[0] if details else {"field": "", "message": ""}
        message = f"Dữ liệu không hợp lệ: {first['field']} {first['message']}".strip()
        return JSONResponse(envelope("validation_error", message, "", details), 422)

    @app.exception_handler(HTTPException)
    async def _http(_: Request, exc: HTTPException) -> JSONResponse:
        return JSONResponse(envelope(f"http_{exc.status_code}", str(exc.detail)), exc.status_code)

    @app.exception_handler(Exception)
    async def _unexpected(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
        return JSONResponse(
            envelope("internal_error", "Có lỗi ngoài dự kiến.", "Xem trang Nhật ký hệ thống để biết chi tiết."),
            500,
        )
