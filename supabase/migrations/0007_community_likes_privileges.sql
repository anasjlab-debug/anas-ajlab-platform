-- Community access hardening. Run after 0006. No data changes.

-- Individual likes are private; public totals come from
-- public.community_post_like_counts. RLS already returned no rows to anon;
-- this removes the table privilege as well.
revoke all on table public.community_post_likes from anon;

-- Banned readers must not edit what they posted before the ban.
alter policy community_posts_update on public.community_posts
  using (public.is_admin() or (user_id = auth.uid() and public.community_user_allowed(user_id)))
  with check (public.is_admin() or (user_id = auth.uid() and public.community_user_allowed(user_id)));
alter policy post_comments_update on public.community_post_comments
  using (public.is_admin() or (user_id = auth.uid() and public.community_user_allowed(user_id)))
  with check (public.is_admin() or (user_id = auth.uid() and public.community_user_allowed(user_id)));

-- Readers may set only the fields the application writes, never timestamps or
-- image URLs. Visibility changes stay guarded by the validation triggers.
revoke insert, update on table public.community_posts from anon, authenticated;
grant insert (id, user_id, kind, body, work_id) on table public.community_posts to authenticated;
grant update (body, is_hidden) on table public.community_posts to authenticated;

revoke insert, update on table public.community_post_comments from anon, authenticated;
grant insert (id, post_id, parent_id, user_id, body) on table public.community_post_comments to authenticated;
grant update (body, is_hidden) on table public.community_post_comments to authenticated;
