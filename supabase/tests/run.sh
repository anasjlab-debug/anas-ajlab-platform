#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
bash "$DIR/reset.sh"
su postgres -c "psql -X -q -v ON_ERROR_STOP=1 aj_test -f $DIR/10_security_tests.sql" 2>&1
