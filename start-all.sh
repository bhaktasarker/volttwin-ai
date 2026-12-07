#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Starting Node Telemetry Server (port 4001)..."
(cd "$ROOT_DIR/new-energy-twin-backend" && node server.js) &
NODE_PID=$!

UVICORN_BIN=".venv/bin/uvicorn"
if [ -x "$ROOT_DIR/new-energy-twin-backend/.venv/Scripts/uvicorn.exe" ]; then
  UVICORN_BIN=".venv/Scripts/uvicorn.exe"
fi

echo "Starting Python FastAPI ML Forecast Server (port 8000)..."
(cd "$ROOT_DIR/new-energy-twin-backend" && "$UVICORN_BIN" main:app --host 127.0.0.1 --port 8000) &
PY_PID=$!

echo "Starting Next.js Frontend (port 3000)..."
(cd "$ROOT_DIR/frontend" && npm run dev) &
NEXT_PID=$!

cleanup() {
  echo "Stopping all services..."
  kill $NODE_PID $PY_PID $NEXT_PID 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo ""
echo "All services launching:"
echo "  Frontend (Next.js):  http://localhost:3000"
echo "  Telemetry Backend:   http://127.0.0.1:4001/health"
echo "  ML Forecast Backend: http://127.0.0.1:8000/health"
echo ""

wait
