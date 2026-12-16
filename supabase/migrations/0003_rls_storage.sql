-- =====================================================================
-- 0003 — Row Level Security, explicit grants, storage
-- Principle: deny by default. Every table has RLS; privileges are granted
-- explicitly and narrowly. Admin status is checked in the database.
-- =====================================================================

-- ---------- start from zero privileges ----------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- Internal functions must not be callable through the public API.
revoke all on function public.push_notification(uuid, public.notif_kind, text, text, text) from public, anon, authenticated;
revoke all on function public.notif_enabled(uuid, public.notif_kind) from public, anon, authenticated;
revoke all on function public.check_badges(uuid) from public, anon, authenticated;
revoke all on function public.award_badge(uuid, text) from public, anon, authenticated;
revoke all on function public.publish_due_chapters() from public, anon, authenticated;
grant execute on function public.publish_due_chapters() to service_role;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.chapter_is_visible(uuid) to anon, authenticated;

-- ---------- enable RLS everywhere ----------
alter table public.profiles         enable row level security;
alter table public.profile_private  enable row level security;
alter table public.admin_users      enable row level security;
alter table public.site_settings    enable row level security;
alter table public.author_profile   enable row level security;
alter table public.works            enable row level security;
alter table public.chapters         enable row level security;
alter table public.poems            enable row level security;
alter table public.quotes           enable row level security;
alter table public.lore_entries     enable row level security;
alter table public.favorites        enable row level security;
alter table public.follows          enable row level security;
alter table public.reading_progress enable row level security;
alter table public.bookmarks        enable row level security;
alter table public.chapter_stats    enable row level security;
alter table public.comments         enable row level security;
alter table public.reactions        enable row level security;
alter table public.reports          enable row level security;
alter table public.polls            enable row level security;
alter table public.poll_options     enable row level security;
alter table public.poll_votes       enable row level security;
alter table public.predictions      enable row level security;
alter table public.notifications    enable row level security;
alter table public.badges           enable row level security;
alter table public.user_badges      enable row level security;
alter table public.audit_log        enable row level security;

-- ---------- identity ----------
grant select on public.profiles to anon, authenticated;
grant update (username, display_name, avatar_url, bio) on public.profiles to authenticated;
create policy profiles_read   on public.profiles for select to anon, authenticated using (true);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.profile_private to authenticated;
grant update (real_name, notification_prefs) on public.profile_private to authenticated;
grant update (is_banned) on public.profile_private to authenticated;   -- guarded by trigger: admins only
create policy private_read_own on public.profile_private for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy private_update_own on public.profile_private for update to authenticated
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());

-- admin_users: a user may see only their own row; NO insert/update/delete from the API.
grant select on public.admin_users to authenticated;
create policy admin_users_self on public.admin_users for select to authenticated using (user_id = auth.uid());

-- ---------- site content ----------
grant select on public.site_settings, public.author_profile to anon, authenticated;
grant update on public.site_settings, public.author_profile to authenticated;
create policy settings_read  on public.site_settings for select to anon, authenticated using (true);
create policy settings_admin on public.site_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy author_read    on public.author_profile for select to anon, authenticated using (true);
create policy author_admin   on public.author_profile for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- works
grant select on public.works to anon, authenticated;
grant insert, update, delete on public.works to authenticated;
create policy works_read on public.works for select to anon, authenticated
  using (status in ('published', 'archived') or public.is_admin());
create policy works_admin_write on public.works for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- chapters: scheduled chapters become readable the moment scheduled_at passes,
-- even if the cron tick has not yet flipped their status.
grant select on public.chapters to anon, authenticated;
grant insert, update, delete on public.chapters to authenticated;
create policy chapters_read on public.chapters for select to anon, authenticated
  using (
    public.is_admin()
    or (
      (status in ('published', 'archived') or (status = 'scheduled' and scheduled_at <= now()))
      and exists (select 1 from public.works w where w.id = work_id and w.status in ('published', 'archived'))
    )
  );
create policy chapters_admin_write on public.chapters for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- poems
grant select on public.poems to anon, authenticated;
grant insert, update, delete on public.poems to authenticated;
create policy poems_read on public.poems for select to anon, authenticated
  using (public.is_admin() or (status in ('published', 'archived')
         and exists (select 1 from public.works w where w.id = work_id and w.status in ('published', 'archived'))));
create policy poems_admin_write on public.poems for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- quotes
grant select on public.quotes to anon, authenticated;
grant insert, update, delete on public.quotes to authenticated;
create policy quotes_read on public.quotes for select to anon, authenticated using (is_active or public.is_admin());
create policy quotes_admin_write on public.quotes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- lore: never reveal entries that reference chapters which are not yet readable
grant select on public.lore_entries to anon, authenticated;
grant insert, update, delete on public.lore_entries to authenticated;
create policy lore_read on public.lore_entries for select to anon, authenticated
  using (
    public.is_admin()
    or (
      status in ('published', 'archived')
      and exists (select 1 from public.works w where w.id = work_id and w.status in ('published', 'archived'))
      and (
        reveal_after_chapter = 0
        or exists (
          select 1 from public.chapters c
           where c.work_id = lore_entries.work_id and c.number >= lore_entries.reveal_after_chapter
             and (c.status in ('published', 'archived') or (c.status = 'scheduled' and c.scheduled_at <= now()))
        )
      )
    )
  );
create policy lore_admin_write on public.lore_entries for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- reader state (private to each reader) ----------
grant select, insert, delete on public.favorites to authenticated;
create policy favorites_own on public.favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, delete on public.follows to authenticated;
create policy follows_own on public.follows for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.reading_progress to authenticated;
create policy progress_own on public.reading_progress for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.bookmarks to authenticated;
create policy bookmarks_own on public.bookmarks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- (re-grant: the blanket revoke above also cleared the grant made in 0002)
grant select on public.upcoming_chapters to anon, authenticated;

grant select on public.chapter_stats to anon, authenticated;
create policy stats_read on public.chapter_stats for select to anon, authenticated using (true);

-- ---------- community ----------
grant select, insert, update, delete on public.comments to authenticated;
grant select on public.comments to anon;
create policy comments_read on public.comments for select to anon, authenticated
  using (status = 'approved' or user_id = auth.uid() or public.is_admin());
create policy comments_insert on public.comments for insert to authenticated
  with check (
    user_id = auth.uid()
    and (chapter_id is null or public.chapter_is_visible(chapter_id))
    and exists (select 1 from public.works w where w.id = work_id)
  );
create policy comments_update on public.comments for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
create policy comments_delete on public.comments for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

grant select, insert, update, delete on public.reactions to authenticated;
create policy reactions_own_read on public.reactions for select to authenticated using (user_id = auth.uid());
create policy reactions_insert on public.reactions for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.comments c where c.id = comment_id and c.status = 'approved'));
create policy reactions_update on public.reactions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reactions_delete on public.reactions for delete to authenticated using (user_id = auth.uid());

-- Aggregated counts only (voter identities stay private). Runs with owner rights on purpose.
create view public.comment_reaction_counts as
  select comment_id, kind, count(*)::int as total from public.reactions group by comment_id, kind;
grant select on public.comment_reaction_counts to anon, authenticated;

grant select, update on public.reports to authenticated;
grant insert on public.reports to authenticated;
create policy reports_insert on public.reports for insert to authenticated with check (reporter_id = auth.uid());
create policy reports_admin_read on public.reports for select to authenticated using (public.is_admin());
create policy reports_admin_update on public.reports for update to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.polls, public.poll_options to anon, authenticated;
grant insert, update, delete on public.polls, public.poll_options to authenticated;
create policy polls_read on public.polls for select to anon, authenticated using (true);
create policy polls_admin on public.polls for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy options_read on public.poll_options for select to anon, authenticated using (true);
create policy options_admin on public.poll_options for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert on public.poll_votes to authenticated;
create policy votes_own_read on public.poll_votes for select to authenticated using (user_id = auth.uid());
create policy votes_insert on public.poll_votes for insert to authenticated with check (user_id = auth.uid());

grant select on public.predictions to anon;
grant select, insert, update, delete on public.predictions to authenticated;
create policy predictions_read on public.predictions for select to anon, authenticated
  using (status = 'approved' or user_id = auth.uid() or public.is_admin());
create policy predictions_insert on public.predictions for insert to authenticated with check (user_id = auth.uid());
create policy predictions_admin_update on public.predictions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy predictions_delete on public.predictions for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- ---------- notifications & badges ----------
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notif_own_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_own_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_own_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

grant select on public.badges, public.user_badges to anon, authenticated;
create policy badges_read on public.badges for select to anon, authenticated using (true);
create policy user_badges_read on public.user_badges for select to anon, authenticated using (true);

-- ---------- audit ----------
grant select on public.audit_log to authenticated;
create policy audit_admin_read on public.audit_log for select to authenticated using (public.is_admin());

-- ---------- storage ----------
-- Images only (no SVG: it can carry script). Size limits are enforced by the bucket itself.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('covers',  'covers',  true,  5242880,  array['image/jpeg', 'image/png', 'image/webp']),
  ('media',   'media',   true,  5242880,  array['image/jpeg', 'image/png', 'image/webp']),
  ('audio',   'audio',   true,  15728640, array['audio/mpeg', 'audio/ogg', 'audio/mp4']),
  ('avatars', 'avatars', true,  1048576,  array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy storage_public_read on storage.objects for select to anon, authenticated
  using (bucket_id in ('covers', 'media', 'audio', 'avatars'));
create policy storage_admin_write on storage.objects for insert to authenticated
  with check (bucket_id in ('covers', 'media', 'audio') and public.is_admin());
create policy storage_admin_update on storage.objects for update to authenticated
  using (bucket_id in ('covers', 'media', 'audio') and public.is_admin());
create policy storage_admin_delete on storage.objects for delete to authenticated
  using (bucket_id in ('covers', 'media', 'audio') and public.is_admin());
create policy storage_avatar_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy storage_avatar_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy storage_avatar_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
