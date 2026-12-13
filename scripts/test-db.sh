#!/usr/bin/env bash
# Runs the database migration and the security/workflow tests on a throwaway
# local PostgreSQL 15+ server. Needs `initdb`, `pg_ctl` and `psql` on PATH
# (or set PG_BIN). Usage: npm run test:db
set -euo pipefail
cd "$(dirname "$0")/.."
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
export PATH="$PG_BIN:$PATH"
DIR="$(mktemp -d)"; PORT="${PGPORT_TEST:-54329}"
trap 'pg_ctl -D "$DIR/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
initdb -D "$DIR/data" -U postgres -A trust >/dev/null
pg_ctl -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses='' -c wal_level=logical" -l "$DIR/log" start >/dev/null
P="psql -X -q -v ON_ERROR_STOP=1 -h $DIR -p $PORT -U postgres -d postgres"
$P -f supabase/tests/_supabase_stubs.sql
for f in supabase/migrations/*.sql; do $P -f "$f"; done
$P -f supabase/tests/workflow.test.sql >/dev/null
echo "Database tests passed."
