# Deployment guide (free tiers)

You need accounts only you can create: **Supabase**, a **host** (Vercel is documented here), and optionally a domain and an SMTP provider.

## 1. Supabase project
1. Create a project (free plan). Note the *Project URL* and the *anon / publishable key*, and (server-only) the *service-role key*.
2. **Authentication → Providers → Email:** enable it and **turn ON "Confirm email"** (mandatory: the policies assume verified readers).
3. **Authentication → URL configuration:** Site URL = your production URL; add redirect URL `https://YOUR-DOMAIN/auth/callback` (and `http://localhost:3000/auth/callback` for local work).
4. **Custom SMTP (strongly recommended before launch):** Supabase's built-in mailer is meant for testing and has very low sending limits. Configure a transactional provider (many have a free tier) under Authentication → SMTP. Verify the current limits yourself.
5. **Email templates:** the confirmation and recovery links must point to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email` (signup) and `...&type=recovery&next=/auth/reset` (reset). Edit the templates accordingly (Arabic text recommended).

## 2. Database
For a new project, run the migration files in `supabase/migrations/` **in order** (SQL Editor, or `supabase db push` with the CLI): `0001_schema`, `0002_functions_triggers`, `0003_rls_storage`, `0004_admin_functions`, then `0005_launch_hardening`.
- For an existing project, do not reset or replay the earlier migrations. Apply only the new forward migration through the project's normal migration process, after reviewing it and taking the project's normal backup.
For migration `0006_literary_social_network.sql`, use a disposable staging project first:

1. Review the migration and the matching `supabase/tests/10_security_tests.sql` assertions. Run the database suite only against a disposable PostgreSQL 16 instance; its reset script drops and recreates `aj_test`.
2. Take and verify a restorable backup/snapshot of the target project, and record its current migration version. Apply `0006` through the same controlled migration process used for the earlier migrations; do not paste it into production before staging passes.
3. In staging, verify social table grants and RLS as anonymous, ordinary-reader, blocked-reader, and admin roles. Exercise post/comment moderation, reports, follows/blocks, club membership, challenge joining/leaving/progress, notifications, and the existing novel/comment flows.
4. Confirm the application release works against that staging schema before scheduling any production change. No production migration is part of this audit.

After `0006`, apply `0007_community_likes_privileges` the same way. Apply `0006` and `0007` before deploying the application release that includes the social features.

Rollback is application-first and deliberately non-destructive: restore the previous application release while leaving the additive `0006` schema and social data in place. Do not drop tables, columns, policies, or user-generated social data as an automatic rollback; any later schema reversal requires a separate data-retention review, verified backup, and explicit owner approval.
- If `0002` reports "pg_cron not available" or "pg_cron setup skipped": verify the extension and job in the production project; enable the extension in *Database → Extensions* if supported, then run
  `select cron.schedule('publish-due-chapters', '* * * * *', 'select public.publish_due_chapters()');`
- Storage buckets (`covers`, `media`, `audio`, `avatars`) are created by `0003`.

## 3. First administrator (manual, owner-controlled)
Public registration never grants an administrator role. Create and confirm the owner's account through the normal signup flow first. Then, as the project owner using the Supabase SQL Editor:

1. Look up the exact account and verify that the email and identity are yours; confirm that `email_confirmed_at` is not null:
   ```sql
   select id, email, email_confirmed_at
     from auth.users
    where lower(email) = lower('<the exact email you verified>');
   ```
2. Record the single matching UUID. Check that the corresponding public profile is the expected account:
   ```sql
   select u.id, u.email, u.email_confirmed_at, p.username, p.display_name
     from auth.users as u
     join public.profiles as p on p.id = u.id
    where u.id = '<the UUID you verified>'::uuid;
   ```
3. Only after verifying those results, manually assign the role. Replace both placeholders with the values you personally verified:
   ```sql
   do $$
   declare
     verified_user_id uuid := '<the UUID you verified>'::uuid;
     verified_email text := '<the exact email you verified>';
   begin
     if not exists (
       select 1 from auth.users
        where id = verified_user_id
          and lower(email) = lower(verified_email)
          and email_confirmed_at is not null
     ) then
       raise exception 'The verified account was not found or its email is unconfirmed';
     end if;
     insert into public.admin_users (user_id)
     values (verified_user_id)
     on conflict (user_id) do nothing;
   end $$;
   ```
4. Verify the inserted role by joining `admin_users` back to `auth.users` and `profiles`. Sign in with that account and confirm `/studio` is available. Keep the SQL Editor and database owner credentials private. To revoke access, delete only the verified user's row from `public.admin_users`.

Never paste an unverified email/UUID into the role table, and never add role assignment to signup, a client action, or a public API.

## 4. Production environment and secrets
Configure the names listed in `.env.example` in the host's environment settings; use the actual values from the correct Supabase project and hosting account. Do not copy secrets into source control or expose server-only values through `NEXT_PUBLIC_*`.

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, and `NEXT_PUBLIC_SITE_TIMEZONE` are used by the app. The configured Supabase URL must be available at build time because it defines the exact Storage image host allowed by Next.js.
- `SUPABASE_SERVICE_ROLE_KEY` is server-only and grants elevated access. The app uses it for the documented account deletion, audited email reveal, and cron fallback flows only. Never put it in a browser bundle or expose it in logs.
- `CRON_SECRET` must be a strong, independently generated secret and be present in the server environment. A request to `/api/cron/publish` must send `Authorization: Bearer <the configured secret>`. Do not test this endpoint with the service-role key.
- Use separate, least-privileged project credentials for local, test, preview, and production environments. Confirm the production URL and callback redirects before enabling public signup.

## 5. Authentication, e-mail, and Storage checks
- In Supabase Auth, set the production Site URL and allow only the production callback URL plus the exact local callback URL needed by developers. Remove preview or temporary redirect URLs that are no longer required.
- Keep email confirmation enabled. Check the signup and recovery templates point to the app's `/auth/callback` flow and test both links using a real mailbox on the production SMTP configuration.
- Configure and verify a production SMTP provider (sender domain, DNS, delivery, bounce handling, quotas, and rate limits). The built-in Supabase mailer is for testing and is not a launch-ready delivery guarantee.
- Verify the public-read/private-write behavior of `covers` and `media`, reader-owned paths in `avatars`, and the intended access rules for `audio`. Check file-size and MIME restrictions against actual uploads; SVG is intentionally not accepted.
- Confirm each displayed image URL is a public object in the configured project and expected bucket. The admin forms reject arbitrary external image hosts; invalid legacy URLs render as a typographic cover or are omitted.

## 6. Scheduled publishing and rate-limit limits
`publish_due_chapters()` compares stored `timestamptz` values with database `now()`; the Studio converts the configured `NEXT_PUBLIC_SITE_TIMEZONE` wall time to UTC before saving. Review the scheduled time shown in Studio before saving.

- Prefer a working Supabase `pg_cron` schedule for minute-level publishing. Verify both the extension and the installed job in the production database:
  ```sql
  select extname from pg_extension where extname = 'pg_cron';
  select jobname, schedule, command, active from cron.job where jobname = 'publish-due-chapters';
  ```
  Confirm that the job is active and that `public.publish_due_chapters()` is succeeding in the provider's job-run history. If the project does not support `pg_cron`, do not assume the migration's best-effort setup installed it.
- The repository's current `vercel.json` schedule is daily at 03:00. This can be a fallback invocation, but it does **not** provide minute-level publication timing. If `pg_cron` is unavailable and on-time publication is required, configure a scheduler supported by the selected hosting plan to call `/api/cron/publish` at the required frequency with the bearer secret. Verify the provider's frequency limits and secret-header behavior; do not assume a Vercel or Supabase plan supports a particular schedule.
- Check the endpoint's protected response using the real scheduler configuration, and check a scheduled chapter and its follower notification in an isolated staging project. Never paste the secret into a URL, repository, or report.
- `src/lib/ratelimit.ts` keeps buckets in process memory. Limits are per running instance, not shared across serverless instances or regions. It caps the number of unique active buckets and temporarily rejects new keys when full. This bounds memory but is not a distributed limiter; do not treat it as protection against coordinated multi-instance traffic. A shared limiter would require a separately approved service/configuration.

## 7. Pre-launch checklist
- [ ] Production environment variables are set in the host; production build uses the intended Supabase URL.
- [ ] Reviewed and applied migrations in order; verified RLS, `upcoming_chapters`, poll visibility, and the first administrator in the production project.
- [ ] Confirmed the administrator identity, confirmed-email status, Studio access, and ability to revoke the role.
- [ ] Signup confirmation, login/logout, password recovery, redirects, SMTP delivery, and session expiry tested with real staging accounts.
- [ ] Storage uploads and reads checked for administrator, reader-owned avatar, and anonymous visitor; no service-role key reaches the client.
- [ ] `pg_cron` job or an approved authenticated scheduler is active and its execution and notifications have been observed. The repository's daily Vercel schedule alone is not sufficient for minute-level timing.
- [ ] Tested public reading, comments, moderation, notifications, polls, and scheduled publishing with staging accounts for anonymous, reader, and admin roles.
- [ ] Checked mobile/tablet/desktop layouts, Arabic RTL, keyboard access, error states, PWA behavior, legal pages, and production domain redirects.
- [ ] Confirmed backups, monitoring/log access, incident contacts, privacy/legal content, and rollback procedure with the project owner.

The database test runner is destructive by design: `npm run test:db` and `npm run test:db:wsl` recreate a database named `aj_test`. Run it only against a disposable, isolated PostgreSQL 16 test environment after checking the target connection.
Never point it at production or a database containing user data.

## Notification Center and Web Push

Order matters:

1. **Back up**, then apply `supabase/migrations/0008_notification_center.sql`. It is additive and marks
   all already-published content as announced, so applying it notifies nobody. It enables `pg_net` and
   adds the `send-announcements` cron job (every minute).
2. Generate one VAPID key pair (`npx web-push generate-vapid-keys`) and set in Vercel (Production):
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (secret), `VAPID_SUBJECT` (`mailto:…`).
   `SUPABASE_SERVICE_ROLE_KEY` must also be set. Keep the keys: replacing them invalidates every subscription.
3. Deploy the application.
4. Sign in as the author and open `/studio/notifications` once on the production site. This registers the
   sender URL (`/api/push/dispatch`) with the database; the token is generated inside the database.
5. On a phone and a computer, subscribe at `/alerts` and send a test announcement.

Without VAPID keys, in-app notifications work and browser alerts are switched off. Without `pg_cron` /
`pg_net`, scheduled announcements and retries run only from the daily `/api/cron/publish`.

Behaviour: automatic alerts fire on the first publication of a work, chapter or poem (one poetry alert per
collection per day). Lore entries and quotes are never announced automatically (spoiler risk). Sends older
than 24 hours are dropped. Delivery is at-least-once after a crash; devices collapse repeats by tag.
"Delivered" means accepted by the push service, not seen by the reader.

## Installable app (PWA)

No environment variables or database changes are needed. After a release:

- `/sw.js` caches only build files, icons and `/offline.html`. Bump `VERSION` in it when `offline.html` or the icon changes.
- Verify on a real Android phone (Chrome → Install app) and iPhone (Safari → Share → Add to Home Screen).
- iOS startup images live in `public/splash/`; their sizes are listed in `src/lib/pwa.ts`.
