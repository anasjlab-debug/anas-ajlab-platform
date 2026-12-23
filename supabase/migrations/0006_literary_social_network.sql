-- =====================================================================
-- Anas Ajlab Literary Platform — 0006 literary social network
-- Additive migration only. Existing literary, reader and moderation data is preserved.
-- =====================================================================

create function public.profile_text_array_valid(p_values text[], p_limit integer, p_item_limit integer) returns boolean
language sql immutable set search_path = '' as $$
  select p_values is not null
     and cardinality(p_values) <= p_limit
     and not exists (
       select 1 from unnest(p_values) as item(value)
        where item.value is null
           or char_length(btrim(item.value)) < 1
           or char_length(item.value) > p_item_limit
     );
$$;
revoke all on function public.profile_text_array_valid(text[], integer, integer) from public, anon, authenticated;
grant execute on function public.profile_text_array_valid(text[], integer, integer) to authenticated;

alter table public.profiles
  add column if not exists favorite_genres text[] not null default '{}',
  add column if not exists reading_interests text[] not null default '{}',
  add column if not exists favorite_books text[] not null default '{}';
alter table public.profiles
  add constraint profiles_favorite_genres_valid check (public.profile_text_array_valid(favorite_genres, 20, 80)),
  add constraint profiles_reading_interests_valid check (public.profile_text_array_valid(reading_interests, 20, 160)),
  add constraint profiles_favorite_books_valid check (public.profile_text_array_valid(favorite_books, 30, 200));

create table if not exists public.reader_follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  following_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table if not exists public.reader_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'thought'
    check (kind in ('thought', 'experience', 'recommendation', 'question', 'review', 'quotation', 'discussion')),
  body text not null check (char_length(btrim(body)) between 1 and 3000),
  image_url text check (image_url is null or char_length(image_url) <= 500),
  work_id uuid references public.works (id) on delete set null,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_post_likes (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.community_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  parent_id uuid references public.community_post_comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1500),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.literary_clubs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9\-]+$'),
  name text not null check (char_length(name) between 2 and 100),
  description text check (description is null or char_length(description) <= 1000),
  cover_url text,
  work_id uuid references public.works (id) on delete set null,
  is_private boolean not null default false,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.club_memberships (
  club_id uuid not null references public.literary_clubs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'moderator')),
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

create table if not exists public.reading_challenges (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9\-]+$'),
  title text not null check (char_length(title) between 2 and 120),
  description text not null check (char_length(description) between 1 and 1000),
  target_count integer not null default 1 check (target_count between 1 and 365),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.challenge_participants (
  challenge_id uuid not null references public.reading_challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  progress integer not null default 0 check (progress between 0 and 365),
  completed_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

create table if not exists public.social_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  post_id uuid references public.community_posts (id) on delete set null,
  user_id uuid references public.profiles (id) on delete set null,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  check (post_id is null or user_id is null)
);

create index if not exists community_posts_feed_idx on public.community_posts (is_hidden, created_at desc);
create index if not exists community_posts_user_idx on public.community_posts (user_id, created_at desc);
create index if not exists post_comments_post_idx on public.community_post_comments (post_id, created_at);
create index if not exists reader_following_idx on public.reader_follows (following_id);
create index if not exists reader_blocks_blocked_idx on public.reader_blocks (blocked_id);
create index if not exists club_membership_user_idx on public.club_memberships (user_id);
create index if not exists challenge_active_idx on public.reading_challenges (is_active, ends_at);
create unique index if not exists social_reports_post_once on public.social_reports (reporter_id, post_id) where post_id is not null;
create unique index if not exists social_reports_user_once on public.social_reports (reporter_id, user_id) where user_id is not null;

create function public.reader_pair_blocked(p_reader uuid, p_target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is distinct from p_reader or p_reader is null or p_target is null then false
    else exists (
      select 1 from public.reader_blocks b
       where (b.blocker_id = p_reader and b.blocked_id = p_target)
          or (b.blocker_id = p_target and b.blocked_id = p_reader)
    )
  end;
$$;
revoke all on function public.reader_pair_blocked(uuid, uuid) from public;
grant execute on function public.reader_pair_blocked(uuid, uuid) to anon, authenticated;

create view public.community_post_like_counts as
  select l.post_id, count(*)::integer as total
    from public.community_post_likes l
    join public.community_posts p on p.id = l.post_id
   where not p.is_hidden
     and not public.reader_pair_blocked(auth.uid(), p.user_id)
   group by l.post_id;
revoke all on public.community_post_like_counts from public;
grant select on public.community_post_like_counts to anon, authenticated;

create function public.community_user_allowed(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() = p_user
     and exists (
       select 1 from public.profile_private p
        where p.user_id = p_user and not p.is_banned
     );
$$;
revoke all on function public.community_user_allowed(uuid) from public;
grant execute on function public.community_user_allowed(uuid) to anon, authenticated;

create function public.can_read_club(p_club uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.literary_clubs c
     where c.id = p_club
       and (
         not c.is_private
         or c.created_by = auth.uid()
         or public.is_admin()
         or exists (
           select 1 from public.club_memberships m
            where m.club_id = c.id and m.user_id = auth.uid()
         )
       )
  );
$$;
revoke all on function public.can_read_club(uuid) from public;
grant execute on function public.can_read_club(uuid) to anon, authenticated;

create function public.update_reader_profile_social(
  p_display_name text,
  p_username text,
  p_bio text,
  p_real_name text,
  p_favorite_genres text[],
  p_reading_interests text[],
  p_favorite_books text[]
) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'authentication required'; end if;
  if char_length(btrim(coalesce(p_display_name, ''))) not between 2 and 40
     or p_username is null
     or p_username !~ U&'^[A-Za-z0-9_.\0600-\06FF-]{3,30}$'
     or char_length(coalesce(p_bio, '')) > 500
     or char_length(coalesce(p_real_name, '')) > 80
     or not public.profile_text_array_valid(p_favorite_genres, 20, 80)
     or not public.profile_text_array_valid(p_reading_interests, 20, 160)
     or not public.profile_text_array_valid(p_favorite_books, 30, 200) then
    raise exception 'invalid profile';
  end if;

  update public.profiles
     set display_name = btrim(p_display_name),
         username = p_username,
         bio = nullif(btrim(coalesce(p_bio, '')), ''),
         favorite_genres = p_favorite_genres,
         reading_interests = p_reading_interests,
         favorite_books = p_favorite_books
   where id = v_user;
  if not found then raise exception 'profile not found'; end if;

  update public.profile_private set real_name = nullif(btrim(coalesce(p_real_name, '')), '') where user_id = v_user;
  if not found then raise exception 'private profile not found'; end if;
end $$;
revoke all on function public.update_reader_profile_social(text, text, text, text, text[], text[], text[]) from public, anon;
grant execute on function public.update_reader_profile_social(text, text, text, text, text[], text[], text[]) to authenticated;

alter table public.community_posts add column if not exists search_vector tsvector
  generated always as (to_tsvector('simple', coalesce(body, ''))) stored;
create index if not exists community_posts_search_idx on public.community_posts using gin (search_vector);

alter table public.reader_follows enable row level security;
alter table public.reader_blocks enable row level security;
alter table public.community_posts enable row level security;
alter table public.community_post_likes enable row level security;
alter table public.community_post_comments enable row level security;
alter table public.literary_clubs enable row level security;
alter table public.club_memberships enable row level security;
alter table public.reading_challenges enable row level security;
alter table public.challenge_participants enable row level security;
alter table public.social_reports enable row level security;

grant select on public.reader_follows to anon, authenticated;
grant insert, delete on public.reader_follows to authenticated;
grant update (favorite_genres, reading_interests, favorite_books) on public.profiles to authenticated;

grant select, insert, delete on public.reader_blocks to authenticated;

grant select on public.community_posts to anon, authenticated;
grant insert, update, delete on public.community_posts to authenticated;

grant select, insert, delete on public.community_post_likes to authenticated;

grant select on public.community_post_comments to anon, authenticated;
grant insert, update, delete on public.community_post_comments to authenticated;

grant select on public.literary_clubs to anon, authenticated;
grant insert, update on public.literary_clubs to authenticated;

grant select on public.club_memberships to anon, authenticated;
grant insert, delete on public.club_memberships to authenticated;

grant select on public.reading_challenges to anon, authenticated;

grant select, insert, update, delete on public.challenge_participants to authenticated;

grant insert on public.social_reports to authenticated;
grant select, update on public.social_reports to authenticated;

create policy reader_follows_read on public.reader_follows for select to anon, authenticated using (true);
create policy reader_follows_write on public.reader_follows for insert to authenticated with check (follower_id = auth.uid());
create policy reader_follows_delete on public.reader_follows for delete to authenticated using (follower_id = auth.uid());

create policy reader_blocks_own on public.reader_blocks for all to authenticated
  using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

create policy community_posts_read on public.community_posts for select to anon, authenticated
  using (
    (not is_hidden and not public.reader_pair_blocked(auth.uid(), community_posts.user_id))
    or user_id = auth.uid()
    or public.is_admin()
  );
create policy community_posts_insert on public.community_posts for insert to authenticated
  with check (user_id = auth.uid() and public.community_user_allowed(user_id));
create policy community_posts_update on public.community_posts for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
create policy community_posts_delete on public.community_posts for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy post_likes_read on public.community_post_likes for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy post_likes_insert on public.community_post_likes for insert to authenticated
  with check (user_id = auth.uid());
create policy post_likes_delete on public.community_post_likes for delete to authenticated
  using (user_id = auth.uid());

create policy post_comments_read on public.community_post_comments for select to anon, authenticated
  using (
    (
      not is_hidden
      and not public.reader_pair_blocked(auth.uid(), community_post_comments.user_id)
      and exists (
        select 1 from public.community_posts p
         where p.id = community_post_comments.post_id
           and not p.is_hidden
           and not public.reader_pair_blocked(auth.uid(), p.user_id)
      )
    )
    or user_id = auth.uid()
    or public.is_admin()
  );
create policy post_comments_insert on public.community_post_comments for insert to authenticated
  with check (user_id = auth.uid() and public.community_user_allowed(user_id));
create policy post_comments_update on public.community_post_comments for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
create policy post_comments_delete on public.community_post_comments for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy clubs_read on public.literary_clubs for select to anon, authenticated
  using (public.can_read_club(id));
create policy clubs_create on public.literary_clubs for insert to authenticated
  with check (created_by = auth.uid() and public.community_user_allowed(created_by));
create policy clubs_update on public.literary_clubs for update to authenticated
  using (public.is_admin() or created_by = auth.uid() or exists (
    select 1 from public.club_memberships m
     where m.club_id = literary_clubs.id and m.user_id = auth.uid() and m.role = 'moderator'
  ))
  with check (public.is_admin() or created_by = auth.uid() or exists (
    select 1 from public.club_memberships m
     where m.club_id = literary_clubs.id and m.user_id = auth.uid() and m.role = 'moderator'
  ));

create policy club_memberships_read on public.club_memberships for select to anon, authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or public.can_read_club(club_id)
  );
create policy club_memberships_join on public.club_memberships for insert to authenticated
  with check (
    user_id = auth.uid()
    and role = 'member'
    and public.community_user_allowed(user_id)
    and exists (
      select 1 from public.literary_clubs c
         where c.id = club_id and (not c.is_private or c.created_by = auth.uid() or public.is_admin())
    )
  );
create policy club_memberships_leave on public.club_memberships for delete to authenticated
  using (user_id = auth.uid());

create policy challenges_read on public.reading_challenges for select to anon, authenticated using (true);
create policy challenge_participation_read on public.challenge_participants for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy challenge_participation_join on public.challenge_participants for insert to authenticated
  with check (user_id = auth.uid() and public.community_user_allowed(user_id));
create policy challenge_participation_update on public.challenge_participants for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.community_user_allowed(user_id));
create policy challenge_participation_leave on public.challenge_participants for delete to authenticated
  using (user_id = auth.uid());

create policy social_reports_insert on public.social_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and status = 'open'
    and ((post_id is not null) <> (user_id is not null))
  );
create policy social_reports_own_read on public.social_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());
create policy social_reports_admin_update on public.social_reports for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create function public.validate_community_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id and not public.is_admin() then
      raise exception 'post owner is immutable';
    end if;
    if new.is_hidden is distinct from old.is_hidden and not public.is_admin() then
      raise exception 'only moderators can change post visibility';
    end if;
  end if;
  if new.work_id is not null and not exists (
    select 1 from public.works w where w.id = new.work_id and w.status in ('published', 'archived')
  ) then
    raise exception 'community post work is not public';
  end if;
  return new;
end $$;
revoke all on function public.validate_community_post() from public, anon, authenticated;
create trigger trg_community_posts_validate before insert or update on public.community_posts
  for each row execute function public.validate_community_post();

create function public.validate_community_post_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_parent_post uuid;
  v_parent_parent uuid;
begin
  if tg_op = 'UPDATE' then
    if not public.is_admin() and (
      new.user_id is distinct from old.user_id
      or new.post_id is distinct from old.post_id
      or new.parent_id is distinct from old.parent_id
      or new.is_hidden is distinct from old.is_hidden
    ) then
      raise exception 'comment identity and visibility are immutable';
    end if;
    return new;
  end if;

  if auth.uid() is null or new.user_id <> auth.uid() then
    raise exception 'comment owner must match the authenticated user';
  end if;
  if not public.community_user_allowed(auth.uid()) then
    raise exception 'account is restricted from community participation';
  end if;

  select p.user_id into v_owner
    from public.community_posts p
   where p.id = new.post_id and not p.is_hidden;
  if not found then raise exception 'post is unavailable'; end if;

  if exists (
    select 1 from public.reader_blocks b
     where (b.blocker_id = auth.uid() and b.blocked_id = v_owner)
        or (b.blocker_id = v_owner and b.blocked_id = auth.uid())
  ) then raise exception 'interaction is blocked'; end if;

  if new.parent_id is not null then
    select c.post_id, c.parent_id into v_parent_post, v_parent_parent
      from public.community_post_comments c
     where c.id = new.parent_id and not c.is_hidden;
    if not found or v_parent_post <> new.post_id or v_parent_parent is not null then
      raise exception 'reply must target a visible top-level comment on the same post';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.validate_community_post_comment() from public, anon, authenticated;
create trigger trg_community_post_comments_validate before insert or update on public.community_post_comments
  for each row execute function public.validate_community_post_comment();

create function public.validate_reader_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or new.follower_id <> auth.uid() then
    raise exception 'follower must match the authenticated user';
  end if;
  if not public.community_user_allowed(auth.uid()) then
    raise exception 'account is restricted from community participation';
  end if;
  if exists (
    select 1 from public.reader_blocks b
     where (b.blocker_id = new.follower_id and b.blocked_id = new.following_id)
        or (b.blocker_id = new.following_id and b.blocked_id = new.follower_id)
  ) then raise exception 'following is blocked'; end if;
  return new;
end $$;
revoke all on function public.validate_reader_follow() from public, anon, authenticated;
create trigger trg_reader_follows_validate before insert on public.reader_follows
  for each row execute function public.validate_reader_follow();

create function public.validate_community_post_like() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  if auth.uid() is null or new.user_id <> auth.uid() then
    raise exception 'like owner must match the authenticated user';
  end if;
  if not public.community_user_allowed(auth.uid()) then
    raise exception 'account is restricted from community participation';
  end if;
  select p.user_id into v_owner from public.community_posts p where p.id = new.post_id and not p.is_hidden;
  if not found then raise exception 'post is unavailable'; end if;
  if exists (
    select 1 from public.reader_blocks b
     where (b.blocker_id = auth.uid() and b.blocked_id = v_owner)
        or (b.blocker_id = v_owner and b.blocked_id = auth.uid())
  ) then raise exception 'interaction is blocked'; end if;
  return new;
end $$;
revoke all on function public.validate_community_post_like() from public, anon, authenticated;
create trigger trg_community_post_likes_validate before insert on public.community_post_likes
  for each row execute function public.validate_community_post_like();

create function public.validate_social_report() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or new.reporter_id <> auth.uid() then
    raise exception 'reporter must match the authenticated user';
  end if;
  if (new.post_id is null) = (new.user_id is null) or new.status <> 'open' then
    raise exception 'report must target exactly one item and start open';
  end if;
  if not public.community_user_allowed(auth.uid()) then
    raise exception 'account is restricted from community participation';
  end if;
  if new.user_id = auth.uid() then raise exception 'cannot report yourself'; end if;
  return new;
end $$;
revoke all on function public.validate_social_report() from public, anon, authenticated;
create trigger trg_social_reports_validate before insert on public.social_reports
  for each row execute function public.validate_social_report();

create function public.validate_challenge_participation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_target integer;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_is_active boolean;
begin
  if auth.uid() is null or new.user_id <> auth.uid() then
    raise exception 'challenge participant must match the authenticated user';
  end if;
  if not public.community_user_allowed(auth.uid()) then
    raise exception 'account is restricted from community participation';
  end if;

  select target_count, starts_at, ends_at, is_active
    into v_target, v_starts_at, v_ends_at, v_is_active
    from public.reading_challenges
   where id = new.challenge_id;
  if not found or not v_is_active or v_starts_at > now()
     or (v_ends_at is not null and v_ends_at < now()) then
    raise exception 'challenge is not active';
  end if;
  if new.progress > v_target then
    raise exception 'challenge progress exceeds its target';
  end if;
  if new.progress = v_target then
    if tg_op = 'UPDATE' then
      new.completed_at := coalesce(old.completed_at, now());
    else
      new.completed_at := now();
    end if;
  else
    new.completed_at := null;
  end if;
  return new;
end $$;
revoke all on function public.validate_challenge_participation() from public, anon, authenticated;
create trigger trg_challenge_participants_validate
  before insert or update on public.challenge_participants
  for each row execute function public.validate_challenge_participation();

create function public.notify_community_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  if new.follower_id = new.following_id then return new; end if;
  select display_name into v_name from public.profiles where id = new.follower_id;
  perform public.push_notification(
    new.following_id, 'badge', 'متابع جديد', coalesce(v_name, 'قارئ جديد') || ' بدأ بمتابعتك.',
    '/readers/' || (select username from public.profiles where id = new.follower_id)
  );
  return new;
end $$;
revoke all on function public.notify_community_follow() from public, anon, authenticated;
create trigger trg_reader_follow_notify after insert on public.reader_follows
  for each row execute function public.notify_community_follow();

create function public.notify_community_post_like() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  select user_id into v_owner from public.community_posts where id = new.post_id and not is_hidden;
  if v_owner is not null and v_owner <> new.user_id then
    perform public.push_notification(
      v_owner, 'reaction', 'إعجاب بمنشورك', 'أعجب قارئ بأحد منشوراتك.',
      '/circle#post-' || new.post_id
    );
  end if;
  return new;
end $$;
revoke all on function public.notify_community_post_like() from public, anon, authenticated;
create trigger trg_community_post_like_notify after insert on public.community_post_likes
  for each row execute function public.notify_community_post_like();

create function public.notify_community_post_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  select user_id into v_owner from public.community_posts where id = new.post_id and not is_hidden;
  if v_owner is not null and v_owner <> new.user_id then
    perform public.push_notification(
      v_owner, 'reply', 'تعليق على منشورك', left(new.body, 160),
      '/circle#post-' || new.post_id
    );
  end if;
  return new;
end $$;
revoke all on function public.notify_community_post_comment() from public, anon, authenticated;
create trigger trg_community_post_comment_notify after insert on public.community_post_comments
  for each row execute function public.notify_community_post_comment();

create trigger trg_community_posts_touch before update on public.community_posts
  for each row execute function public.touch_updated_at();
create trigger trg_post_comments_touch before update on public.community_post_comments
  for each row execute function public.touch_updated_at();
