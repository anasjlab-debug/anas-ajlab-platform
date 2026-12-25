-- =====================================================================
-- 0008 — Notification Center: announcements, Web Push, publish events
-- Additive. Extends the existing public.notifications system.
-- =====================================================================

-- ---------- validators ----------
create function public.safe_internal_path(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is null or (char_length(p) <= 300 and p ~ '^/($|[^/\\])' and p !~ '[[:cntrl:]]');
$$;

-- The server POSTs to whatever endpoint a browser hands us, so only real push services are accepted.
create function public.push_endpoint_allowed(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null and char_length(p) <= 1000 and p !~ '[[:space:][:cntrl:]]'
    and p ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/';
$$;

-- One preference key per category, shared by readers' prefs and anonymous topics.
create function public.announcement_topic(p_category text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_category = 'new_chapter' then 'new_chapter'
    when p_category in ('new_novel', 'new_work') then 'new_work'
    else 'announcement'
  end;
$$;

-- ---------- tables ----------
alter table public.site_settings add column if not exists auto_notify boolean not null default true;

create table public.announcements (
  id          uuid primary key default gen_random_uuid(),
  source      text not null default 'manual' check (source in ('manual', 'work', 'chapter', 'poem')),
  source_id   uuid,
  work_id     uuid references public.works (id) on delete set null,
  category    text not null check (category in ('new_novel', 'new_chapter', 'new_work', 'announcement', 'editorial')),
  audience    text not null check (audience in ('everyone', 'registered', 'push', 'followers', 'followers_and_guests')),
  title       text not null check (char_length(title) between 3 and 120),
  body        text check (body is null or char_length(body) <= 400),
  link        text check (public.safe_internal_path(link)),
  image_url   text check (image_url is null or (image_url ~ '^https://' and char_length(image_url) <= 500)),
  status      text not null default 'draft' check (status in ('draft', 'scheduled', 'sent', 'cancelled')),
  scheduled_at timestamptz,
  sent_at     timestamptz,
  inapp_recipients integer not null default 0,
  push_recipients  integer not null default 0,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (status <> 'scheduled' or scheduled_at is not null)
);
create index announcements_created_idx on public.announcements (created_at desc);
create index announcements_due_idx on public.announcements (scheduled_at) where status = 'scheduled';
create trigger trg_touch before update on public.announcements for each row execute function public.touch_updated_at();

create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  endpoint   text not null unique check (public.push_endpoint_allowed(endpoint)),
  p256dh     text not null check (p256dh ~ '^[A-Za-z0-9_-]{86,88}=?$'),
  auth       text not null check (auth ~ '^[A-Za-z0-9_-]{22,24}(==)?$'),
  user_id    uuid references auth.users (id) on delete cascade,
  topics     text[] not null default '{new_chapter,new_work,announcement}'
             check (topics <@ array['new_chapter', 'new_work', 'announcement']),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_success_at timestamptz,
  disabled_at timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id) where user_id is not null;
create index push_subscriptions_created_idx on public.push_subscriptions (created_at);

-- The delivery queue. One row per (announcement, device): the unique key makes fan-out idempotent.
create table public.push_deliveries (
  id              bigint generated always as identity primary key,
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  subscription_id uuid references public.push_subscriptions (id) on delete set null,
  status          text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'expired')),
  attempts        integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at       timestamptz,
  http_status     integer,
  click_token     uuid not null unique default gen_random_uuid(),
  clicked_at      timestamptz,
  sent_at         timestamptz,
  created_at      timestamptz not null default now(),
  unique (announcement_id, subscription_id)
);
create index push_deliveries_queue_idx on public.push_deliveries (next_attempt_at) where status in ('pending', 'sending');
create index push_deliveries_subscription_idx on public.push_deliveries (subscription_id);

-- What has already been announced, so edits, retries and re-publishing never notify twice.
create table public.content_events (
  key        text primary key,
  created_at timestamptz not null default now()
);

create table public.push_config (
  id           smallint primary key default 1 check (id = 1),
  dispatch_url text,
  token        text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into public.push_config (id) values (1);

alter table public.notifications add column announcement_id uuid references public.announcements (id) on delete set null;
alter table public.notifications add column clicked_at timestamptz;
create unique index notifications_announcement_user_key on public.notifications (announcement_id, user_id) where announcement_id is not null;

alter table public.profile_private alter column notification_prefs set default
  '{"new_chapter": true, "new_work": true, "reply": true, "author_reply": true, "reaction": false, "announcement": true, "badge": true}'::jsonb;

-- Everything already public is treated as announced: applying this migration notifies nobody.
insert into public.content_events (key)
  select 'work:' || id from public.works where status in ('published', 'archived')
  union all select 'chapter:' || id from public.chapters where status in ('published', 'archived')
  union all select 'poem:' || id from public.poems where status in ('published', 'archived');

-- ---------- row level security ----------
alter table public.announcements      enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_deliveries    enable row level security;
alter table public.content_events     enable row level security;
alter table public.push_config        enable row level security;
revoke all on public.announcements, public.push_subscriptions, public.push_deliveries, public.content_events, public.push_config from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on public.announcements to authenticated;
create policy announcements_admin_read on public.announcements for select to authenticated using (public.is_admin());
-- No grants on subscriptions, deliveries, events or config: only the functions below touch them.

-- ---------- fan-out ----------
create function public.deliver_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.announcements%rowtype; v_topic text; n_app integer := 0; n_push integer := 0;
begin
  select * into a from public.announcements where id = p_id for update;
  if not found or a.status not in ('draft', 'scheduled') then return; end if;
  v_topic := public.announcement_topic(a.category);

  if a.audience <> 'push' then
    insert into public.notifications (user_id, kind, title, body, link, announcement_id)
    select p.user_id,
           (case when a.category = 'new_chapter' then 'new_chapter' else 'announcement' end)::public.notif_kind,
           a.title, a.body, a.link, a.id
      from public.profile_private p
     where coalesce(p.notification_prefs ->> v_topic, 'true') = 'true'
       and (a.audience in ('everyone', 'registered')
            or exists (select 1 from public.follows f where f.user_id = p.user_id and f.work_id = a.work_id))
    on conflict do nothing;
    get diagnostics n_app = row_count;
  end if;

  insert into public.push_deliveries (announcement_id, subscription_id)
  select a.id, s.id
    from public.push_subscriptions s
    left join public.profile_private p on p.user_id = s.user_id
   where s.disabled_at is null
     and v_topic = any (s.topics)
     and (s.user_id is null or coalesce(p.notification_prefs ->> v_topic, 'true') = 'true')
     and case a.audience
           when 'everyone' then true
           when 'push' then true
           when 'registered' then s.user_id is not null
           when 'followers' then exists (select 1 from public.follows f where f.user_id = s.user_id and f.work_id = a.work_id)
           else s.user_id is null or exists (select 1 from public.follows f where f.user_id = s.user_id and f.work_id = a.work_id)
         end
  on conflict do nothing;
  get diagnostics n_push = row_count;

  update public.announcements
     set status = 'sent', sent_at = now(), inapp_recipients = n_app, push_recipients = n_push
   where id = a.id;
end $$;

-- ---------- automatic announcements ----------
-- Never lets a notification problem block publishing.
create function public.announce_content(
  p_key text, p_source text, p_source_id uuid, p_work uuid, p_category text, p_audience text,
  p_title text, p_body text, p_link text, p_image text
) returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.content_events (key) values (p_key) on conflict do nothing;
  if not found then return; end if;
  if not coalesce((select auto_notify from public.site_settings where id = 1), true) then return; end if;
  insert into public.announcements (source, source_id, work_id, category, audience, title, body, link, image_url)
  values (p_source, p_source_id, p_work, p_category, p_audience, left(p_title, 120), nullif(left(p_body, 200), ''), p_link,
          case when p_image ~ '^https://' and char_length(p_image) <= 500 then p_image end)
  returning id into v_id;
  perform public.deliver_announcement(v_id);
exception when others then
  raise warning 'announcement for % failed: %', p_key, sqlerrm;
end $$;

create function public.work_announce() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    perform public.announce_content('work:' || new.id, 'work', new.id, new.id,
      case when new.kind = 'novel' then 'new_novel' else 'new_work' end, 'everyone',
      case when new.kind = 'novel' then 'رواية جديدة: ' else 'عمل جديد: ' end || new.title,
      new.summary, '/works/' || new.slug, new.cover_url);
  end if;
  return new;
end $$;
create trigger trg_work_announce after insert or update of status on public.works
  for each row execute function public.work_announce();

create or replace function public.chapter_after_publish() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_work record;
begin
  insert into public.chapter_stats (chapter_id) values (new.id) on conflict do nothing;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    select slug, title, cover_url into v_work from public.works where id = new.work_id and status = 'published';
    if found then
      perform public.announce_content('chapter:' || new.id, 'chapter', new.id, new.work_id,
        'new_chapter', 'followers_and_guests',
        'فصل جديد: ' || v_work.title, new.title,
        '/works/' || v_work.slug || '/chapters/' || new.number, v_work.cover_url);
    end if;
  end if;
  return new;
end $$;

create function public.poem_announce() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_work record;
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    select slug, title, cover_url into v_work from public.works where id = new.work_id and status = 'published';
    if found then
      insert into public.content_events (key) values ('poem:' || new.id) on conflict do nothing;
      if found then
        -- At most one poetry announcement per collection per day, however many poems are published.
        perform public.announce_content('poems:' || new.work_id || ':' || current_date, 'poem', new.id, new.work_id,
          'new_work', 'followers_and_guests', 'قصيدة جديدة: ' || v_work.title, new.title,
          '/works/' || v_work.slug || '/poems/' || new.slug, v_work.cover_url);
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger trg_poem_announce after insert or update of status on public.poems
  for each row execute function public.poem_announce();

-- ---------- Studio operations ----------
create function public.admin_save_announcement(
  p_id uuid, p_title text, p_body text, p_category text, p_audience text,
  p_link text default null, p_image text default null, p_work uuid default null,
  p_mode text default 'draft', p_scheduled_at timestamptz default null
) returns table (status text, inapp_recipients integer, push_recipients integer, already_sent boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_old text; v_status text;
begin
  if not public.is_admin() then raise exception 'administrator only'; end if;
  if p_id is null then raise exception 'invalid id'; end if;
  if char_length(btrim(coalesce(p_title, ''))) < 3 or char_length(btrim(p_title)) > 120 then raise exception 'invalid title'; end if;
  if char_length(coalesce(p_body, '')) > 400 then raise exception 'invalid body'; end if;
  if not public.safe_internal_path(p_link) then raise exception 'invalid link'; end if;
  if p_category is null or p_category not in ('new_novel', 'new_chapter', 'new_work', 'announcement', 'editorial') then raise exception 'invalid category'; end if;
  if p_audience is null or p_audience not in ('everyone', 'registered', 'push', 'followers') then raise exception 'invalid audience'; end if;
  if p_audience = 'followers' and not exists (select 1 from public.works w where w.id = p_work) then raise exception 'invalid work'; end if;
  if p_mode is null or p_mode not in ('draft', 'schedule', 'send') then raise exception 'invalid mode'; end if;
  if p_mode = 'schedule' and (p_scheduled_at is null or p_scheduled_at <= now()) then raise exception 'invalid schedule'; end if;

  v_status := case when p_mode = 'schedule' then 'scheduled' else 'draft' end;
  select a.status into v_old from public.announcements a where a.id = p_id for update;
  if not found then
    insert into public.announcements (id, category, audience, title, body, link, image_url, work_id, status, scheduled_at, created_by)
    values (p_id, p_category, p_audience, btrim(p_title), nullif(btrim(coalesce(p_body, '')), ''), p_link, p_image, p_work,
            v_status, case when p_mode = 'schedule' then p_scheduled_at end, auth.uid())
    on conflict (id) do nothing;
    if not found then
      return query select a.status, a.inapp_recipients, a.push_recipients, true from public.announcements a where a.id = p_id;
      return;
    end if;
  elsif v_old = 'sent' then
    -- A repeated submit must not send again.
    return query select a.status, a.inapp_recipients, a.push_recipients, true from public.announcements a where a.id = p_id;
    return;
  else
    update public.announcements a set category = p_category, audience = p_audience, title = btrim(p_title),
      body = nullif(btrim(coalesce(p_body, '')), ''), link = p_link, image_url = p_image, work_id = p_work,
      status = v_status, scheduled_at = case when p_mode = 'schedule' then p_scheduled_at end
    where a.id = p_id;
  end if;

  if p_mode = 'send' then perform public.deliver_announcement(p_id); end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (auth.uid(), 'announcement_' || p_mode, 'announcements', p_id::text, jsonb_build_object('audience', p_audience));
  return query select a.status, a.inapp_recipients, a.push_recipients, false from public.announcements a where a.id = p_id;
end $$;

-- Drafts and scheduled announcements can be removed; sent ones stay in the history.
create function public.admin_delete_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'administrator only'; end if;
  delete from public.announcements where id = p_id and status <> 'sent';
  if not found then raise exception 'not deletable'; end if;
  insert into public.audit_log (actor_id, action, entity, entity_id) values (auth.uid(), 'announcement_delete', 'announcements', p_id::text);
end $$;

-- The existing broadcast keeps its signature and now goes through the same pipeline.
create or replace function public.admin_broadcast(p_title text, p_body text, p_link text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  select * into v from public.admin_save_announcement(gen_random_uuid(), p_title, left(p_body, 400), 'announcement', 'registered', p_link, null, null, 'send');
  return v.inapp_recipients;
end $$;

-- Aggregates only: never exposes who received, opened or subscribed.
create function public.admin_announcements(p_limit integer default 30, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'administrator only'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.created_at desc)
      from (
        select a.id, a.source, a.category, a.audience, a.title, a.status, a.scheduled_at, a.sent_at, a.created_at,
               a.inapp_recipients, a.push_recipients, n.inapp_read, n.inapp_clicked,
               d.push_sent, d.push_pending, d.push_failed, d.push_expired, d.push_clicked
          from (select * from public.announcements order by created_at desc
                 limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0)) a
          cross join lateral (select count(*) filter (where read_at is not null) as inapp_read,
                                     count(*) filter (where clicked_at is not null) as inapp_clicked
                                from public.notifications where announcement_id = a.id) n
          cross join lateral (select count(*) filter (where status = 'sent') as push_sent,
                                     count(*) filter (where status in ('pending', 'sending')) as push_pending,
                                     count(*) filter (where status = 'failed') as push_failed,
                                     count(*) filter (where status = 'expired') as push_expired,
                                     count(*) filter (where clicked_at is not null) as push_clicked
                                from public.push_deliveries where announcement_id = a.id) d
      ) x
  ), '[]'::jsonb);
end $$;

create function public.admin_notification_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'administrator only'; end if;
  return jsonb_build_object(
    'readers', (select count(*) from public.profiles),
    'devices', (select count(*) from public.push_subscriptions where disabled_at is null),
    'devices_anonymous', (select count(*) from public.push_subscriptions where disabled_at is null and user_id is null),
    'queue_pending', (select count(*) from public.push_deliveries where status in ('pending', 'sending')),
    'dispatch_connected', (select dispatch_url is not null from public.push_config where id = 1)
  );
end $$;

create function public.admin_set_dispatch_url(p_url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'administrator only'; end if;
  if p_url is null or p_url !~ '^https://[A-Za-z0-9.-]+/api/push/dispatch$' then raise exception 'invalid url'; end if;
  update public.push_config set dispatch_url = p_url where id = 1 and dispatch_url is distinct from p_url;
end $$;

-- ---------- subscribers (anonymous or signed in) ----------
-- Knowing the endpoint (an unguessable capability URL held by that browser) is what authorises changes.
create function public.push_register(p_endpoint text, p_p256dh text, p_auth text, p_topics text[] default null) returns text[]
language plpgsql security definer set search_path = '' as $$
declare v_topics text[];
begin
  if not exists (select 1 from public.push_subscriptions where endpoint = p_endpoint)
     and (select count(*) from public.push_subscriptions where created_at > now() - interval '1 hour') >= 500 then
    raise exception 'too many new subscriptions';
  end if;
  insert into public.push_subscriptions (endpoint, p256dh, auth, user_id, topics)
  values (p_endpoint, p_p256dh, p_auth, auth.uid(), coalesce(p_topics, '{new_chapter,new_work,announcement}'))
  on conflict (endpoint) do update
     set p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id,
         topics = coalesce(p_topics, public.push_subscriptions.topics), disabled_at = null, updated_at = now()
  returning topics into v_topics;
  return v_topics;
end $$;

create function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
$$;

create function public.push_record_click(p_token uuid) returns void
language sql security definer set search_path = '' as $$
  update public.push_deliveries set clicked_at = now() where click_token = p_token and clicked_at is null and status in ('sent', 'sending');
$$;

create function public.open_notification(p_id uuid) returns text
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = coalesce(read_at, now()), clicked_at = coalesce(clicked_at, now())
   where id = p_id and user_id = auth.uid()
  returning link;
$$;

-- ---------- delivery worker (service role only) ----------
create function public.push_claim_deliveries(p_limit integer default 100)
returns table (id bigint, endpoint text, p256dh text, auth text, announcement_id uuid, work_id uuid,
               category text, title text, body text, link text, image_url text, click_token uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  -- Unsubscribed, too old, or stuck after the last attempt: never send.
  update public.push_deliveries d set status = 'expired', locked_at = null
   where d.status in ('pending', 'sending')
     and (d.subscription_id is null or d.created_at < now() - interval '24 hours');
  update public.push_deliveries d set status = 'failed', locked_at = null
   where d.status = 'sending' and d.locked_at < now() - interval '5 minutes' and d.attempts >= 5;

  return query
  with due as (
    select d.id from public.push_deliveries d
     where (d.status = 'pending' and d.next_attempt_at <= now())
        or (d.status = 'sending' and d.locked_at < now() - interval '5 minutes')
     order by d.id
     limit least(greatest(coalesce(p_limit, 100), 1), 500)
     for update skip locked
  ), claimed as (
    update public.push_deliveries d set status = 'sending', locked_at = now(), attempts = d.attempts + 1
      from due where d.id = due.id
    returning d.id, d.subscription_id, d.announcement_id, d.click_token
  )
  select c.id, s.endpoint, s.p256dh, s.auth, a.id, a.work_id, a.category, a.title, a.body, a.link, a.image_url, c.click_token
    from claimed c
    join public.push_subscriptions s on s.id = c.subscription_id
    join public.announcements a on a.id = c.announcement_id;
end $$;

create function public.push_complete_delivery(p_id bigint, p_http_status integer) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.push_deliveries%rowtype;
begin
  select * into d from public.push_deliveries where id = p_id and status = 'sending' for update;
  if not found then return; end if;
  if p_http_status between 200 and 299 then
    update public.push_deliveries set status = 'sent', sent_at = now(), locked_at = null, http_status = p_http_status where id = p_id;
    update public.push_subscriptions set last_success_at = now() where id = d.subscription_id;
  elsif p_http_status in (404, 410) then
    update public.push_deliveries set status = 'expired', locked_at = null, http_status = p_http_status where id = p_id;
    update public.push_subscriptions set disabled_at = now() where id = d.subscription_id;
  elsif (p_http_status = 0 or p_http_status = 429 or p_http_status >= 500) and d.attempts < 5 then
    update public.push_deliveries set status = 'pending', locked_at = null, http_status = p_http_status,
      next_attempt_at = now() + (array[interval '1 minute', interval '5 minutes', interval '30 minutes', interval '2 hours'])[d.attempts]
    where id = p_id;
  else
    update public.push_deliveries set status = 'failed', locked_at = null, http_status = p_http_status where id = p_id;
  end if;
end $$;

create function public.push_verify_token(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.push_config where id = 1 and token = p_token);
$$;

-- ---------- scheduling ----------
create function public.send_due_announcements() returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select id from public.announcements where status = 'scheduled' and scheduled_at <= now()
           order by scheduled_at for update skip locked loop
    perform public.deliver_announcement(r.id); n := n + 1;
  end loop;
  return n;
end $$;

-- Wakes the web app's sender when something is waiting (needs pg_net and a configured URL).
create function public.kick_push_dispatch() returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  if to_regnamespace('net') is null then return; end if;
  select dispatch_url, token into c from public.push_config where id = 1;
  if c.dispatch_url is null then return; end if;
  if not exists (select 1 from public.push_deliveries
                  where (status = 'pending' and next_attempt_at <= now())
                     or (status = 'sending' and locked_at < now() - interval '5 minutes')) then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3)'
    using c.dispatch_url, jsonb_build_object('Authorization', 'Bearer ' || c.token, 'Content-Type', 'application/json'), '{}'::jsonb;
end $$;

-- ---------- privileges: revoke everything, then grant precisely ----------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname in (
              'safe_internal_path', 'push_endpoint_allowed', 'announcement_topic', 'deliver_announcement', 'announce_content',
              'work_announce', 'poem_announce', 'admin_save_announcement', 'admin_delete_announcement', 'admin_announcements',
              'admin_notification_overview', 'admin_set_dispatch_url', 'push_register', 'push_unsubscribe', 'push_record_click',
              'open_notification', 'push_claim_deliveries', 'push_complete_delivery', 'push_verify_token',
              'send_due_announcements', 'kick_push_dispatch')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function public.push_register(text, text, text, text[]) to anon, authenticated;
grant execute on function public.push_unsubscribe(text) to anon, authenticated;
grant execute on function public.push_record_click(uuid) to anon, authenticated;
grant execute on function public.open_notification(uuid) to authenticated;
grant execute on function public.admin_save_announcement(uuid, text, text, text, text, text, text, uuid, text, timestamptz) to authenticated;
grant execute on function public.admin_delete_announcement(uuid) to authenticated;
grant execute on function public.admin_announcements(integer, integer) to authenticated;
grant execute on function public.admin_notification_overview() to authenticated;
grant execute on function public.admin_set_dispatch_url(text) to authenticated;

do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('send-announcements', '* * * * *', 'select public.send_due_announcements(); select public.kick_push_dispatch();');
  else
    raise notice 'pg_cron not available: scheduled announcements rely on /api/cron/publish';
  end if;
exception when others then
  raise notice 'scheduler setup skipped: %', sqlerrm;
end $cron$;
