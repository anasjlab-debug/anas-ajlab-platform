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
