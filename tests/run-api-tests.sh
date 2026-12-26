#!/usr/bin/env bash
# Corre os testes de API numa base de dados descartável (não toca na base principal).
set -euo pipefail
cd "$(dirname "$0")/.."
DSN_ADMIN="postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow"
PID=$(ss -ltnp 2>/dev/null | grep ':3100' | grep -oP 'pid=\K[0-9]+' | head -1 || true)
[ -n "${PID}" ] && kill "$PID" && sleep 2
psql "$DSN_ADMIN" -q -c "select pg_terminate_backend(pid) from pg_stat_activity where datname='fretflow_test';" >/dev/null
psql "$DSN_ADMIN" -q -c "drop database if exists fretflow_test;" -c "create database fretflow_test;"
DATABASE_URL="postgres://fretflow:fretflow_local@127.0.0.1:5433/fretflow_test?sslmode=disable" PORT=3100 \
  node server/src/index.js > /tmp/test-srv.log 2>&1 &
SRV=$!
for i in $(seq 1 40); do curl -sf http://127.0.0.1:3100/api/health >/dev/null && break; sleep 1; done
FF_BASE=http://127.0.0.1:3100 FF_ADMIN_DSN="postgresql://fretflow:fretflow_local@127.0.0.1:5433/fretflow_test" node tests/api.test.mjs
STATUS=$?
kill "$SRV" 2>/dev/null || true
exit $STATUS
