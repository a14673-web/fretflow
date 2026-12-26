#!/usr/bin/env bash
# Testes do motor musical numa base de dados descartável e com uma MusicBrainz falsa.
# Não toca na base principal nem gasta quota real da MusicBrainz.
set -euo pipefail
cd "$(dirname "$0")/.."

DSN_ADMIN="postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow"
FAKE_PORT=3199
SRV_PORT=3100

cleanup() {
  [ -n "${SRV_PID:-}" ] && kill "$SRV_PID" 2>/dev/null || true
  [ -n "${FAKE_PID:-}" ] && kill "$FAKE_PID" 2>/dev/null || true
}
trap cleanup EXIT

for p in "$SRV_PORT" "$FAKE_PORT"; do
  PID=$(ss -ltnp 2>/dev/null | grep ":$p" | grep -oP 'pid=\K[0-9]+' | head -1 || true)
  [ -n "${PID:-}" ] && kill "$PID" 2>/dev/null && sleep 1 || true
done

psql "$DSN_ADMIN" -q -c "select pg_terminate_backend(pid) from pg_stat_activity where datname='fretflow_test';" >/dev/null
psql "$DSN_ADMIN" -q -c "drop database if exists fretflow_test;" -c "create database fretflow_test;"

FAKE_MB_PORT=$FAKE_PORT node tests/fake-musicbrainz.mjs > /tmp/fake-mb.log 2>&1 &
FAKE_PID=$!

DATABASE_URL="postgres://fretflow:fretflow_local@127.0.0.1:5433/fretflow_test?sslmode=disable" \
PORT=$SRV_PORT \
FF_MB_BASE="http://127.0.0.1:$FAKE_PORT/ws/2" \
FF_MB_MIN_INTERVAL_MS=300 \
FF_MB_COOLDOWN_MS=20000 \
node server/src/index.js > /tmp/test-srv.log 2>&1 &
SRV_PID=$!

for i in $(seq 1 60); do curl -sf "http://127.0.0.1:$SRV_PORT/api/health" >/dev/null && break; sleep 1; done

FF_BASE="http://127.0.0.1:$SRV_PORT" \
FF_FAKE_MB="http://127.0.0.1:$FAKE_PORT" \
FF_ADMIN_DSN="postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow_test" \
node tests/music_engine.test.mjs
STATUS=$?
exit $STATUS
