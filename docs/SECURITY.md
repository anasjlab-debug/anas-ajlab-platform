# Security

| Risk | Control |
|---|---|
| Privilege escalation | Admin role lives in `admin_users`; no API policy can insert/update it. Checked by `is_admin()` in RLS, in every Studio page (`requireAdmin`) and every Studio action. Admin accounts are created by SQL only. |
| Reading private data | Every table has RLS; privileges revoked then granted narrowly. Private profile data in its own table. E-mail never leaves `auth.users` except via an audited admin action. |
| Draft / future content leaks | RLS hides drafts and future-scheduled chapters; the public "upcoming" view exposes only number, teaser and time (never body). Lore tied to unpublished chapters is hidden by policy. |
| XSS | No HTML stored or rendered; all text goes through React escaping. JSON-LD is serialised with `<` escaped. Uploads: images/audio only, no SVG. Security headers set (frame denial, nosniff, referrer, permissions). |
| Spam & abuse | Per-user DB throttles (comments, predictions, reports), duplicate-comment block, optional pre-moderation, report flow, banning. App-level rate limits on auth, comments, reactions, uploads of progress. |
| Open redirect | `safeNext()` allows same-site relative paths only (unit-tested). |
| Account enumeration | Registration, login failure and password-reset responses do not reveal whether an e-mail exists. |
| Forged moderation state | Triggers force `status`, `is_featured`, `is_author_reply`, `user_id` on insert and forbid readers editing them. Comment body edits go back to "pending" when moderation is on. |
| Secrets | Only `.env.example` placeholders in git. The service-role key is imported by 1 server-only module and used for account deletion, audited e-mail reveal and the cron fallback. |
| Cron endpoint | Constant-time Bearer comparison against `CRON_SECRET`. |
| Account deletion | Cascades personal data; comment threads with replies are anonymised ("[تعليق محذوف]"), childless comments are removed. |

## Known limits
- The in-memory rate limiter is per server instance (serverless instances don't share memory). The database throttles are the real backstop; add an edge/WAF limit if abused.
- Supabase **must** have e-mail confirmation enabled; the policies assume signed-in users are verified.
- The database tests ran against a Supabase *shim*, not a live Supabase project. Re-run the checks on a throw-away project before launch (see TESTING.md).
