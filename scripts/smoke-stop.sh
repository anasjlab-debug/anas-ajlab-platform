#!/usr/bin/env bash
for f in /tmp/mock.pid /tmp/next.pid; do [ -f "$f" ] && kill "$(cat $f)" 2>/dev/null; rm -f "$f"; done
exit 0
