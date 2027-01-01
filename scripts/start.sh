#!/usr/bin/env bash
# @author: Ngoc Luong <ngocluongg0101@gmail.com>
# Starts the API and the worker, and stops both on Ctrl+C.
set -euo pipefail
cd "$(dirname "$0")/../backend"
PYTHON=.venv/bin/python
[ -x "$PYTHON" ] || { echo "Chưa cài đặt. Chạy scripts/setup.sh trước." >&2; exit 1; }
[ -f ../frontend/dist/index.html ] || { echo "Chưa build giao diện. Chạy scripts/setup.sh trước." >&2; exit 1; }

URL=$("$PYTHON" -c 'from app.core.config import get_settings as s; print(f"http://127.0.0.1:{s().port}")')
"$PYTHON" -c 'import socket, sys; from app.core.config import get_settings as s
with socket.socket() as probe: sys.exit(probe.connect_ex(("127.0.0.1", s().port)) == 0)' \
  || { echo "Cổng của $URL đang được dùng. Có thể ứng dụng đã chạy, hoặc đổi CONTENTFLOW_PORT trong .env." >&2; exit 1; }

"$PYTHON" -m app.cli migrate
"$PYTHON" -m app.cli serve & API=$!
"$PYTHON" -m app.worker & WORKER=$!
stop() {
  trap - INT TERM EXIT
  echo "Đang dừng. Bài đang tải lên sẽ được gửi nốt."
  kill "$API" "$WORKER" 2>/dev/null || true
  wait || true
}
trap stop INT TERM EXIT

for _ in $(seq 60); do
  "$PYTHON" -c "import urllib.request as u; u.urlopen('$URL/api/health', timeout=1)" 2>/dev/null && break
  kill -0 "$API" 2>/dev/null || { echo "Backend không khởi động được." >&2; exit 1; }
  sleep 0.5
done
echo "ContentFlow AI: $URL (Ctrl+C để dừng)"
[ -n "${NO_BROWSER:-}" ] || { command -v xdg-open >/dev/null && xdg-open "$URL" >/dev/null 2>&1; } || true
# If either process dies, stop the other one too.
wait -n "$API" "$WORKER" || true
echo "Ứng dụng dừng: bạn đã tắt, hoặc một tiến trình đã thoát."
