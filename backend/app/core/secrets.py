"""Secret storage outside the database: OS keyring first, encrypted file as fallback.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
import logging
import os
from functools import lru_cache
from pathlib import Path
from typing import Protocol

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings
from app.core.errors import Unavailable

logger = logging.getLogger("contentflow.secrets")
SERVICE = "ContentFlowAI"


class SecretStore(Protocol):
    name: str

    def get(self, key: str) -> str | None: ...
    def set(self, key: str, value: str) -> None: ...
    def delete(self, key: str) -> None: ...


class KeyringStore:
    """Windows limits one credential to about 1,280 characters, so long values are split."""

    name = "keyring"
    CHUNK = 1000

    def __init__(self) -> None:
        import keyring

        self._keyring = keyring

    def get(self, key: str) -> str | None:
        count = self._keyring.get_password(SERVICE, key)
        if count is None:
            return None
        parts = [self._keyring.get_password(SERVICE, f"{key}#{i}") for i in range(int(count))]
        return None if any(p is None for p in parts) else "".join(p or "" for p in parts)

    def set(self, key: str, value: str) -> None:
        self.delete(key)
        parts = [value[i : i + self.CHUNK] for i in range(0, len(value), self.CHUNK)]
        for i, part in enumerate(parts):
            self._keyring.set_password(SERVICE, f"{key}#{i}", part)
        self._keyring.set_password(SERVICE, key, str(len(parts)))

    def delete(self, key: str) -> None:
        count = self._keyring.get_password(SERVICE, key)
        if count is None:
            return
        for name in [key, *(f"{key}#{i}" for i in range(int(count)))]:
            if self._keyring.get_password(SERVICE, name) is not None:
                self._keyring.delete_password(SERVICE, name)


class EncryptedFileStore:
    """Fernet-encrypted JSON file. The key lives in a separate file readable only by the user."""

    name = "encrypted-file"

    def __init__(self, directory: Path) -> None:
        self._file = directory / "secrets.enc"
        self._key_file = directory / "secret.key"

    def _fernet(self) -> Fernet:
        if not self._key_file.exists():
            self._write(self._key_file, Fernet.generate_key())
        return Fernet(self._key_file.read_bytes())

    @staticmethod
    def _write(path: Path, data: bytes) -> None:
        temp = path.with_suffix(path.suffix + ".tmp")
        fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        os.replace(temp, path)

    def _load(self) -> dict[str, str]:
        if not self._file.exists():
            return {}
        try:
            data: dict[str, str] = json.loads(self._fernet().decrypt(self._file.read_bytes()))
            return data
        except InvalidToken as exc:
            raise Unavailable(
                "Không giải mã được kho bí mật.",
                code="secret_store_unreadable",
                hint="Tệp khóa đã đổi hoặc hỏng. Xóa secrets.enc trong thư mục dữ liệu rồi kết nối lại Page.",
            ) from exc

    def _save(self, data: dict[str, str]) -> None:
        self._write(self._file, self._fernet().encrypt(json.dumps(data).encode()))

    def get(self, key: str) -> str | None:
        return self._load().get(key)

    def set(self, key: str, value: str) -> None:
        self._save({**self._load(), key: value})

    def delete(self, key: str) -> None:
        data = self._load()
        if data.pop(key, None) is not None:
            self._save(data)


def _keyring_works() -> bool:
    try:
        import keyring

        if getattr(keyring.get_keyring(), "priority", 0) <= 0:
            return False
        keyring.get_password(SERVICE, "probe")
        return True
    except Exception:  # any backend failure means "use the fallback"
        logger.info("OS keyring is not usable, using the encrypted file store")
        return False


@lru_cache
def get_secret_store() -> SecretStore:
    settings = get_settings()
    marker = settings.data_dir / "secrets.enc"
    if settings.secret_backend == "keyring":
        return KeyringStore()
    # Stay on the file store once it holds data, so a keyring appearing later does not hide tokens.
    if settings.secret_backend == "file" or marker.exists() or not _keyring_works():
        return EncryptedFileStore(settings.data_dir)
    return KeyringStore()
