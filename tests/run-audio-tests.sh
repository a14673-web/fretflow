#!/usr/bin/env bash
# Fase 5: motor de análise de áudio + API/fila contra PostgreSQL real.
#   1) testes do motor (sem servidor, verdade sintética conhecida)
#   2) testes de integração da API + fila + worker (base de dados própria)
set -euo pipefail
cd "$(dirname "$0")/.."

DSN_ADMIN="postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow"
PORT=3102
PIDS=()
cleanup() { for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT

echo "=== 1/2 motor de análise (DSP/harmonia) ==="
node tests/audio_engine.test.mjs

echo
echo "=== 2/2 API, fila e worker (PostgreSQL real) ==="
PID=$(ss -ltnp 2>/dev/null | grep ":$PORT" | grep -oP 'pid=\K[0-9]+' | head -1 || true)
[ -n "${PID:-}" ] && kill "$PID" && sleep 1

psql "$DSN_ADMIN" -q -c "select pg_terminate_backend(pid) from pg_stat_activity where datname='fretflow_audio_test';" >/dev/null
psql "$DSN_ADMIN" -q -c "drop database if exists fretflow_audio_test;" -c "create database fretflow_audio_test;" >/dev/null

DATABASE_URL="postgres://fretflow:fretflow_local@127.0.0.1:5433/fretflow_audio_test?sslmode=disable" \
PORT=$PORT node server/src/index.js > /tmp/audio-srv.log 2>&1 &
PIDS+=($!)
for i in $(seq 1 60); do curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null && break; sleep 1; done

FF_BASE="http://127.0.0.1:$PORT" \
FF_ADMIN_DSN="postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow_audio_test" \
  node tests/audio_api.test.mjs
