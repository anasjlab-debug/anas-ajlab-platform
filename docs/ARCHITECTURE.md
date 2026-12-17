# Architecture

## Principles
1. **The database is the security boundary.** Row Level Security and an `admin_users` table decide who can do what; the Next.js layer adds validation, rate limits and UX but is never the only guard.
2. **Reading needs no account.** Everything public is readable by the `anon` role; accounts unlock interaction only.
3. **No stored HTML.** Chapters, poems, comments and bios are plain text rendered by React, which removes stored-XSS as a class.
4. **Free to run.** Supabase free tier + any Node host; no paid service is required by the code.

## Data model (supabase/migrations)
- Identity: `profiles` (public: name, avatar, bio) · `profile_private` (real name, ban flag, notification preferences — owner/admin only) · `admin_users` (no write policy for anyone via the API). E-mail stays in `auth.users` and is never copied.
- Content: `works` (novel/poetry/essay/story) → `chapters` (status draft/scheduled/published/archived, `scheduled_at`) · `poems` · `quotes` · `lore_entries` (characters, places, timeline, notes, with `reveal_after_chapter`) · `author_profile` · `site_settings`.
- Reader state: `favorites`, `follows`, `reading_progress`, `bookmarks`, `chapter_stats` (anonymous aggregates).
- Community: `comments` (2-level threads, moderation status, spoiler flag), `reactions`, `reports`, `polls`/`poll_options`/`poll_votes`, `predictions`.
- System: `notifications`, `badges`/`user_badges`, `audit_log`.

## Scheduled publishing (reliability design)
1. `publish_due_chapters()` flips due chapters to `published` and (via trigger) notifies followers. Scheduled by **pg_cron every minute** when available.
2. **Independent of cron:** the RLS policy on `chapters` already treats `status='scheduled' AND scheduled_at <= now()` as readable, so a late or missed tick never hides a chapter.
3. Fallback: `GET /api/cron/publish` (Bearer `CRON_SECRET`) for hosts without pg_cron.
4. The browser is never involved. The Studio shows the exact UTC instant before saving.

## Routes
Public: `/`, `/library`, `/works/[slug]`, `/works/[slug]/chapters/[n]`, `/works/[slug]/poems/[poem]`, `/author`, `/circle`, `/readers/[username]`, `/privacy`.
Account: `/auth/{login,register,forgot,reset,callback}`, `/account`, `/notifications`.
Studio (admin only): `/studio`, `/studio/works[/id[/chapters/id]]`, `/studio/{moderation,calendar,quotes,media,readers,settings}`.
Utility: `/api/cron/publish`, `/api/quote-card`, `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`, `/offline`.

## Decisions worth knowing
- **Time zone:** Morocco returned to permanent GMT (UTC+0) on 2026-09-20. Offsets come from the runtime tz database, never hard-coded; `NEXT_PUBLIC_SITE_TIMEZONE` overrides. Ensure the host's Node has a current tz database.
- **Threads are two levels deep**; replies to replies attach to the root with `reply_to_user_id` so notifications reach the right person.
- **Quote cards** render only text that exists in a readable chapter (no fabricated quotes on the author's domain). The renderer cannot parse every Arabic font, so cards use Markazi Text and a manual right-to-left line layout.
- **PWA:** installable, caches static assets and an offline page only. Page HTML is deliberately *not* cached because pages contain per-reader content; offline chapter reading is therefore not offered.
- **Uploads** go browser → Storage with the administrator's own session; buckets restrict MIME type and size; SVG is refused.
- **Languages:** Arabic only at launch. The schema is ready (`works.language`, `author_profile.name_fr/name_en`) but French/English UI routing is not built.
