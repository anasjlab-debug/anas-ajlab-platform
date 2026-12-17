#!/usr/bin/env bash
# Starts the mock Supabase API and the production build for smoke testing. Stop with scripts/smoke-stop.sh
cd "$(dirname "$0")/.."
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=anon-key-for-smoke-test-only-0123456789
export NEXT_PUBLIC_SITE_URL=http://localhost:3100 CRON_SECRET=smoke-secret
setsid nohup node scripts/mock-supabase.mjs > /tmp/mock.log 2>&1 < /dev/null &
echo $! > /tmp/mock.pid
setsid nohup node node_modules/next/dist/bin/next start -p 3100 > /tmp/next.log 2>&1 < /dev/null &
echo $! > /tmp/next.pid
