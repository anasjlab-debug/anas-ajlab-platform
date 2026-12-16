# Implementation log

## Phase 0 — Environment (2026-12-16)
Ubuntu 24.04, Node 22.23, npm 10.9, git 2.43, Python 3.12. No Docker, no Supabase CLI, no GitHub/Vercel/Supabase credentials.
Installed PostgreSQL 16 locally to test migrations and RLS for real.

## Phase 1/2 — Architecture & foundation
- Next.js 16.5 App Router, React 19, TypeScript strict, Tailwind 4 (PostCSS plugin; the scaffold's turbopack/cacheComponents options were removed for stability).
- Supabase = Auth + Postgres + Storage. All authorization is in the database (RLS + `is_admin()`), never frontend-only.
- Decision: administrators live in `admin_users`, which has **no** insert/update/delete policy; create the owner via SQL (see docs/DEPLOYMENT.md).
- Decision: scheduling = `publish_due_chapters()` run by pg_cron every minute, **plus** an RLS rule that makes a scheduled chapter readable the instant `scheduled_at` passes, so a late cron tick can never hide a chapter. A `/api/cron/publish` route is the fallback.
- Decision: chapter text is stored as plain text (blank line = paragraph). No HTML is stored or rendered, which removes the stored-XSS class for reader-facing content.
- Decision: threads are two levels deep; `reply_to_user_id` keeps the notification target accurate.
- Decision: SVG uploads are refused (script-capable); buckets enforce MIME type and size.

## Database (done, tested)
`supabase/migrations/0001..0003`, tested by `supabase/tests/run.sh` against local PostgreSQL 16 with a Supabase shim: **89/89 checks pass**.
Bugs found and fixed by those tests: non-immutable generated column; blanket revoke wiping a view grant; guard trigger referencing a column absent on one table; FK `SET NULL` colliding with the comment-edit guard; reply notifications going to thread root instead of the replied-to reader.
Limitation: the shim is not real Supabase. Re-run the policy checks against the real project once it exists (docs/DEPLOYMENT.md).
