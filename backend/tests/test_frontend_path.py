"""Where the server looks for the built interface. A wrong folder once broke every browser test on CI.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import os
import re
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core import config
from app.core.config import BACKEND_DIR, PROJECT_DIR, Settings

ENV = "CONTENTFLOW_FRONTEND_DIST"


def build(dist: Path) -> Path:
    (dist / "assets").mkdir(parents=True)
    (dist / "assets" / "app.js").write_text("ok", encoding="utf-8")
    (dist / "index.html").write_text('<script src="/assets/app.js"></script>Giao diện', encoding="utf-8")
    return dist


@pytest.mark.parametrize("folder", [PROJECT_DIR, BACKEND_DIR, PROJECT_DIR / "frontend"])
def test_relative_path_starts_at_the_project_from_any_folder(folder: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.chdir(folder)
    monkeypatch.setenv(ENV, "frontend/dist")
    assert Settings().frontend_dist == PROJECT_DIR / "frontend" / "dist"
    # The value that CI used: it leaves the repository, because it is not read from the current folder.
    monkeypatch.setenv(ENV, "../frontend/dist")
    assert Settings().frontend_dist == PROJECT_DIR.parent / "frontend" / "dist"


def test_absolute_path_is_kept(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    folder = tmp_path / "thư mục có dấu cách"
    monkeypatch.setenv(ENV, str(folder))
    assert Settings().frontend_dist == folder


def test_missing_files_are_named(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    dist = tmp_path / "dist"
    monkeypatch.setenv(ENV, str(dist))
    assert Settings().missing_frontend() == [dist / "index.html"]
    build(dist)
    assert Settings().missing_frontend() == []
    (dist / "assets" / "app.js").unlink()
    assert Settings().missing_frontend() == [dist / "assets" / "app.js"]


def test_interface_assets_and_client_routes_are_served(env: Path) -> None:
    from app.main import create_app

    build(config.get_settings().frontend_dist)
    with TestClient(create_app(), base_url="http://127.0.0.1:8790") as client:
        for route in ("/", "/accounts", "/studio/12"):
            response = client.get(route)
            assert response.status_code == 200
            assert "Giao diện" in response.text
        assert client.get("/assets/app.js").text == "ok"
        assert client.get("/%2e%2e/data/contentflow.db").text.startswith("<script")
        assert client.get("/api/nothing").status_code == 404


def test_missing_interface_is_reported_but_the_api_runs(client: TestClient) -> None:
    assert client.get("/").json()["error"]["code"] == "not_found"
    assert client.get("/api/health").status_code == 200


def test_browser_test_server_refuses_to_start_without_the_interface(tmp_path: Path) -> None:
    missing = tmp_path / "nowhere"
    result = subprocess.run(
        [sys.executable, "-m", "tests.e2e_server"],
        cwd=BACKEND_DIR,
        env={**os.environ, ENV: str(missing), "PYTHONUTF8": "1"},
        capture_output=True,
        encoding="utf-8",
        timeout=60,
    )
    assert result.returncode == 1
    assert str(missing / "index.html") in result.stderr


def test_playwright_passes_an_absolute_path() -> None:
    text = (PROJECT_DIR / "frontend" / "playwright.config.ts").read_text(encoding="utf-8")
    assert re.search(rf"{ENV}: dist\b", text)
    assert re.search(r"const dist = resolve\(dirname\(fileURLToPath\(import\.meta\.url\)\)", text)
