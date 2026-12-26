#!/usr/bin/env bash
# Fase 6: motor de acordes, tablaturas, partituras e progressões.
#   1) testes do motor (sem servidor)
#   2) API + biblioteca contra PostgreSQL real
set -euo pipefail
cd "$(dirname "$0")/.."

DSN_ADMIN="postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow"
PORT=3106
DB=fretflow_music_test
PIDS=()
cleanup() { for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT

PID=$(ss -ltnp 2>/dev/null | grep ":$PORT" | grep -oP 'pid=\K[0-9]+' | head -1 || true)
[ -n "${PID:-}" ] && kill "$PID" && sleep 1

psql "$DSN_ADMIN" -q -c "select pg_terminate_backend(pid) from pg_stat_activity where datname='$DB';" >/dev/null
psql "$DSN_ADMIN" -q -c "drop database if exists $DB;" -c "create database $DB;" >/dev/null

DATABASE_URL="postgres://fretflow:fretflow_local@127.0.0.1:5433/$DB?sslmode=disable" PORT=$PORT \
  node server/src/index.js > /tmp/music-v2-srv.log 2>&1 &
PIDS+=($!)
for i in $(seq 1 60); do curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null && break; sleep 1; done

echo "=== 1/2 motor de acordes, tablaturas e progressões ==="
DATABASE_URL="postgres://fretflow:fretflow_local@127.0.0.1:5433/$DB?sslmode=disable" node tests/music_engine2.test.mjs

echo
echo "=== 2/2 API do motor (PostgreSQL real) ==="
FF_BASE="http://127.0.0.1:$PORT" FF_ADMIN_DSN="postgresql://fretflow:fretflow_local@127.0.0.1:5433/$DB" \
  node tests/music_api.test.mjs
