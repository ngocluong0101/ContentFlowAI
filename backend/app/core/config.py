"""Process-level configuration, read from environment variables or the project `.env` file.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="CONTENTFLOW_", env_file=PROJECT_DIR / ".env", extra="ignore", env_ignore_empty=True
    )

    host: str = "127.0.0.1"
    port: int = 8790
    frontend_origins: str = "http://127.0.0.1:5290,http://localhost:5290"

    data_dir: Path = BACKEND_DIR / "data"
    storage_dir: Path = PROJECT_DIR / "storage"
    backup_dir: Path = PROJECT_DIR / "backups"
    frontend_dist: Path = PROJECT_DIR / "frontend" / "dist"

    ffmpeg_path: str = ""
    ffprobe_path: str = ""

    graph_api_version: str = "v27.0"
    graph_base_url: str = "https://graph.facebook.com"
    facebook_app_id: str = ""
    facebook_app_secret: SecretStr = SecretStr("")

    # "auto" uses the OS keyring when one is available, otherwise an encrypted file.
    secret_backend: str = "auto"
    log_level: str = "INFO"

    # Relative values start at the project folder, whatever folder the process was started in.
    @field_validator("data_dir", "storage_dir", "backup_dir", "frontend_dist")
    @classmethod
    def _absolute(cls, value: Path) -> Path:
        return value if value.is_absolute() else (PROJECT_DIR / value).resolve()

    @property
    def database_path(self) -> Path:
        return self.data_dir / "contentflow.db"

    @property
    def database_url(self) -> str:
        return f"sqlite:///{self.database_path}"

    @property
    def allowed_origins(self) -> list[str]:
        own = [f"http://127.0.0.1:{self.port}", f"http://localhost:{self.port}"]
        return own + [o.strip() for o in self.frontend_origins.split(",") if o.strip()]

    def missing_frontend(self) -> list[Path]:
        """Files the built interface needs but does not have, as absolute paths."""
        index = self.frontend_dist / "index.html"
        if not index.is_file():
            return [index]
        used = re.findall(r'(?:src|href)="/(assets/[^"]+)"', index.read_text(encoding="utf-8"))
        files = [self.frontend_dist / name for name in used] or [self.frontend_dist / "assets"]
        return [f for f in files if not f.exists()]

    def ensure_dirs(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.backup_dir.mkdir(parents=True, exist_ok=True)
        for name in (
            "originals",
            "processed",
            "thumbnails",
            "subtitles",
            "exports",
            "assets",
            "tmp",
            "models",
        ):
            (self.storage_dir / name).mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_dirs()
    return settings
