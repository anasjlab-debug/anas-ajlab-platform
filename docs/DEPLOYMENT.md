# Deployment guide (free tiers)

You need accounts only you can create: **Supabase**, a **host** (Vercel is documented here), and optionally a domain and an SMTP provider.

## 1. Supabase project
1. Create a project (free plan). Note the *Project URL* and the *anon / publishable key*, and (server-only) the *service-role key*.
2. **Authentication → Providers → Email:** enable it and **turn ON "Confirm email"** (mandatory: the policies assume verified readers).
3. **Authentication → URL configuration:** Site URL = your production URL; add redirect URL `https://YOUR-DOMAIN/auth/callback` (and `http://localhost:3000/auth/callback` for local work).
4. **Custom SMTP (strongly recommended before launch):** Supabase's built-in mailer is meant for testing and has very low sending limits. Configure a transactional provider (many have a free tier) under Authentication → SMTP. Verify the current limits yourself.
5. **Email templates:** the confirmation and recovery links must point to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email` (signup) and `...&type=recovery&next=/auth/reset` (reset). Edit the templates accordingly (Arabic text recommended).

## 2. Database
Run the four files in `supabase/migrations/` **in order** (SQL Editor, or `supabase db push` with the CLI): `0001_schema`, `0002_functions_triggers`, `0003_rls_storage`, `0004_admin_functions`.
- If `0002` prints "pg_cron not available": enable the extension in *Database → Extensions*, then run
  `select cron.schedule('publish-due-chapters', '* * * * *', 'select public.publish_due_chapters()');`
- Storage buckets (`covers`, `media`, `audio`, `avatars`) are created by `0003`.

## 3. First administrator
1. Open the site, register the owner account, confirm the e-mail.
2. In the SQL Editor run (replace the address):
   ```sql
   insert into public.admin_users (user_id) select id from auth.users where email = 'OWNER@EXAMPLE.COM';
   ```
3. Sign in again; the **الاستوديو** link appears. Nobody can grant themselves this role through the website.
4. In the Studio: *الكاتب والإعدادات* → write the biography, the **Arabic spelling of the name**, contact e-mail and social links.

## 4. Hosting (Vercel example)
1. Import the repository. Framework: Next.js. Node 22.
2. Environment variables: everything in `.env.example` (`SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` are server-only).
3. `vercel.json` registers a **daily** fallback cron (Hobby plans only allow daily). It is only a fallback: the database already publishes on the minute via pg_cron and shows due chapters immediately. If you can't use pg_cron, point a free external pinger (e.g. every minute) at `GET https://YOUR-DOMAIN/api/cron/publish` with header `Authorization: Bearer <CRON_SECRET>`.
4. Add your domain, then check `/robots.txt`, `/sitemap.xml` and `/manifest.webmanifest`.

## 5. Pre-launch checklist
- [ ] `npm run build` passes; `npm test` passes.
- [ ] Re-run `supabase/tests/10_security_tests.sql` on a **throw-away** Supabase project (skip `00_supabase_shim.sql`; never run on production — it creates test users).
- [ ] Register a reader, confirm e-mail, comment → appears as "pending" → approve in Studio → reader gets the bell notification.
- [ ] Schedule a chapter 2 minutes ahead; confirm it appears by itself and followers are notified.
- [ ] Delete a test account from *حسابي*; confirm it disappears.
- [ ] Upload a cover in *الوسائط*; confirm the file is public and SVG/oversize files are refused.
- [ ] Open the site on a phone; check Arabic typography, the reader controls, and installing as an app.

## 6. Free-tier realities (verify current numbers on the providers' pricing pages)
- Supabase free projects have database/storage/egress caps and may be **paused after a period of inactivity**; plan a periodic visit or upgrade if the audience grows. Nothing here is guaranteed free forever.
- Hosting free plans often restrict commercial use and cron frequency. This platform has no ads or payments, but read your host's terms.
- Media is the first limit you'll meet: compress covers (the Studio caps images at 5 MB, audio at 15 MB).

## 7. Time zone
Morocco has been on permanent GMT (UTC+0) since 20 Sep 2026. The Studio converts the date you type using the tz database and shows the resulting **UTC instant**; check it when scheduling. If the host's Node has an outdated tz database the conversion could be off by the changed offset — keep Node current.
