# Testing — what was verified, and what was not

## Verified (automated, re-runnable)
| Layer | Command | Result at hand-over |
|---|---|---|
| Unit tests (validation, text, safe redirects, rate limiting, time-zone conversion) | `npm test` | 22 passed |
| Database: schema, triggers, RLS, grants, storage policies, scheduling, moderation, notifications, badges, account deletion, admin-only functions | `npm run test:db` | 98 passed |
| Types / lint / production build | `npx tsc --noEmit`, `npx eslint src`, `npm run build` | clean |
| Runtime smoke (production server against a mock Supabase REST API with Arabic fixtures) | `scripts/smoke-env.sh` (Linux/macOS) or `scripts/smoke-env.ps1` (Windows PowerShell) | all routes return the expected status; Arabic chapter text, scene breaks, countdown, teaser page for unpublished chapters, real 404s, redirects of `/studio`, `/account`, `/notifications` for signed-out visitors, security headers, robots/sitemap/manifest; a `<script>` placed in a comment is escaped; quote card renders and refuses invented text |

Build first with `npm run build`. On Windows, start and stop the smoke processes with `.\scripts\smoke-env.ps1` and `.\scripts\smoke-stop.ps1`; logs and PID files are stored under `%TEMP%\anas-ajlab-smoke`.

The database suite is Linux-only because it requires PostgreSQL 16 cluster tools and the `postgres` OS account. From Windows, `npm run test:db:wsl` delegates to WSL. It drops and recreates only the throw-away `aj_test` database; do not run it against a real or production database.

The database suite impersonates `anon`, two readers and an administrator and checks both allowed and **refused** actions (self-promotion, forged moderation fields, reading others' private rows, hidden/future chapters, spoofed notifications, upload paths, double votes, banned users, etc.). It found and fixed 5 real bugs during development (see the log).

## NOT verified — be aware
1. **Nothing was run against a real Supabase project** (no credentials existed). The tests use a faithful-but-minimal shim for `auth`/`storage`. Sign-up, e-mail confirmation, password reset, real sessions, Storage uploads from the browser and `pg_cron` are untested end-to-end.
2. **The signed-in and administrator UI paths were not exercised in a browser or against a live API** (Studio forms, reader progress saving, reactions, polls, bookmarks). They type-check, lint, build and follow the same patterns as the verified parts, but expect to find small defects on first real use.
3. **Limited visual / responsive browser checks only:** the production home page was checked at desktop and 375px mobile widths, RTL and mixed-script fonts loaded without horizontal overflow, and the quote card was visually rendered against the mock API. This is not a full-route visual review or an accessibility audit; no screen reader or axe testing was performed.
4. **Performance (Core Web Vitals) not measured.**
5. French/English UI is architecture-ready only.
6. Email deliverability, Supabase/Vercel free-tier limits and domain setup depend on accounts only the owner can create.
