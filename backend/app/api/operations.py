"""Automation runs, the daily workbench, reports, experiments and running on this computer.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import schemas as s
from app.core.db import get_session
from app.core.lifecycle import request_stop
from app.core.logging import log_event
from app.models import AutomationRun, Experiment
from app.services import automation, desktop, doctor, operations, quality
from app.services.content import get_content

router = APIRouter(prefix="/api", tags=["operations"])
Db = Annotated[Session, Depends(get_session)]


@router.get("/automation/templates")
def templates() -> list[dict[str, Any]]:
    return automation.catalog()


@router.get("/automation/runs")
def list_runs(
    db: Db, page: Annotated[int, Query(ge=1)] = 1, page_size: Annotated[int, Query(ge=1, le=100)] = 20
) -> dict[str, Any]:
    query = select(AutomationRun).order_by(AutomationRun.id.desc())
    runs = db.scalars(query.offset((page - 1) * page_size).limit(page_size))
    return {
        "items": [automation.view(db, r, full=False) for r in runs],
        "total": db.scalar(select(func.count(AutomationRun.id))) or 0,
        "page": page,
        "page_size": page_size,
    }


@router.post("/automation/runs", status_code=201)
def start_run(body: s.AutomationIn, db: Db) -> dict[str, Any]:
    choices = body.model_dump(exclude={"template", "name", "off"})
    return automation.view(db, automation.create(db, body.template, body.name, choices, body.off))


@router.get("/automation/runs/{run_id}")
def read_run(run_id: int, db: Db) -> dict[str, Any]:
    return automation.view(db, automation.get(db, run_id))


@router.get("/automation/runs/{run_id}/prompt")
def run_prompt(run_id: int, item: Annotated[str, Query(max_length=100)], db: Db) -> dict[str, Any]:
    """The question of one item, for any other AI."""
    return automation.prompt_of(db, run_id, item)


@router.post("/automation/runs/{run_id}/{action}")
def act_on_run(run_id: int, action: s.AutomationAction, body: s.AutomationActIn, db: Db) -> dict[str, Any]:
    return automation.view(db, automation.act(db, run_id, action, body.model_dump()))


@router.delete("/automation/runs/{run_id}", status_code=204)
def delete_run(run_id: int, db: Db) -> None:
    automation.delete(db, run_id)


@router.get("/workbench")
def workbench(db: Db) -> dict[str, Any]:
    return operations.workbench(db)


@router.get("/operations/report")
def report(db: Db, until: date | None = None, days: Annotated[int, Query(ge=1, le=92)] = 7) -> dict[str, Any]:
    return operations.report(db, until, days)


@router.get("/operations/report.csv")
def report_csv(db: Db, until: date | None = None, days: Annotated[int, Query(ge=1, le=92)] = 7) -> Response:
    data = operations.report(db, until, days)
    name = f"bao-cao-{data['since']}-{data['until']}.csv"
    headers = {"Content-Disposition": f'attachment; filename="{name}"'}
    return Response(operations.report_csv(data), media_type="text/csv; charset=utf-8", headers=headers)


@router.get("/experiments")
def experiments(db: Db) -> list[dict[str, Any]]:
    return operations.list_experiments(db)


@router.post("/experiments", status_code=201)
def create_experiment(body: s.ExperimentIn, db: Db) -> dict[str, Any]:
    return operations.view_experiment(db, operations.save_experiment(db, Experiment(), body.model_dump()))


@router.put("/experiments/{item_id}")
def save_experiment(item_id: int, body: s.ExperimentIn, db: Db) -> dict[str, Any]:
    item = operations.save_experiment(db, operations.get_experiment(db, item_id), body.model_dump())
    return operations.view_experiment(db, item)


@router.delete("/experiments/{item_id}", status_code=204)
def delete_experiment(item_id: int, db: Db) -> None:
    db.delete(operations.get_experiment(db, item_id))
    db.commit()


@router.get("/content/{content_id}/quality")
def check_quality(content_id: int, db: Db) -> dict[str, Any]:
    """Everything worth checking before approval. Contacts no platform."""
    return quality.check(db, get_content(db, content_id))


@router.get("/system/doctor")
def run_doctor() -> list[dict[str, str]]:
    return [{"level": level, "name": name, "detail": detail} for level, name, detail in doctor.run()]


@router.get("/system/storage")
def storage() -> list[dict[str, Any]]:
    return desktop.storage()


@router.post("/system/network")
def network() -> list[dict[str, Any]]:
    """Only on request: opens a connection to each platform without sending anything."""
    return desktop.network()


@router.get("/system/autostart")
def autostart() -> dict[str, Any]:
    return desktop.autostart_status()


@router.put("/system/autostart")
def set_autostart(body: s.AutostartIn) -> dict[str, Any]:
    result = desktop.set_autostart(body.enabled)
    log_event("info", "system", f"Tự chạy khi đăng nhập: {'bật' if body.enabled else 'tắt'}")
    return result


@router.post("/system/stop", status_code=202)
def stop_app() -> dict[str, bool]:
    """Stops the API and the worker. A post that is being uploaded is finished first."""
    log_event("info", "system", "Bạn đã tắt ứng dụng từ giao diện")
    request_stop()
    return {"stopping": True}
