#!/usr/bin/env bash
# @author: Ngoc Luong <ngocluongg0101@gmail.com>
# Asks the running API and worker to stop. An upload in progress is finished first.
set -euo pipefail
cd "$(dirname "$0")/../backend"
[ -x .venv/bin/python ] || { echo "Chưa cài đặt. Chạy scripts/setup.sh trước." >&2; exit 1; }
exec .venv/bin/python -m app.cli stop
