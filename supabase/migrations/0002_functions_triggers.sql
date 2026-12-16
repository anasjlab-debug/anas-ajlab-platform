-- =====================================================================
-- 0002 — functions, triggers, scheduling
-- =====================================================================

-- ---------- helpers ----------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create function public.notif_enabled(p_user uuid, p_kind public.notif_kind) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (notification_prefs ->> p_kind::text)::boolean from public.profile_private where user_id = p_user), true);
$$;

-- Insert a notification honouring the reader's preferences.
create function public.push_notification(p_user uuid, p_kind public.notif_kind, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is not null and public.notif_enabled(p_user, p_kind) then
    insert into public.notifications (user_id, kind, title, body, link) values (p_user, p_kind, p_title, p_body, p_link);
  end if;
end $$;

-- updated_at triggers
create trigger trg_touch before update on public.profiles       for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.profile_private for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.works          for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.chapters       for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.poems          for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.lore_entries   for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.comments       for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.site_settings  for each row execute function public.touch_updated_at();
create trigger trg_touch before update on public.author_profile for each row execute function public.touch_updated_at();

-- ---------- new account -> profile ----------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_username text := nullif(btrim(new.raw_user_meta_data ->> 'username'), '');
  v_display  text := nullif(btrim(new.raw_user_meta_data ->> 'display_name'), '');
begin
  if v_username is null
     or v_username !~ '^[A-Za-z0-9_.\-\u0600-\u06FF]{3,30}$'
     or exists (select 1 from public.profiles where lower(username) = lower(v_username)) then
    v_username := 'reader_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  end if;
  v_display := left(coalesce(v_display, v_username), 40);
  if char_length(v_display) < 2 then v_display := v_username; end if;
  insert into public.profiles (id, username, display_name) values (new.id, v_username, v_display);
  insert into public.profile_private (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Nobody may rewrite identity keys; only admins may change the ban flag.
create function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id is distinct from old.id then raise exception 'profile id is immutable'; end if;
  return new;
end $$;
create trigger trg_guard_profile before update on public.profiles
  for each row execute function public.guard_profile_update();

create function public.guard_private_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id then raise exception 'user id is immutable'; end if;
  if new.is_banned is distinct from old.is_banned and not public.is_admin() then
    raise exception 'not allowed to change ban status';
  end if;
  return new;
end $$;
create trigger trg_guard_private before update on public.profile_private
  for each row execute function public.guard_private_update();

-- Account deletion hygiene: remove what can be removed, anonymise threads.
create function public.scrub_deleted_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.predictions where user_id = old.id;
  delete from public.comments c where c.user_id = old.id
    and not exists (select 1 from public.comments r where r.parent_id = c.id);
  update public.comments set body = '[تعليق محذوف]', is_spoiler = false
    where user_id = old.id;
  return old;
end $$;
create trigger trg_scrub_profile before delete on public.profiles
  for each row execute function public.scrub_deleted_profile();

-- ---------- publishing helpers ----------
create function public.set_published_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;
create trigger trg_pubat before insert or update on public.works        for each row execute function public.set_published_at();
create trigger trg_pubat before insert or update on public.poems        for each row execute function public.set_published_at();

create function public.chapter_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- ~180 Arabic words per minute
  new.reading_minutes := greatest(1, ceil(coalesce(array_length(regexp_split_to_array(btrim(new.body), '\s+'), 1), 0) / 180.0)::int);
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;
create trigger trg_chapter_before before insert or update on public.chapters
  for each row execute function public.chapter_before_write();

create function public.chapter_after_publish() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_work record; r record;
begin
  insert into public.chapter_stats (chapter_id) values (new.id) on conflict do nothing;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    select slug, title into v_work from public.works where id = new.work_id;
    for r in select user_id from public.follows where work_id = new.work_id loop
      perform public.push_notification(
        r.user_id, 'new_chapter',
        'فصل جديد: ' || v_work.title,
        new.title,
        '/works/' || v_work.slug || '/chapters/' || new.number
      );
    end loop;
  end if;
  return new;
end $$;
create trigger trg_chapter_after after insert or update of status on public.chapters
  for each row execute function public.chapter_after_publish();

-- Reliable server-side scheduling: flips due chapters to "published".
-- Runs from pg_cron (every minute) and from the /api/cron/publish route as a fallback.
create function public.publish_due_chapters() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with due as (
    update public.chapters
       set status = 'published', published_at = coalesce(scheduled_at, now())
     where status = 'scheduled' and scheduled_at <= now()
    returning 1
  ) select count(*) into n from due;
  return n;
end $$;
revoke all on function public.publish_due_chapters() from public, anon, authenticated;

do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('publish-due-chapters', '* * * * *', 'select public.publish_due_chapters()');
  else
    raise notice 'pg_cron not available: use the /api/cron/publish fallback (see docs/DEPLOYMENT.md)';
  end if;
exception when others then
  raise notice 'pg_cron setup skipped: %', sqlerrm;
end $cron$;

-- ---------- reading statistics (anonymous aggregates) ----------
create function public.chapter_is_visible(p_chapter uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chapters
     where id = p_chapter
       and (status in ('published', 'archived') or (status = 'scheduled' and scheduled_at <= now()))
  );
$$;

create function public.record_chapter_view(p_chapter uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.chapter_is_visible(p_chapter) then return; end if;
  insert into public.chapter_stats (chapter_id, views) values (p_chapter, 1)
  on conflict (chapter_id) do update set views = public.chapter_stats.views + 1;
end $$;
grant execute on function public.record_chapter_view(uuid) to anon, authenticated;

-- Completion counts only on the false -> true transition of a reader's own progress.
create function public.progress_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pub timestamptz;
begin
  if new.completed and (tg_op = 'INSERT' or not old.completed) then
    update public.chapter_stats set completions = completions + 1 where chapter_id = new.chapter_id;
    perform public.check_badges(new.user_id);
    select published_at into v_pub from public.chapters where id = new.chapter_id;
    if v_pub is not null and now() - v_pub <= interval '24 hours' then
      perform public.award_badge(new.user_id, 'early-reader');
    end if;
  end if;
  return new;
end $$;
create trigger trg_progress_after after insert or update on public.reading_progress
  for each row execute function public.progress_after_write();

create function public.progress_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.chapter_is_visible(new.chapter_id) then raise exception 'chapter not available'; end if;
  select work_id into new.work_id from public.chapters where id = new.chapter_id;
  if tg_op = 'UPDATE' and old.completed then new.completed := true; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_progress_before before insert or update on public.reading_progress
  for each row execute function public.progress_before_write();

-- ---------- badges ----------
insert into public.badges (slug, name_ar, description_ar, sort_order) values
  ('first-chapter',   'البداية',        'أنهيت قراءة أول فصل لك', 1),
  ('devoted-reader',  'قارئ مواظب',     'أنهيت قراءة عشرة فصول', 2),
  ('faithful-reader', 'قارئ وفيّ',      'أنهيت قراءة خمسين فصلاً', 3),
  ('early-reader',    'القارئ الأول',   'قرأت فصلاً خلال يوم من نشره', 4),
  ('first-voice',     'الصوت الأول',    'نُشر لك أول تعليق في حلقة القرّاء', 5),
  ('circle-regular',  'من أهل الحلقة',  'نُشر لك عشرة تعليقات في حلقة القرّاء', 6),
  ('collector',       'صاحب مكتبة',     'أضفت خمسة أعمال إلى مفضلتك', 7);

create function public.award_badge(p_user uuid, p_slug text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  insert into public.user_badges (user_id, badge_slug) values (p_user, p_slug) on conflict do nothing;
  if found then
    select name_ar into v_name from public.badges where slug = p_slug;
    perform public.push_notification(p_user, 'badge', 'وسام جديد: ' || v_name, null, '/account');
  end if;
end $$;
revoke all on function public.award_badge(uuid, text) from public, anon, authenticated;

create function public.check_badges(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_done int; v_comments int; v_favs int;
begin
  select count(*) into v_done from public.reading_progress where user_id = p_user and completed;
  select count(*) into v_comments from public.comments where user_id = p_user and status = 'approved';
  select count(*) into v_favs from public.favorites where user_id = p_user;
  if v_done >= 1  then perform public.award_badge(p_user, 'first-chapter'); end if;
  if v_done >= 10 then perform public.award_badge(p_user, 'devoted-reader'); end if;
  if v_done >= 50 then perform public.award_badge(p_user, 'faithful-reader'); end if;
  if v_comments >= 1  then perform public.award_badge(p_user, 'first-voice'); end if;
  if v_comments >= 10 then perform public.award_badge(p_user, 'circle-regular'); end if;
  if v_favs >= 5 then perform public.award_badge(p_user, 'collector'); end if;
end $$;
revoke all on function public.check_badges(uuid) from public, anon, authenticated;

create function public.favorites_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform public.check_badges(new.user_id); return new; end $$;
create trigger trg_fav_badges after insert on public.favorites
  for each row execute function public.favorites_after_insert();

-- ---------- comments: moderation, anti-spam, threading ----------
create function public.comments_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_admin boolean := public.is_admin();
  v_moderate boolean;
  v_parent record;
  v_recent int;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  new.user_id := auth.uid();

  if exists (select 1 from public.profile_private where user_id = new.user_id and is_banned) then
    raise exception 'account restricted';
  end if;

  -- DB-level throttling (independent of app-level rate limiting)
  if not v_admin then
    select count(*) into v_recent from public.comments
     where user_id = new.user_id and created_at > now() - interval '10 minutes';
    if v_recent >= 8 then raise exception 'too many comments, please slow down'; end if;
    select count(*) into v_recent from public.comments
     where user_id = new.user_id and body = new.body and created_at > now() - interval '1 day';
    if v_recent >= 1 then raise exception 'duplicate comment'; end if;
  end if;

  -- Threading: max two levels (replies to replies attach to the root comment)
  if new.parent_id is not null then
    select id, parent_id, chapter_id, work_id into v_parent from public.comments where id = new.parent_id;
    if v_parent.id is null then raise exception 'parent comment not found'; end if;
    select user_id into new.reply_to_user_id from public.comments where id = new.parent_id;
    if v_parent.parent_id is not null then new.parent_id := v_parent.parent_id; end if;
    new.chapter_id := v_parent.chapter_id;
    new.work_id := v_parent.work_id;
  elsif new.chapter_id is not null then
    select work_id into new.work_id from public.chapters where id = new.chapter_id;
  end if;
  if new.work_id is null then raise exception 'comment must belong to a work'; end if;

  select comments_require_moderation into v_moderate from public.site_settings where id = 1;
  if v_admin then
    new.status := 'approved';
    new.is_author_reply := new.parent_id is not null;
  else
    new.status := case when v_moderate then 'pending'::public.comment_status else 'approved'::public.comment_status end;
    new.is_author_reply := false;
    new.is_featured := false;
  end if;
  return new;
end $$;
create trigger trg_comments_before_insert before insert on public.comments
  for each row execute function public.comments_before_insert();

create function public.comments_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_moderate boolean;
begin
  -- No JWT subject = internal operation (e.g. FK ON DELETE SET NULL); anon has no UPDATE grant at all.
  if auth.uid() is null or public.is_admin() then return new; end if;
  if new.user_id is distinct from old.user_id or new.chapter_id is distinct from old.chapter_id
     or new.work_id is distinct from old.work_id or new.parent_id is distinct from old.parent_id
     or new.status is distinct from old.status or new.is_featured is distinct from old.is_featured
     or new.is_author_reply is distinct from old.is_author_reply then
    raise exception 'only the body and spoiler flag may be edited';
  end if;
  if new.body is distinct from old.body then
    select comments_require_moderation into v_moderate from public.site_settings where id = 1;
    if v_moderate then new.status := 'pending'; end if;
  end if;
  return new;
end $$;
create trigger trg_comments_before_update before update on public.comments
  for each row execute function public.comments_before_update();

-- Notify only once a comment is publicly visible (never leak pending text).
create function public.comments_after_visible() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_parent_user uuid; v_slug text; v_number int; v_link text; v_name text;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    if new.user_id is not null then perform public.check_badges(new.user_id); end if;
    if new.parent_id is not null then
      v_parent_user := new.reply_to_user_id;
      select slug into v_slug from public.works where id = new.work_id;
      select number into v_number from public.chapters where id = new.chapter_id;
      v_link := '/works/' || v_slug || case when v_number is not null then '/chapters/' || v_number else '' end || '#comment-' || new.id;
      select display_name into v_name from public.profiles where id = new.user_id;
      if v_parent_user is not null and v_parent_user is distinct from new.user_id then
        perform public.push_notification(
          v_parent_user,
          case when new.is_author_reply then 'author_reply'::public.notif_kind else 'reply'::public.notif_kind end,
          case when new.is_author_reply then 'ردّ الكاتب على تعليقك' else coalesce(v_name, 'قارئ') || ' ردّ على تعليقك' end,
          left(new.body, 140), v_link);
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger trg_comments_after after insert or update of status on public.comments
  for each row execute function public.comments_after_visible();

-- ---------- polls ----------
create function public.poll_votes_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_poll record;
begin
  new.user_id := auth.uid();
  select id, is_active, closes_at into v_poll from public.polls where id = new.poll_id;
  if v_poll.id is null or not v_poll.is_active or (v_poll.closes_at is not null and v_poll.closes_at < now()) then
    raise exception 'poll is closed';
  end if;
  if not exists (select 1 from public.poll_options where id = new.option_id and poll_id = new.poll_id) then
    raise exception 'invalid option';
  end if;
  return new;
end $$;
create trigger trg_poll_votes_before before insert on public.poll_votes
  for each row execute function public.poll_votes_before_insert();

-- Aggregated results; individual votes stay private.
create function public.poll_results(p_poll uuid)
returns table (option_id uuid, label text, votes bigint)
language sql stable security definer set search_path = '' as $$
  select o.id, o.label, count(v.user_id)
    from public.poll_options o left join public.poll_votes v on v.option_id = o.id
   where o.poll_id = p_poll
   group by o.id, o.label, o.position order by o.position;
$$;
grant execute on function public.poll_results(uuid) to anon, authenticated;

create function public.predictions_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_moderate boolean;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  new.user_id := auth.uid();
  if exists (select 1 from public.profile_private where user_id = new.user_id and is_banned) then raise exception 'account restricted'; end if;
  if (select count(*) from public.predictions where user_id = new.user_id and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'too many predictions';
  end if;
  select comments_require_moderation into v_moderate from public.site_settings where id = 1;
  if not public.is_admin() then
    new.status := case when v_moderate then 'pending'::public.comment_status else 'approved'::public.comment_status end;
  end if;
  return new;
end $$;
create trigger trg_predictions_before before insert on public.predictions
  for each row execute function public.predictions_before_insert();

-- ---------- reports ----------
create function public.reports_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  new.reporter_id := auth.uid();
  new.status := 'open';
  if (select count(*) from public.reports where reporter_id = new.reporter_id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'too many reports';
  end if;
  return new;
end $$;
create trigger trg_reports_before before insert on public.reports
  for each row execute function public.reports_before_insert();

-- ---------- quote of the day ----------
create function public.quote_of_day(p_day date default current_date)
returns setof public.quotes language plpgsql stable set search_path = '' as $$
declare v_total int;
begin
  return query select * from public.quotes where show_on = p_day and is_active limit 1;
  if found then return; end if;
  select count(*) into v_total from public.quotes where is_active;
  if v_total = 0 then return; end if;
  return query
    select q.* from public.quotes q where q.is_active
    order by q.created_at, q.id
    offset (p_day - date '2000-01-01') % v_total limit 1;
end $$;
grant execute on function public.quote_of_day(date) to anon, authenticated;

-- ---------- upcoming chapters (public teaser data only, never the body) ----------
create view public.upcoming_chapters as
  select c.id, c.work_id, c.number, c.teaser, c.scheduled_at
    from public.chapters c
   where c.status = 'scheduled' and c.scheduled_at > now();
grant select on public.upcoming_chapters to anon, authenticated;

-- ---------- audit trail ----------
create function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_row jsonb; v_old jsonb; v_meta jsonb := '{}'::jsonb;
begin
  -- Only record privileged activity; ordinary reader actions are not audited.
  if tg_op <> 'DELETE' and tg_table_name in ('comments', 'profile_private') and not public.is_admin() then return new; end if;
  if tg_op = 'DELETE' then v_row := to_jsonb(old); else v_row := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_meta := jsonb_build_object('status_from', v_old ->> 'status', 'status_to', v_row ->> 'status');
  end if;
  if tg_table_name = 'comments' and tg_op = 'DELETE' and not public.is_admin() then return old; end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (v_actor, lower(tg_op), tg_table_name, coalesce(v_row ->> 'id', v_row ->> 'user_id', v_row ->> 'slug'), v_meta);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_audit after insert or update or delete on public.works         for each row execute function public.audit_row();
create trigger trg_audit after insert or update or delete on public.chapters      for each row execute function public.audit_row();
create trigger trg_audit after insert or update or delete on public.poems         for each row execute function public.audit_row();
create trigger trg_audit after update or delete          on public.comments       for each row execute function public.audit_row();
create trigger trg_audit after update                    on public.profile_private for each row execute function public.audit_row();
create trigger trg_audit after insert or update or delete on public.admin_users   for each row execute function public.audit_row();
create trigger trg_audit after update                    on public.site_settings  for each row execute function public.audit_row();
create trigger trg_audit after update                    on public.author_profile for each row execute function public.audit_row();
