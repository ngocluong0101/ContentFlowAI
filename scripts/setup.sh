#!/usr/bin/env bash
# @author: Ngoc Luong <ngocluongg0101@gmail.com>
# Installs everything into the project folder. Usage: scripts/setup.sh [--whisper]
set -euo pipefail
cd "$(dirname "$0")/.."

fail() { echo "Lỗi: $1" >&2; exit 1; }

PYTHON=""
for candidate in python3.12 python3.13 python3.11 python3; do
  if command -v "$candidate" >/dev/null && "$candidate" -c 'import sys; sys.exit(sys.version_info < (3, 11))'; then
    PYTHON=$candidate
    break
  fi
done
[ -n "$PYTHON" ] || fail "cần Python 3.11 trở lên."
command -v node >/dev/null || fail "cần Node.js 18 trở lên (https://nodejs.org)."
node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 18 ? 1 : 0)' || fail "cần Node.js 18 trở lên, đang có $(node -v)."

echo "==> Backend ($("$PYTHON" --version))"
[ -x backend/.venv/bin/python ] || "$PYTHON" -m venv backend/.venv
backend/.venv/bin/python -m pip install --quiet --disable-pip-version-check -r backend/requirements.txt -c backend/constraints.txt
if [ "${1:-}" = "--whisper" ]; then
  echo "==> Faster Whisper"
  backend/.venv/bin/python -m pip install --quiet --disable-pip-version-check -r backend/requirements-whisper.txt
fi

echo "==> Frontend"
(cd frontend && npm ci --no-audit --no-fund && npm run build)

echo "==> Cơ sở dữ liệu"
(cd backend && .venv/bin/python -m app.cli migrate)

if [ -x tools/ffmpeg/bin/ffmpeg ] || command -v ffmpeg >/dev/null; then
  echo "==> FFmpeg: có sẵn"
else
  echo "==> Chưa có FFmpeg. Cài bằng: sudo apt install ffmpeg (xem docs/INSTALL.md)"
fi
echo "Xong. Chạy scripts/start.sh để mở ứng dụng."
