-- =====================================================================
-- 0004 — admin-only operations implemented in the database (no service-role key needed)
-- =====================================================================

-- Announce something to every reader who has announcements enabled.
create function public.admin_broadcast(p_title text, p_body text, p_link text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'administrator only'; end if;
  if char_length(btrim(coalesce(p_title, ''))) < 3 or char_length(p_title) > 120 then raise exception 'invalid title'; end if;
  if p_link is not null and p_link !~ '^/' then raise exception 'invalid link'; end if;
  with sent as (
    insert into public.notifications (user_id, kind, title, body, link)
    select p.id, 'announcement', btrim(p_title), left(p_body, 400), p_link
      from public.profiles p
     where public.notif_enabled(p.id, 'announcement')
    returning 1
  ) select count(*) into n from sent;
  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (auth.uid(), 'broadcast', 'notifications', null, jsonb_build_object('recipients', n));
  return n;
end $$;
revoke all on function public.admin_broadcast(text, text, text) from public, anon;
grant execute on function public.admin_broadcast(text, text, text) to authenticated;

-- Lets the server record sensitive administrator actions (e.g. viewing a reader's e-mail).
create function public.admin_log_event(p_action text, p_entity text, p_entity_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'administrator only'; end if;
  insert into public.audit_log (actor_id, action, entity, entity_id) values (auth.uid(), left(p_action, 40), left(p_entity, 40), left(p_entity_id, 80));
end $$;
revoke all on function public.admin_log_event(text, text, text) from public, anon;
grant execute on function public.admin_log_event(text, text, text) to authenticated;

-- Dashboard figures in one round trip (administrators only).
create function public.admin_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'administrator only'; end if;
  return jsonb_build_object(
    'readers',          (select count(*) from public.profiles),
    'works_published',  (select count(*) from public.works where status = 'published'),
    'chapters_published', (select count(*) from public.chapters where status = 'published'),
    'chapters_scheduled', (select count(*) from public.chapters where status = 'scheduled'),
    'comments_pending', (select count(*) from public.comments where status = 'pending'),
    'predictions_pending', (select count(*) from public.predictions where status = 'pending'),
    'reports_open',     (select count(*) from public.reports where status = 'open'),
    'views_total',      (select coalesce(sum(views), 0) from public.chapter_stats),
    'completions_total',(select coalesce(sum(completions), 0) from public.chapter_stats),
    'new_readers_7d',   (select count(*) from public.profiles where created_at > now() - interval '7 days')
  );
end $$;
revoke all on function public.admin_dashboard() from public, anon;
grant execute on function public.admin_dashboard() to authenticated;
