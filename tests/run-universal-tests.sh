#!/usr/bin/env bash
# Fase 4 (2.0): pesquisa universal, identificação e descoberta.
# Usa uma MusicBrainz falsa (tests/fake-musicbrainz.mjs) para ser determinístico
# e um segundo servidor apontado a uma fonte inexistente para provar os parciais.
set -euo pipefail
cd "$(dirname "$0")/.."

DSN_ADMIN="postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow"
PIDS=()
cleanup() { for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT

for port in 3100 3101; do
  PID=$(ss -ltnp 2>/dev/null | grep ":$port" | grep -oP 'pid=\K[0-9]+' | head -1 || true)
  [ -n "${PID:-}" ] && kill "$PID" && sleep 1
done

psql "$DSN_ADMIN" -q -c "select pg_terminate_backend(pid) from pg_stat_activity where datname='fretflow_test';" >/dev/null
psql "$DSN_ADMIN" -q -c "drop database if exists fretflow_test;" -c "create database fretflow_test;"

FAKE_MB_PORT=3199 node tests/fake-musicbrainz.mjs > /tmp/universal-fake.log 2>&1 &
PIDS+=($!)
for i in $(seq 1 20); do curl -sf http://127.0.0.1:3199/__log >/dev/null && break; sleep 0.5; done

DATABASE_URL="postgres://fretflow:fretflow_local@127.0.0.1:5433/fretflow_test?sslmode=disable" PORT=3100 \
  FF_MB_BASE="http://127.0.0.1:3199/ws/2" FF_MB_MIN_INTERVAL_MS=0 FF_MB_COOLDOWN_MS=1000 \
  node server/src/index.js > /tmp/universal-srv.log 2>&1 &
PIDS+=($!)
for i in $(seq 1 60); do curl -sf http://127.0.0.1:3100/api/health >/dev/null && break; sleep 1; done

DATABASE_URL="postgres://fretflow:fretflow_local@127.0.0.1:5433/fretflow_test?sslmode=disable" PORT=3101 \
  FF_MB_BASE="http://127.0.0.1:3198/ws/2" FF_MB_MIN_INTERVAL_MS=0 FF_MB_COOLDOWN_MS=1000 \
  node server/src/index.js > /tmp/universal-srv-fail.log 2>&1 &
PIDS+=($!)
for i in $(seq 1 60); do curl -sf http://127.0.0.1:3101/api/health >/dev/null && break; sleep 1; done

FF_BASE=http://127.0.0.1:3100 \
FF_FAIL_BASE=http://127.0.0.1:3101 \
FF_ADMIN_DSN="postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow_test" \
  node tests/universal.test.mjs
