-- Launch hardening: safe notification preferences, public poll visibility,
-- reaction notifications, and an explicitly filtered teaser view.

create function public.notification_prefs_valid(p_prefs jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when p_prefs is null or jsonb_typeof(p_prefs) is distinct from 'object' then false
    else not exists (
      select 1
        from jsonb_each(p_prefs) as pref(key, value)
       where jsonb_typeof(pref.value) is distinct from 'boolean'
    )
  end;
$$;
revoke all on function public.notification_prefs_valid(jsonb) from public, anon;
grant execute on function public.notification_prefs_valid(jsonb) to authenticated, service_role;

create function public.normalize_notification_prefs(p_prefs jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(p_prefs) = 'object' then (
      select coalesce(
        jsonb_object_agg(
          pref.key,
          case
            when jsonb_typeof(pref.value) = 'boolean' then pref.value
            when jsonb_typeof(pref.value) = 'string'
              and pref.value #>> '{}' in ('true', 'false')
              then to_jsonb((pref.value #>> '{}')::boolean)
            else 'true'::jsonb
          end
        ),
        '{}'::jsonb
      )
        from jsonb_each(p_prefs) as pref(key, value)
    )
    else '{}'::jsonb
  end;
$$;
revoke all on function public.normalize_notification_prefs(jsonb) from public, anon, authenticated;

create function public.notification_pref_enabled(p_prefs jsonb, p_kind public.notif_kind) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(p_prefs -> p_kind::text) = 'boolean'
      then (p_prefs ->> p_kind::text)::boolean
    else true
  end;
$$;
revoke all on function public.notification_pref_enabled(jsonb, public.notif_kind) from public, anon, authenticated;

update public.profile_private as profile
   set notification_prefs = public.normalize_notification_prefs(profile.notification_prefs)
 where not public.notification_prefs_valid(profile.notification_prefs);

alter table public.profile_private
  drop constraint if exists profile_private_notification_prefs_valid;
alter table public.profile_private
  add constraint profile_private_notification_prefs_valid
  check (public.notification_prefs_valid(notification_prefs));

create or replace function public.notif_enabled(p_user uuid, p_kind public.notif_kind) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select public.notification_pref_enabled(notification_prefs, p_kind)
       from public.profile_private
      where user_id = p_user),
    true
  );
$$;

-- This predicate runs with owner rights, so every public condition is explicit.
create function public.poll_is_public(p_poll uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.polls as p
      join public.works as w on w.id = p.work_id
     where p.id = p_poll
       and p.is_active
       and w.status in ('published', 'archived')
       and (
         p.chapter_id is null
         or exists (
           select 1
             from public.chapters as c
            where c.id = p.chapter_id
              and c.work_id = p.work_id
              and (
                c.status in ('published', 'archived')
                or (c.status = 'scheduled' and c.scheduled_at <= now())
              )
         )
       )
  );
$$;
revoke all on function public.poll_is_public(uuid) from public;
grant execute on function public.poll_is_public(uuid) to anon, authenticated;

drop policy if exists polls_read on public.polls;
create policy polls_read on public.polls for select to anon, authenticated
  using (public.is_admin() or public.poll_is_public(id));

drop policy if exists options_read on public.poll_options;
create policy options_read on public.poll_options for select to anon, authenticated
  using (
    exists (
      select 1
        from public.polls as p
       where p.id = poll_id
         and (public.is_admin() or public.poll_is_public(p.id))
    )
  );

create or replace function public.poll_votes_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  new.user_id := auth.uid();
  if not public.poll_is_public(new.poll_id) then raise exception 'poll is closed'; end if;
  if exists (
    select 1 from public.polls
     where id = new.poll_id and closes_at is not null and closes_at < now()
  ) then raise exception 'poll is closed'; end if;
  if not exists (
    select 1 from public.poll_options
     where id = new.option_id and poll_id = new.poll_id
  ) then raise exception 'invalid option'; end if;
  return new;
end $$;

create or replace function public.poll_results(p_poll uuid)
returns table (option_id uuid, label text, votes bigint)
language sql stable security definer set search_path = '' as $$
  select o.id, o.label, count(v.user_id)
    from public.poll_options as o
    left join public.poll_votes as v on v.option_id = o.id
   where o.poll_id = p_poll
     and exists (
       select 1
         from public.polls as p
        where p.id = p_poll
          and (public.is_admin() or public.poll_is_public(p.id))
     )
   group by o.id, o.label, o.position
   order by o.position;
$$;
revoke all on function public.poll_results(uuid) from public;
grant execute on function public.poll_results(uuid) to anon, authenticated;

create function public.admin_create_poll(
  p_work uuid,
  p_chapter uuid,
  p_kind public.poll_kind,
  p_question text,
  p_closes_at timestamptz,
  p_options text[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_poll uuid;
begin
  if not public.is_admin() then raise exception 'administrator only'; end if;
  if char_length(btrim(coalesce(p_question, ''))) not between 3 and 300
     or coalesce(cardinality(p_options), 0) not between 2 and 8
     or (p_closes_at is not null and p_closes_at <= now())
     or exists (
       select 1 from unnest(p_options) as poll_options(label)
        where char_length(btrim(coalesce(poll_options.label, ''))) not between 1 and 200
     ) then
    raise exception 'invalid poll';
  end if;
  if p_chapter is not null and not exists (
    select 1 from public.chapters where id = p_chapter and work_id = p_work
  ) then raise exception 'invalid chapter'; end if;

  insert into public.polls (work_id, chapter_id, kind, question, closes_at)
  values (p_work, p_chapter, p_kind, btrim(p_question), p_closes_at)
  returning id into v_poll;

  insert into public.poll_options (poll_id, label, position)
  select v_poll, btrim(option_row.label), option_row.ordinality::integer
    from unnest(p_options) with ordinality as option_row(label, ordinality);
  return v_poll;
end $$;
revoke all on function public.admin_create_poll(uuid, uuid, public.poll_kind, text, timestamptz, text[]) from public, anon;
grant execute on function public.admin_create_poll(uuid, uuid, public.poll_kind, text, timestamptz, text[]) to authenticated;

create function public.admin_set_featured_work(p_work uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'administrator only'; end if;
  if not exists (select 1 from public.works where id = p_work) then raise exception 'work not found'; end if;
  update public.works set is_featured = false where is_featured;
  update public.works set is_featured = true where id = p_work;
end $$;
revoke all on function public.admin_set_featured_work(uuid) from public, anon;
grant execute on function public.admin_set_featured_work(uuid) to authenticated;

create function public.update_reader_profile(p_display_name text, p_username text, p_bio text, p_real_name text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'authentication required'; end if;
  if char_length(btrim(coalesce(p_display_name, ''))) not between 2 and 40
     or p_username is null
     or p_username !~ U&'^[A-Za-z0-9_.\0600-\06FF-]{3,30}$'
     or char_length(coalesce(p_bio, '')) > 500
     or char_length(coalesce(p_real_name, '')) > 80 then
    raise exception 'invalid profile';
  end if;
  update public.profiles
     set display_name = p_display_name, username = p_username, bio = p_bio
   where id = v_user;
  if not found then raise exception 'profile not found'; end if;

  update public.profile_private set real_name = p_real_name where user_id = v_user;
  if not found then raise exception 'private profile not found'; end if;
end $$;
revoke all on function public.update_reader_profile(text, text, text, text) from public, anon;
grant execute on function public.update_reader_profile(text, text, text, text) to authenticated;

create or replace view public.upcoming_chapters as
  select c.id, c.work_id, c.number, c.teaser, c.scheduled_at
    from public.chapters as c
    join public.works as w on w.id = c.work_id
   where c.status = 'scheduled'
     and c.scheduled_at > now()
     and w.status in ('published', 'archived');
revoke all on public.upcoming_chapters from public, anon, authenticated;
grant select on public.upcoming_chapters to anon, authenticated;

create function public.notify_comment_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_comment record;
  v_slug text;
  v_number integer;
  v_link text;
begin
  select user_id, work_id, chapter_id
    into v_comment
    from public.comments
   where id = new.comment_id and status = 'approved';

  if v_comment.user_id is null or v_comment.user_id = new.user_id then return new; end if;
  select slug into v_slug from public.works where id = v_comment.work_id;
  v_link := '/works/' || v_slug;
  if v_comment.chapter_id is not null then
    select number into v_number from public.chapters where id = v_comment.chapter_id;
    v_link := v_link || '/chapters/' || v_number;
  end if;
  v_link := v_link || '#comment-' || new.comment_id;

  if not exists (
    select 1
      from public.notifications
     where user_id = v_comment.user_id
       and kind = 'reaction'
       and link = v_link
       and created_at > now() - interval '24 hours'
  ) then
    perform public.push_notification(
      v_comment.user_id,
      'reaction',
      'تفاعل قارئ مع تعليقك',
      null,
      v_link
    );
  end if;
  return new;
end $$;
revoke all on function public.notify_comment_reaction() from public, anon, authenticated;
create trigger trg_reaction_notify after insert on public.reactions
  for each row execute function public.notify_comment_reaction();
