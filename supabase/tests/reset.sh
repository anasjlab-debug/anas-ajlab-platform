#!/usr/bin/env bash
# Recreates the throw-away test database and applies shim + migrations.
set -euo pipefail
pg_lsclusters >/dev/null 2>&1 && (pg_ctlcluster 16 main status >/dev/null 2>&1 || (pg_ctlcluster 16 main start 2>/dev/null; sleep 3)) || true
DIR="$(cd "$(dirname "$0")/.." && pwd)"
su postgres -c "psql -q -c 'drop database if exists aj_test' -c 'create database aj_test'" 2>/dev/null
for f in tests/00_supabase_shim.sql migrations/0001_schema.sql migrations/0002_functions_triggers.sql migrations/0003_rls_storage.sql migrations/0004_admin_functions.sql; do
  su postgres -c "psql -q -v ON_ERROR_STOP=1 aj_test -f $DIR/$f" 2>&1 | grep -v '^$' | grep -v NOTICE || true
done
echo "migrations applied"
