-- =====================================================================
-- Anas Ajlab Literary Platform — 0001 schema
-- Relational model, constraints and indexes. RLS lives in 0003.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- enums ----------
create type public.work_kind      as enum ('novel', 'poetry', 'essay', 'story');
create type public.content_status as enum ('draft', 'scheduled', 'published', 'archived');
create type public.comment_status as enum ('pending', 'approved', 'rejected', 'hidden');
create type public.reaction_kind  as enum ('like', 'love', 'insight', 'moved');
create type public.lore_kind      as enum ('character', 'location', 'event', 'quote', 'illustration', 'literary_note', 'author_note');
create type public.report_status  as enum ('open', 'reviewed', 'dismissed');
create type public.notif_kind     as enum ('new_chapter', 'reply', 'author_reply', 'reaction', 'announcement', 'badge');
create type public.poll_kind      as enum ('poll', 'prediction');

-- ---------- identity ----------
-- Public profile data only. E-mail lives in auth.users and is never copied here.
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  username      text not null check (char_length(username) between 3 and 30),
  display_name  text not null check (char_length(display_name) between 2 and 40),
  avatar_url    text check (avatar_url is null or char_length(avatar_url) <= 500),
  bio           text check (bio is null or char_length(bio) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));

-- Private profile data. Readable by the owner and administrators only.
create table public.profile_private (
  user_id   uuid primary key references public.profiles (id) on delete cascade,
  real_name text check (real_name is null or char_length(real_name) <= 80),
  is_banned boolean not null default false,
  notification_prefs jsonb not null default
    '{"new_chapter": true, "reply": true, "author_reply": true, "reaction": false, "announcement": true, "badge": true}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Roles are kept in their own table with NO user-writable policy.
create table public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------- site-level content ----------
create table public.site_settings (
  id smallint primary key default 1 check (id = 1),
  comments_require_moderation boolean not null default true,
  community_guidelines text,
  announcement text,
  updated_at timestamptz not null default now()
);
insert into public.site_settings (id) values (1);

create table public.author_profile (
  id smallint primary key default 1 check (id = 1),
  name_ar     text,
  name_en     text not null default 'Anas Ajlab',
  name_fr     text,
  tagline     text,
  biography   text,
  photo_url   text,
  contact_email text,            -- intentionally public contact address chosen by the author
  socials     jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);
insert into public.author_profile (id) values (1);

-- ---------- literary works ----------
-- array_to_string is only STABLE; a generated column needs an IMMUTABLE expression.
create function public.immutable_join(p_parts text[]) returns text
language sql immutable parallel safe set search_path = '' as
$$ select array_to_string(p_parts, ' ') $$;

create table public.works (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9\-]+$' and char_length(slug) between 2 and 80),
  kind          public.work_kind not null,
  title         text not null check (char_length(title) between 1 and 200),
  subtitle      text,
  summary       text,
  cover_url     text,
  accent_color  text check (accent_color is null or accent_color ~ '^#[0-9a-fA-F]{6}$'),
  language      text not null default 'ar' check (language in ('ar', 'fr', 'en')),
  keywords      text[] not null default '{}',
  status        public.content_status not null default 'draft' check (status in ('draft', 'published', 'archived')),
  is_featured   boolean not null default false,
  is_serialized boolean not null default false,
  seo_title     text,
  seo_description text,
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  search_vector tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(subtitle, '') || ' ' || coalesce(summary, '') || ' ' || public.immutable_join(keywords))
  ) stored
);
create index works_status_idx   on public.works (status, published_at desc);
create index works_kind_idx     on public.works (kind);
create index works_featured_idx on public.works (is_featured) where is_featured;
create index works_search_idx   on public.works using gin (search_vector);

create table public.chapters (
  id            uuid primary key default gen_random_uuid(),
  work_id       uuid not null references public.works (id) on delete cascade,
  number        integer not null check (number > 0),
  slug          text not null check (slug ~ '^[a-z0-9\-]+$'),
  title         text not null check (char_length(title) between 1 and 200),
  body          text not null default '',
  teaser        text,                       -- public teaser shown before publication
  author_note   text,
  atmosphere_url text,                      -- optional chapter artwork
  audio_url     text,                       -- optional, manual-play background audio
  status        public.content_status not null default 'draft',
  scheduled_at  timestamptz,
  published_at  timestamptz,
  reading_minutes integer not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (work_id, number),
  unique (work_id, slug),
  check (status <> 'scheduled' or scheduled_at is not null)
);
create index chapters_work_idx      on public.chapters (work_id, number);
create index chapters_due_idx       on public.chapters (scheduled_at) where status = 'scheduled';
create index chapters_published_idx on public.chapters (published_at desc) where status = 'published';

create table public.poems (
  id         uuid primary key default gen_random_uuid(),
  work_id    uuid not null references public.works (id) on delete cascade,
  position   integer not null check (position > 0),
  slug       text not null check (slug ~ '^[a-z0-9\-]+$'),
  title      text not null,
  body       text not null,
  status     public.content_status not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (work_id, position),
  unique (work_id, slug)
);
create index poems_work_idx on public.poems (work_id, position);

create table public.quotes (
  id        uuid primary key default gen_random_uuid(),
  text      text not null check (char_length(text) between 3 and 600),
  work_id   uuid references public.works (id) on delete set null,
  source_note text,
  show_on   date unique,                    -- pinned day; otherwise rotated deterministically
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Worldbuilding (characters, locations, timeline, quotes, notes) with spoiler gating.
create table public.lore_entries (
  id          uuid primary key default gen_random_uuid(),
  work_id     uuid not null references public.works (id) on delete cascade,
  kind        public.lore_kind not null,
  title       text not null,
  body        text,
  image_url   text,
  event_label text,                          -- timeline position label for 'event'
  position    integer not null default 0,
  reveal_after_chapter integer not null default 0 check (reveal_after_chapter >= 0),
  status      public.content_status not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index lore_work_idx on public.lore_entries (work_id, kind, position);

-- ---------- reader state ----------
create table public.favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_id uuid not null references public.works (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, work_id)
);

create table public.follows (
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_id uuid not null references public.works (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, work_id)
);
create index follows_work_idx on public.follows (work_id);

create table public.reading_progress (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  work_id    uuid not null references public.works (id) on delete cascade,
  progress   numeric(5,4) not null default 0 check (progress between 0 and 1),
  completed  boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, chapter_id)
);
create index reading_progress_recent_idx on public.reading_progress (user_id, updated_at desc);

create table public.bookmarks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  position   numeric(5,4) not null default 0 check (position between 0 and 1),
  note       text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index bookmarks_user_idx on public.bookmarks (user_id, created_at desc);

-- Anonymous, aggregate-only reading statistics (no personal data).
create table public.chapter_stats (
  chapter_id  uuid primary key references public.chapters (id) on delete cascade,
  views       bigint not null default 0,
  completions bigint not null default 0
);

-- ---------- community ----------
create table public.comments (
  id         uuid primary key default gen_random_uuid(),
  chapter_id uuid references public.chapters (id) on delete cascade,
  work_id    uuid not null references public.works (id) on delete cascade,
  parent_id  uuid references public.comments (id) on delete cascade,
  reply_to_user_id uuid references public.profiles (id) on delete set null, -- who is being answered (threads are 2 levels deep)
  user_id    uuid references public.profiles (id) on delete set null,
  body       text not null check (char_length(body) between 1 and 2000),
  status     public.comment_status not null default 'pending',
  is_spoiler boolean not null default false,
  is_featured boolean not null default false,
  is_author_reply boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index comments_chapter_idx on public.comments (chapter_id, created_at) where status = 'approved';
create index comments_work_idx    on public.comments (work_id, created_at desc);
create index comments_parent_idx  on public.comments (parent_id);
create index comments_user_idx    on public.comments (user_id);
create index comments_pending_idx on public.comments (created_at) where status = 'pending';

create table public.reactions (
  comment_id uuid not null references public.comments (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       public.reaction_kind not null default 'like',
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  comment_id  uuid not null references public.comments (id) on delete cascade,
  reporter_id uuid references public.profiles (id) on delete set null,
  reason      text not null check (char_length(reason) between 3 and 500),
  status      public.report_status not null default 'open',
  created_at  timestamptz not null default now(),
  unique (comment_id, reporter_id)
);
create index reports_open_idx on public.reports (created_at) where status = 'open';

create table public.polls (
  id         uuid primary key default gen_random_uuid(),
  work_id    uuid not null references public.works (id) on delete cascade,
  chapter_id uuid references public.chapters (id) on delete cascade,
  kind       public.poll_kind not null default 'poll',
  question   text not null check (char_length(question) between 3 and 300),
  closes_at  timestamptz,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
create index polls_work_idx on public.polls (work_id);

create table public.poll_options (
  id       uuid primary key default gen_random_uuid(),
  poll_id  uuid not null references public.polls (id) on delete cascade,
  label    text not null check (char_length(label) between 1 and 200),
  position integer not null default 0
);
create index poll_options_poll_idx on public.poll_options (poll_id, position);

create table public.poll_votes (
  poll_id   uuid not null references public.polls (id) on delete cascade,
  option_id uuid not null references public.poll_options (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);
create index poll_votes_option_idx on public.poll_votes (option_id);

-- Free-text reader predictions (moderated like comments).
create table public.predictions (
  id         uuid primary key default gen_random_uuid(),
  work_id    uuid not null references public.works (id) on delete cascade,
  chapter_id uuid references public.chapters (id) on delete cascade,
  user_id    uuid references public.profiles (id) on delete set null,
  body       text not null check (char_length(body) between 3 and 600),
  status     public.comment_status not null default 'pending',
  created_at timestamptz not null default now()
);
create index predictions_work_idx on public.predictions (work_id, created_at desc);

-- ---------- notifications & badges ----------
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       public.notif_kind not null,
  title      text not null,
  body       text,
  link       text check (link is null or link ~ '^/'),
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.badges (
  slug        text primary key check (slug ~ '^[a-z0-9\-]+$'),
  name_ar     text not null,
  description_ar text not null,
  sort_order  integer not null default 0
);

create table public.user_badges (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  badge_slug text not null references public.badges (slug) on delete cascade,
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge_slug)
);

-- ---------- audit ----------
create table public.audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  action     text not null,
  entity     text not null,
  entity_id  text,
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_recent_idx on public.audit_log (created_at desc);
