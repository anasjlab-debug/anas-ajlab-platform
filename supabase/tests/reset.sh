#!/usr/bin/env bash
# Recreates the throw-away test database and applies shim + migrations.
set -euo pipefail
if command -v pg_lsclusters >/dev/null 2>&1; then
  if ! pg_ctlcluster 16 main status >/dev/null 2>&1; then
    pg_ctlcluster 16 main start
    sleep 3
  fi
fi
DIR="$(cd "$(dirname "$0")/.." && pwd)"
su postgres -c "psql -X -q -v ON_ERROR_STOP=1 -c 'drop database if exists aj_test' -c 'create database aj_test'"
for f in tests/00_supabase_shim.sql migrations/0001_schema.sql migrations/0002_functions_triggers.sql migrations/0003_rls_storage.sql migrations/0004_admin_functions.sql migrations/0005_launch_hardening.sql migrations/0006_literary_social_network.sql migrations/0007_community_likes_privileges.sql migrations/0008_notification_center.sql; do
  output="$(su postgres -c "psql -X -q -v ON_ERROR_STOP=1 aj_test -f $DIR/$f" 2>&1)" || {
    printf '%s\n' "$output"
    exit 1
  }
  if [ -n "$output" ]; then
    printf '%s\n' "$output"
  fi
done
echo "migrations applied"
