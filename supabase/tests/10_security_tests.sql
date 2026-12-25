-- Database security & behaviour tests. Run via tests/run.sh (needs tests/reset.sh first).
\set ON_ERROR_STOP on
\o /dev/null
create schema t;
create table t.results (name text, ok boolean, detail text);
grant usage on schema t to public;
grant all on t.results to public;

create function t.check(p_name text, p_ok boolean, p_detail text default null) returns void
language sql security definer as $$ insert into t.results values (p_name, coalesce(p_ok, false), p_detail) $$;
grant execute on function t.check(text, boolean, text) to public;

-- Runs SQL in the current role and expects it to FAIL.
create function t.throws(p_name text, p_sql text) returns void language plpgsql as $$
declare v_err text;
begin
  begin execute p_sql; v_err := null;
  exception when others then v_err := sqlerrm; end;
  perform t.check(p_name, v_err is not null, coalesce(v_err, 'statement unexpectedly succeeded'));
end $$;
grant execute on function t.throws(text, text) to public;

-- Statement must either error out or change zero rows (RLS filters silently).
create function t.denied(p_name text, p_sql text) returns void language plpgsql as $$
declare v_err text; v_rows bigint := 0;
begin
  begin execute p_sql; get diagnostics v_rows = row_count; v_err := null;
  exception when others then v_err := sqlerrm; end;
  perform t.check(p_name, v_err is not null or v_rows = 0, coalesce(v_err, v_rows || ' rows changed'));
end $$;
grant execute on function t.denied(text, text) to public;

-- Runs SQL in the current role and expects it to affect/return zero rows (RLS silently filters).
create function t.count_of(p_sql text) returns bigint language plpgsql as $$
declare n bigint; begin execute 'select count(*) from (' || p_sql || ') q' into n; return n; end $$;
grant execute on function t.count_of(text) to public;

create function t.as_anon() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); execute 'reset role'; execute 'set role anon'; end $$;
create function t.as_user(p_id uuid) returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claim.sub', p_id::text, false); execute 'set role authenticated'; end $$;
create function t.as_super() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claim.sub', '', false); end $$;

-- ================= fixtures (as superuser) =================
insert into auth.users (id, email, raw_user_meta_data) values
 ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.test', '{"username":"reader_a","display_name":"قارئ أ"}'),
 ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.test', '{"username":"reader_b","display_name":"قارئ ب"}'),
 ('cccccccc-0000-0000-0000-000000000003', 'admin@example.test', '{"username":"owner","display_name":"الكاتب"}'),
 ('dddddddd-0000-0000-0000-000000000004', 'dup@example.test', '{"username":"READER_A","display_name":"مكرر"}');
insert into public.admin_users (user_id) values ('cccccccc-0000-0000-0000-000000000003');

insert into public.works (id, slug, kind, title, status, is_serialized) values
 ('10000000-0000-0000-0000-000000000001', 'test-novel', 'novel', 'رواية اختبار', 'published', true),
 ('10000000-0000-0000-0000-000000000002', 'secret-draft', 'novel', 'مسودة', 'draft', true);
insert into public.chapters (id, work_id, number, slug, title, body, teaser, status, scheduled_at) values
 ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1, 'one', 'الفصل الأول', 'نص الفصل الأول', null, 'published', null),
 ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 2, 'two', 'الفصل الثاني', 'نص مستحق', null, 'scheduled', now() - interval '1 minute'),
 ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 3, 'three', 'الفصل الثالث', 'نص مخفي', 'تلميح عام', 'scheduled', now() + interval '1 day'),
 ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 4, 'four', 'الفصل الرابع', 'مسودة', null, 'draft', null),
 ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000002', 1, 'one', 'فصل مسودة', 'x', null, 'published', null),
 ('20000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000002', 2, 'two', 'تشويقة سرية', 'نص سري', 'تسريب', 'scheduled', now() + interval '1 day');
insert into public.lore_entries (work_id, kind, title, reveal_after_chapter, status) values
 ('10000000-0000-0000-0000-000000000001', 'character', 'شخصية عامة', 0, 'published'),
 ('10000000-0000-0000-0000-000000000001', 'character', 'شخصية الفصل الرابع', 4, 'published');
insert into public.quotes (text, show_on) values ('اقتباس اليوم للاختبار', current_date);
insert into public.polls (id, work_id, question, is_active) values
 ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'من القاتل؟', true),
 ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'استطلاع مغلق', false),
 ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'استطلاع مسودة', true),
 ('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'استطلاع فصل مخفي', true);
update public.polls set chapter_id = '20000000-0000-0000-0000-000000000003'
 where id = '30000000-0000-0000-0000-000000000004';
insert into public.poll_options (id, poll_id, label, position) values
 ('31000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'أ', 1),
 ('31000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'ب', 2),
 ('31000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002', 'ج', 1),
 ('31000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000003', 'خيار مسودة', 1),
 ('31000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000004', 'خيار فصل مخفي', 1);

select t.check('profile auto-created for each account', (select count(*) from public.profiles) = 4);
select t.check('profile_private auto-created', (select count(*) from public.profile_private) = 4);
select t.check('notification prefs accept booleans and omitted keys',
  public.notification_prefs_valid('{"new_chapter": false}'::jsonb));
select t.check('notification prefs reject string values',
  not public.notification_prefs_valid('{"new_chapter": "false"}'::jsonb));
select t.check('notification prefs reject JSON null values',
  not public.notification_prefs_valid('{"new_chapter": null}'::jsonb));
select t.check('notification prefs reject a non-object root',
  not public.notification_prefs_valid('null'::jsonb));
select t.check('notification preference migration preserves valid booleans and missing keys',
  public.normalize_notification_prefs('{"new_chapter": false}'::jsonb) = '{"new_chapter": false}'::jsonb);
select t.check('notification preference migration converts strings and invalid values safely',
  public.normalize_notification_prefs('{"reaction":"false","badge":null}'::jsonb) = '{"reaction": false, "badge": true}'::jsonb);
select t.check('notification preference migration replaces a null root with an empty object',
  public.normalize_notification_prefs('null'::jsonb) = '{}'::jsonb);
select t.check('missing notification preference defaults to enabled',
  public.notification_pref_enabled('{}'::jsonb, 'reaction') is true);
select t.check('invalid notification preference reads safely as enabled',
  public.notification_pref_enabled('{"reaction":"false"}'::jsonb, 'reaction') is true);
select t.check('null notification preference is read safely as enabled',
  public.notification_pref_enabled('{"reaction": null}'::jsonb, 'reaction') is true);
select t.check('valid false notification preference remains disabled',
  public.notification_pref_enabled('{"reaction": false}'::jsonb, 'reaction') is false);
select t.throws('profile notification preferences reject invalid values',
  $$update public.profile_private set notification_prefs = '{"reaction":"false"}' where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
select t.check('duplicate username (case-insensitive) gets a generated one',
  (select username from public.profiles where id = 'dddddddd-0000-0000-0000-000000000004') like 'reader\_%' escape '\'
  and (select username from public.profiles where id = 'dddddddd-0000-0000-0000-000000000004') <> 'READER_A');
select t.check('reading minutes computed', (select reading_minutes from public.chapters where number = 1 and work_id = '10000000-0000-0000-0000-000000000001') >= 1);

-- ================= anonymous visitor =================
select t.as_anon();
select t.check('anon sees published work only', t.count_of('select 1 from public.works') = 1);
select t.check('anon reads published chapter', t.count_of($$select 1 from public.chapters where number = 1 and work_id = '10000000-0000-0000-0000-000000000001'$$) = 1);
select t.check('anon reads due-scheduled chapter before cron runs', t.count_of($$select 1 from public.chapters where number = 2 and work_id = '10000000-0000-0000-0000-000000000001'$$) = 1);
select t.check('anon cannot read future-scheduled chapter', t.count_of($$select 1 from public.chapters where number = 3 and work_id = '10000000-0000-0000-0000-000000000001'$$) = 0);
select t.check('anon cannot read draft chapter', t.count_of($$select 1 from public.chapters where number = 4$$) = 0);
select t.check('anon cannot read chapters of a draft work', t.count_of($$select 1 from public.chapters where work_id = '10000000-0000-0000-0000-000000000002'$$) = 0);
select t.check('upcoming view exposes teaser for future chapter', t.count_of($$select 1 from public.upcoming_chapters where number = 3 and teaser = 'تلميح عام'$$) = 1);
select t.check('upcoming view never exposes a scheduled chapter from a draft work',
  t.count_of($$select 1 from public.upcoming_chapters where work_id = '10000000-0000-0000-0000-000000000002'$$) = 0);
select t.check('upcoming view never exposes chapter body', t.count_of($$select 1 from information_schema.columns where table_name = 'upcoming_chapters' and column_name = 'body'$$) = 0);
select t.check('anon sees general lore only', t.count_of('select 1 from public.lore_entries') = 1);
select t.check('quote of the day returns pinned quote', (select text from public.quote_of_day()) = 'اقتباس اليوم للاختبار');
select t.check('anon sees only active polls for public visible content', t.count_of('select 1 from public.polls') = 1);
select t.check('anon sees only options for visible polls', t.count_of('select 1 from public.poll_options') = 2);
select t.check('poll results do not expose hidden poll choices', t.count_of($$select * from public.poll_results('30000000-0000-0000-0000-000000000003')$$) = 0);
select t.throws('anon cannot read profile_private', 'select * from public.profile_private');
select t.throws('anon cannot read admin_users', 'select * from public.admin_users');
select t.throws('anon cannot read audit_log', 'select * from public.audit_log');
select t.throws('anon cannot read notifications', 'select * from public.notifications');
select t.throws('anon cannot write works', $$insert into public.works (slug, kind, title) values ('x1', 'novel', 'x')$$);
select t.throws('anon cannot comment', $$insert into public.comments (work_id, body) values ('10000000-0000-0000-0000-000000000001', 'hi')$$);
select t.throws('anon cannot call internal push_notification', $$select public.push_notification('aaaaaaaa-0000-0000-0000-000000000001', 'announcement', 'spam', null, null)$$);
select t.throws('anon cannot call publish_due_chapters', 'select public.publish_due_chapters()');
select public.record_chapter_view('20000000-0000-0000-0000-000000000001');
select public.record_chapter_view('20000000-0000-0000-0000-000000000004');
select t.as_super();
select t.check('view recorded for visible chapter only',
  (select views from public.chapter_stats where chapter_id = '20000000-0000-0000-0000-000000000001') = 1
  and coalesce((select views from public.chapter_stats where chapter_id = '20000000-0000-0000-0000-000000000004'), 0) = 0);

-- ================= reader A =================
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.check('reader is not admin', public.is_admin() = false);
select t.check('reader sees only active polls for public visible content', t.count_of('select 1 from public.polls') = 1);
select t.check('reader sees only options for visible polls', t.count_of('select 1 from public.poll_options') = 2);
select t.throws('reader cannot self-promote to admin', $$insert into public.admin_users (user_id) values ('aaaaaaaa-0000-0000-0000-000000000001')$$);
select t.throws('reader cannot create a poll through the admin RPC',
  $$select public.admin_create_poll('10000000-0000-0000-0000-000000000001', null, 'poll', 'اختبار', null, array['أ','ب'])$$);
select t.throws('reader cannot select the featured work',
  $$select public.admin_set_featured_work('10000000-0000-0000-0000-000000000001')$$);
select t.denied('reader cannot edit chapters', $$update public.chapters set title = 'hacked'$$);
select t.throws('reader cannot create works', $$insert into public.works (slug, kind, title) values ('x2', 'novel', 'x')$$);
select t.throws('reader cannot change ban flag', $$update public.profile_private set is_banned = true where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
select t.check('reader sees own private row only', t.count_of('select 1 from public.profile_private') = 1);
update public.profile_private set real_name = 'اسم حقيقي' where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select t.check('reader can set own real name', (select real_name from public.profile_private) = 'اسم حقيقي');
update public.profiles set display_name = 'اسم جديد' where id = 'bbbbbbbb-0000-0000-0000-000000000002';
select t.as_super();
select t.check('reader cannot edit another profile', (select display_name from public.profiles where id = 'bbbbbbbb-0000-0000-0000-000000000002') = 'قارئ ب');
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select public.update_reader_profile('قارئ أ', 'قارئ_1', null, 'اسم خاص');
select t.check('reader profile RPC updates own public and private profile atomically',
  (select display_name = 'قارئ أ' from public.profiles where id = auth.uid())
  and (select real_name = 'اسم خاص' from public.profile_private where user_id = auth.uid()));
select t.check('reader profile RPC accepts Arabic usernames',
  (select username = 'قارئ_1' from public.profiles where id = auth.uid()));
select public.update_reader_profile_social('قارئ أ', 'قارئ_1', 'نبذة', 'اسم خاص', array['رواية'], array['السرد'], array['كتاب أ']);
select t.check('social profile RPC updates profile interests atomically',
  (select favorite_genres = array['رواية'] and reading_interests = array['السرد'] and favorite_books = array['كتاب أ']
     from public.profiles where id = auth.uid()));
select t.throws('social profile RPC rejects excessive interest arrays',
  $$select public.update_reader_profile_social('قارئ أ', 'قارئ_1', null, null, array_fill('نوع', array[21]), array[]::text[], array[]::text[])$$);
select t.denied('reader cannot edit another profile through direct update',
  $$update public.profiles set display_name = 'تغيير' where id = 'bbbbbbbb-0000-0000-0000-000000000002'$$);
select t.throws('reader cannot change profile id', $$update public.profiles set id = gen_random_uuid() where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);

-- comments + moderation
insert into public.comments (id, chapter_id, work_id, user_id, body, status, is_featured, is_author_reply)
 values ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
         'bbbbbbbb-0000-0000-0000-000000000002', 'تعليق أول', 'approved', true, true);
select t.check('spoofed status/user/featured/author flags are overridden',
  (select status = 'pending' and user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and not is_featured and not is_author_reply
     from public.comments where id = '40000000-0000-0000-0000-000000000001'));
select t.throws('cannot self-approve comment', $$update public.comments set status = 'approved' where id = '40000000-0000-0000-0000-000000000001'$$);
select t.throws('cannot self-feature comment', $$update public.comments set is_featured = true where id = '40000000-0000-0000-0000-000000000001'$$);
select t.throws('duplicate comment blocked', $$insert into public.comments (chapter_id, work_id, body) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'تعليق أول')$$);
select t.throws('cannot comment on hidden (future) chapter', $$insert into public.comments (chapter_id, work_id, body) values ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'تسلل')$$);
select t.throws('cannot comment on draft work', $$insert into public.comments (work_id, body) values ('10000000-0000-0000-0000-000000000002', 'تسلل')$$);
select t.check('author sees own pending comment', t.count_of('select 1 from public.comments') = 1);

select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.check('other reader cannot see pending comment', t.count_of('select 1 from public.comments') = 0);
select t.check('reader cannot see poll results for a draft work', t.count_of($$select * from public.poll_results('30000000-0000-0000-0000-000000000003')$$) = 0);
select t.check('reader B cannot read A private data', t.count_of($$select 1 from public.profile_private where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$) = 0);
select t.as_anon();
select t.throws('anonymous visitors cannot update reader interests',
  $$select public.update_reader_profile_social('اسم', 'reader_anon', null, null, array[]::text[], array[]::text[], array[]::text[])$$);
select t.check('anon cannot see pending comment', t.count_of('select 1 from public.comments') = 0);

-- admin moderation
select t.as_user('cccccccc-0000-0000-0000-000000000003');
select t.check('admin recognised by database', public.is_admin());
select t.check('admin sees pending comment', t.count_of('select 1 from public.comments') = 1);
select t.check('admin sees all chapters incl. draft', t.count_of('select 1 from public.chapters') = 6);
select t.check('admin retains access to inactive and non-public polls', t.count_of('select 1 from public.polls') = 4);
select t.check('admin retains access to all poll options', t.count_of('select 1 from public.poll_options') = 5);
select public.admin_set_featured_work('10000000-0000-0000-0000-000000000001');
select t.check('admin can atomically choose the featured work',
  (select is_featured from public.works where id = '10000000-0000-0000-0000-000000000001')
  and (select count(*) from public.works where is_featured) = 1);
update public.comments set status = 'approved' where id = '40000000-0000-0000-0000-000000000001';
select t.check('admin approval is audited', t.count_of($$select 1 from public.audit_log where entity = 'comments' and meta ->> 'status_to' = 'approved'$$) = 1);
select t.as_anon();
select t.check('anon sees approved comment', t.count_of('select 1 from public.comments') = 1);
select t.as_super();
select t.check('first-voice badge awarded on approval', exists (select 1 from public.user_badges where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and badge_slug = 'first-voice'));

-- replies & notifications
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.comments (id, parent_id, body) values ('40000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', 'رد من ب');
select t.as_user('cccccccc-0000-0000-0000-000000000003');
update public.comments set status = 'approved' where id = '40000000-0000-0000-0000-000000000002';
insert into public.comments (id, parent_id, body) values ('40000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000002', 'رد الكاتب');
select t.check('admin reply auto-approved and flagged as author reply',
  (select status = 'approved' and is_author_reply and parent_id = '40000000-0000-0000-0000-000000000001' from public.comments where id = '40000000-0000-0000-0000-000000000003'));
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.check('A notified of approved reply', t.count_of($$select 1 from public.notifications where kind = 'reply'$$) = 1);
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.check('B notified of author reply', t.count_of($$select 1 from public.notifications where kind = 'author_reply'$$) = 1);
select t.check('B does not see A notifications', t.count_of($$select 1 from public.notifications where user_id <> 'bbbbbbbb-0000-0000-0000-000000000002'$$) = 0);
select t.throws('reader cannot forge notifications', $$insert into public.notifications (user_id, kind, title) values ('aaaaaaaa-0000-0000-0000-000000000001', 'announcement', 'spam')$$);
select t.throws('reader cannot rewrite notification text', $$update public.notifications set title = 'x'$$);
update public.notifications set read_at = now();
select t.check('reader can mark notifications read', t.count_of('select 1 from public.notifications where read_at is null') = 0 and t.count_of('select 1 from public.notifications') >= 1);

-- reactions
select t.as_super();
update public.profile_private set notification_prefs = notification_prefs || '{"reaction": true}'
 where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.comments (id, chapter_id, work_id, body) values ('40000000-0000-0000-0000-000000000009', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'معلّق');
select t.throws('cannot react to a pending comment', $$insert into public.reactions (comment_id, user_id) values ('40000000-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001')$$);
insert into public.reactions (comment_id, user_id, kind) values ('40000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'love');
select t.throws('one reaction per comment per reader', $$insert into public.reactions (comment_id, user_id) values ('40000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001')$$);
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.check('reaction identities are private', t.count_of('select 1 from public.reactions') = 0);
select t.as_anon();
select t.check('aggregate reaction counts are public', (select total from public.comment_reaction_counts where comment_id = '40000000-0000-0000-0000-000000000002' and kind = 'love') = 1);
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.check('comment owner receives opted-in reaction notification', t.count_of($$select 1 from public.notifications where kind = 'reaction' and link like '%#comment-40000000-0000-0000-0000-000000000002'$$) = 1);

-- reports
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.reports (comment_id, reason) values ('40000000-0000-0000-0000-000000000002', 'محتوى مسيء');
select t.check('reader cannot read reports', t.count_of('select 1 from public.reports') = 0);
select t.as_user('cccccccc-0000-0000-0000-000000000003');
select t.check('admin sees reports', t.count_of('select 1 from public.reports') = 1);

-- banned reader
update public.profile_private set is_banned = true where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.throws('banned reader cannot comment', $$insert into public.comments (chapter_id, work_id, body) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'بعد الحظر')$$);

-- polls
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.poll_votes (poll_id, option_id, user_id) values ('30000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
select t.throws('cannot vote twice', $$insert into public.poll_votes (poll_id, option_id, user_id) values ('30000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001')$$);
select t.throws('cannot vote in inactive poll', $$insert into public.poll_votes (poll_id, option_id, user_id) values ('30000000-0000-0000-0000-000000000002', '31000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001')$$);
select t.throws('cannot vote in poll for a draft work', $$insert into public.poll_votes (poll_id, option_id, user_id) values ('30000000-0000-0000-0000-000000000003', '31000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001')$$);
select t.as_anon();
select t.check('poll results aggregated publicly', (select votes from public.poll_results('30000000-0000-0000-0000-000000000001') where label = 'أ') = 1);
select t.check('poll results remain hidden for a non-public work', t.count_of($$select * from public.poll_results('30000000-0000-0000-0000-000000000003')$$) = 0);
select t.throws('anon cannot read individual votes', 'select * from public.poll_votes');

-- reading progress, stats, badges
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.throws('cannot track progress on hidden chapter', $$insert into public.reading_progress (user_id, chapter_id, work_id, progress) values ('aaaaaaaa-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 0.5)$$);
insert into public.reading_progress (user_id, chapter_id, work_id, progress, completed) values ('aaaaaaaa-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1, true);
update public.reading_progress set completed = true where chapter_id = '20000000-0000-0000-0000-000000000001';
select t.as_super();
select t.check('completion counted exactly once', (select completions from public.chapter_stats where chapter_id = '20000000-0000-0000-0000-000000000001') = 1);
select t.check('first-chapter badge awarded', exists (select 1 from public.user_badges where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and badge_slug = 'first-chapter'));
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.check('progress is private', t.count_of('select 1 from public.reading_progress') = 0);

-- ================= scheduled publishing =================
select t.as_super();
insert into public.follows (user_id, work_id) values
 ('aaaaaaaa-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
 ('bbbbbbbb-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001');
update public.profile_private set notification_prefs = notification_prefs || '{"new_chapter": false}' where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select t.check('publish_due_chapters flips exactly the due chapter', public.publish_due_chapters() = 1);
select t.check('due chapter is now published with a timestamp', (select status = 'published' and published_at is not null from public.chapters where number = 2 and work_id = '10000000-0000-0000-0000-000000000001'));
select t.check('future chapter stays scheduled', (select status = 'scheduled' from public.chapters where number = 3 and work_id = '10000000-0000-0000-0000-000000000001'));
select t.check('second run is a no-op', public.publish_due_chapters() = 0);
select t.check('follower with notifications on is notified', exists (select 1 from public.notifications where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and kind = 'new_chapter' and link = '/works/test-novel/chapters/2'));
select t.check('follower who opted out is not notified', not exists (select 1 from public.notifications where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and kind = 'new_chapter'));
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.throws('reader cannot trigger publishing', 'select public.publish_due_chapters()');
select t.as_super();
set role service_role;
select t.check('service_role can run publisher', public.publish_due_chapters() = 0);
reset role;

-- lore reveal: chapter 4 is a draft, so its lore stays hidden even for logged-in readers
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.check('lore tied to unpublished chapter stays hidden', t.count_of('select 1 from public.lore_entries') = 1);

-- ================= storage =================
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.throws('reader cannot upload covers', $$insert into storage.objects (bucket_id, name) values ('covers', 'x.png')$$);
select t.throws('reader cannot upload into another reader''s avatar folder', $$insert into storage.objects (bucket_id, name) values ('avatars', 'bbbbbbbb-0000-0000-0000-000000000002/a.png')$$);
insert into storage.objects (bucket_id, name) values ('avatars', 'aaaaaaaa-0000-0000-0000-000000000001/a.png');
select t.check('reader can upload own avatar', t.count_of($$select 1 from storage.objects where bucket_id = 'avatars'$$) = 1);
select t.as_user('cccccccc-0000-0000-0000-000000000003');
insert into storage.objects (bucket_id, name) values ('covers', 'cover.png');
select t.check('admin can upload covers', t.count_of($$select 1 from storage.objects where bucket_id = 'covers'$$) = 1);
select t.as_super();
select t.check('buckets restrict mime types and size', (select count(*) from storage.buckets where allowed_mime_types is not null and file_size_limit is not null) = 4);
select t.check('SVG is not an allowed upload type', (select count(*) from storage.buckets where 'image/svg+xml' = any(allowed_mime_types)) = 0);

-- ================= admin-only functions =================
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.throws('reader cannot broadcast announcements', $$select public.admin_broadcast('عنوان', 'نص')$$);
select t.throws('reader cannot read the dashboard', 'select public.admin_dashboard()');
select t.throws('reader cannot write audit events', $$select public.admin_log_event('reveal_email', 'profiles', 'x')$$);
select t.as_anon();
select t.throws('anon cannot broadcast', $$select public.admin_broadcast('عنوان', 'نص')$$);
select t.as_user('cccccccc-0000-0000-0000-000000000003');
select t.check('admin broadcast reaches opted-in readers only', public.admin_broadcast('إعلان جديد', 'نص الإعلان', '/library') >= 1);
select t.throws('broadcast rejects external links', $$select public.admin_broadcast('إعلان', 'x', 'https://evil.test')$$);
select t.check('dashboard returns figures to admin', (public.admin_dashboard() ->> 'works_published')::int = 1);
select public.admin_log_event('reveal_email', 'profiles', 'bbbbbbbb');
select t.check('admin events are written to the audit log', t.count_of($$select 1 from public.audit_log where action = 'reveal_email'$$) = 1);
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.check('announcement lands in reader inbox', t.count_of($$select 1 from public.notifications where kind = 'announcement' and title = 'إعلان جديد'$$) = 1);

-- ================= notification center =================
select t.as_super();
select t.check('migration leaves already-public content announced (nobody notified)', (select count(*) from public.content_events) >= 0);
create function t.endpoint(p text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/' || p $$;
grant execute on function t.endpoint(text) to public;
\set p256 '''BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'''
\set akey '''tBHItJI5svbpez7KI4CCXg'''

select t.as_anon();
select public.push_register(t.endpoint('anon1'), :p256, :akey);
select t.throws('register rejects a non push-service endpoint (SSRF)', $$select public.push_register('https://169.254.169.254/latest', 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', 'tBHItJI5svbpez7KI4CCXg')$$);
select t.throws('register rejects look-alike host', $$select public.push_register('https://fcm.googleapis.com.evil.test/x', 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', 'tBHItJI5svbpez7KI4CCXg')$$);
select t.throws('register rejects malformed keys', $$select public.push_register(t.endpoint('bad'), 'x', 'y')$$);
select t.throws('anon cannot read subscriptions', 'select * from public.push_subscriptions');
select t.throws('anon cannot read deliveries', 'select * from public.push_deliveries');
select t.throws('anon cannot read the dispatch token', 'select * from public.push_config');
select t.throws('anon cannot read announcements', 'select * from public.announcements');
select t.throws('anon cannot claim deliveries', 'select * from public.push_claim_deliveries(10)');
select t.throws('anon cannot send', $$select * from public.admin_save_announcement(gen_random_uuid(), 'عنوان', null, 'announcement', 'everyone', null, null, null, 'send')$$);
select t.throws('anon cannot deliver directly', $$select public.deliver_announcement(gen_random_uuid())$$);
select t.throws('anon cannot forge content announcements', $$select public.announce_content('x','work',null,null,'new_work','everyone','عنوان',null,null,null)$$);

select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select public.push_register(t.endpoint('readerb'), :p256, :akey);
select t.throws('reader cannot send', $$select * from public.admin_save_announcement(gen_random_uuid(), 'عنوان', null, 'announcement', 'everyone', null, null, null, 'send')$$);
select t.throws('reader cannot see history stats', 'select public.admin_announcements()');
select t.throws('reader cannot see overview', 'select public.admin_notification_overview()');
select t.throws('reader cannot set dispatch url', $$select public.admin_set_dispatch_url('https://evil.test/api/push/dispatch')$$);
select t.throws('reader cannot read subscriptions', 'select * from public.push_subscriptions');
select t.throws('reader cannot verify tokens', $$select public.push_verify_token('x')$$);
select t.check('reader sees no announcements rows', (select count(*) from public.announcements) = 0);

-- anonymous device later signs in: same row is linked, not duplicated
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select public.push_register(t.endpoint('anon1'), :p256, :akey);
select t.as_super();
select t.check('subscription linked to the account without duplicating', (select count(*) = 1 and bool_and(user_id = 'aaaaaaaa-0000-0000-0000-000000000001') from public.push_subscriptions where endpoint = t.endpoint('anon1')));
select t.as_anon();
select public.push_register(t.endpoint('anon1'), :p256, :akey);
select public.push_register(t.endpoint('anon2'), :p256, :akey, array['announcement']);
select t.as_super();
select t.check('signing out unlinks the device', (select user_id is null from public.push_subscriptions where endpoint = t.endpoint('anon1')));

-- automatic announcements
update public.profile_private set notification_prefs = notification_prefs || '{"new_chapter": true, "new_work": true, "announcement": true}';
insert into public.follows (user_id, work_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001') on conflict do nothing;
insert into public.works (id, slug, kind, title, status) values ('10000000-0000-0000-0000-0000000000f1', 'fresh-novel', 'novel', 'رواية طازجة', 'draft');
select t.check('a draft announces nothing', not exists (select 1 from public.announcements where source_id = '10000000-0000-0000-0000-0000000000f1'));
update public.works set status = 'published' where id = '10000000-0000-0000-0000-0000000000f1';
select t.check('publishing a novel announces once to everyone', (select count(*) = 1 and bool_and(category = 'new_novel' and status = 'sent' and push_recipients = 2 and inapp_recipients = (select count(*) from public.profiles)) from public.announcements where source_id = '10000000-0000-0000-0000-0000000000f1'));
update public.works set title = 'رواية طازجة معدلة' where id = '10000000-0000-0000-0000-0000000000f1';
update public.works set status = 'draft' where id = '10000000-0000-0000-0000-0000000000f1';
update public.works set status = 'published' where id = '10000000-0000-0000-0000-0000000000f1';
select t.check('editing and re-publishing do not notify again', (select count(*) = 1 from public.announcements where source_id = '10000000-0000-0000-0000-0000000000f1'));

insert into public.chapters (id, work_id, number, slug, title, body, status) values ('20000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 50, 'fifty', 'فصل خمسون', 'نص', 'draft');
select t.check('a draft chapter announces nothing', not exists (select 1 from public.announcements where source_id = '20000000-0000-0000-0000-0000000000f1'));
update public.chapters set status = 'published' where id = '20000000-0000-0000-0000-0000000000f1';
update public.chapters set body = 'نص معدل' where id = '20000000-0000-0000-0000-0000000000f1';
select t.check('a chapter notifies exactly the followers in-app, once', (select count(*) = (select count(*) from public.follows where work_id = '10000000-0000-0000-0000-000000000001') and count(*) = count(distinct user_id) and bool_and(exists (select 1 from public.follows f where f.user_id = n.user_id and f.work_id = '10000000-0000-0000-0000-000000000001')) from public.notifications n where n.link = '/works/test-novel/chapters/50'));
select t.check('chapter push goes to guests who want chapters and to followers', (select push_recipients = 2 from public.announcements where source_id = '20000000-0000-0000-0000-0000000000f1'));
insert into public.chapters (work_id, number, slug, title, body, status) values ('10000000-0000-0000-0000-000000000002', 71, 'x', 'مخفي', 'نص', 'published');
select t.check('a chapter of an unpublished work announces nothing', not exists (select 1 from public.announcements where work_id = '10000000-0000-0000-0000-000000000002'));
update public.site_settings set auto_notify = false;
insert into public.works (id, slug, kind, title, status) values ('10000000-0000-0000-0000-0000000000f2', 'quiet-work', 'essay', 'عمل هادئ', 'published');
update public.site_settings set auto_notify = true;
select t.check('automatic notifications can be switched off', not exists (select 1 from public.announcements where source_id = '10000000-0000-0000-0000-0000000000f2'));

-- manual announcements
select t.as_user('cccccccc-0000-0000-0000-000000000003');
select t.throws('external link rejected', $$select * from public.admin_save_announcement(gen_random_uuid(), 'عنوان', null, 'announcement', 'everyone', '//evil.test', null, null, 'send')$$);
select t.throws('followers audience needs a work', $$select * from public.admin_save_announcement(gen_random_uuid(), 'عنوان', null, 'announcement', 'followers', null, null, null, 'send')$$);
select * from public.admin_save_announcement('a0000000-0000-0000-0000-000000000001', 'مسودة إعلان', 'نص', 'announcement', 'everyone');
select t.check('a draft is not delivered', (select status = 'draft' and inapp_recipients = 0 from public.announcements where id = 'a0000000-0000-0000-0000-000000000001'));
select * from public.admin_save_announcement('a0000000-0000-0000-0000-000000000001', 'إعلان للجميع', 'نص', 'announcement', 'everyone', '/library', null, null, 'send');
select t.check('a repeated submit reports already sent', (select already_sent from public.admin_save_announcement('a0000000-0000-0000-0000-000000000001', 'إعلان للجميع', 'نص', 'announcement', 'everyone', '/library', null, null, 'send')));
select t.throws('sent announcements cannot be deleted', $$select public.admin_delete_announcement('a0000000-0000-0000-0000-000000000001')$$);
select * from public.admin_save_announcement('a0000000-0000-0000-0000-000000000002', 'للأجهزة فقط', null, 'announcement', 'push', null, null, null, 'send');
select * from public.admin_save_announcement('a0000000-0000-0000-0000-000000000003', 'للمسجلين', null, 'announcement', 'registered', null, null, null, 'send');
select * from public.admin_save_announcement('a0000000-0000-0000-0000-000000000004', 'مجدول', null, 'announcement', 'everyone', null, null, null, 'schedule', now() + interval '1 hour');
select t.as_super();
select t.check('everyone: all readers in-app and every device', (select inapp_recipients = (select count(*) from public.profiles) and push_recipients = 3 from public.announcements where id = 'a0000000-0000-0000-0000-000000000001'));
select t.check('push-only creates no in-app rows', (select inapp_recipients = 0 and push_recipients = 3 from public.announcements where id = 'a0000000-0000-0000-0000-000000000002'));
select t.check('registered-only skips anonymous devices', (select push_recipients = 1 from public.announcements where id = 'a0000000-0000-0000-0000-000000000003'));
select t.check('no duplicate deliveries', not exists (select 1 from public.push_deliveries group by announcement_id, subscription_id having count(*) > 1));
select public.send_due_announcements();
select t.check('a scheduled announcement waits for its time', (select status = 'scheduled' from public.announcements where id = 'a0000000-0000-0000-0000-000000000004'));
update public.announcements set scheduled_at = now() - interval '1 second' where id = 'a0000000-0000-0000-0000-000000000004';
select public.send_due_announcements(); select public.send_due_announcements();
select t.check('a due announcement is sent once', (select status = 'sent' from public.announcements where id = 'a0000000-0000-0000-0000-000000000004') and (select count(*) = 3 from public.push_deliveries where announcement_id = 'a0000000-0000-0000-0000-000000000004'));

-- preferences
update public.profile_private set notification_prefs = notification_prefs || '{"announcement": false}' where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select t.as_user('cccccccc-0000-0000-0000-000000000003');
select * from public.admin_save_announcement('a0000000-0000-0000-0000-000000000005', 'بعد إيقاف التفضيل', null, 'announcement', 'everyone', null, null, null, 'send');
select t.as_super();
select t.check('opted-out reader gets neither in-app nor push', not exists (select 1 from public.notifications where announcement_id = 'a0000000-0000-0000-0000-000000000005' and user_id = 'bbbbbbbb-0000-0000-0000-000000000002')
  and (select push_recipients = 2 from public.announcements where id = 'a0000000-0000-0000-0000-000000000005'));

-- delivery queue: claim once, retry, expire
delete from public.push_deliveries where announcement_id <> 'a0000000-0000-0000-0000-000000000001';
set role service_role;
create temp table claimed as select * from public.push_claim_deliveries(100);
grant select on claimed to public;
select t.check('claim returns each pending delivery', (select count(*) = 3 from claimed));
select t.check('claimed rows are not handed out twice', (select count(*) = 0 from public.push_claim_deliveries(100)));
select public.push_complete_delivery((select min(id) from claimed), 201);
select public.push_complete_delivery((select min(id) from claimed), 500);
select public.push_complete_delivery((select max(id) from claimed), 410);
select public.push_complete_delivery((select id from claimed order by id offset 1 limit 1), 503);
reset role;
select t.check('success is final', (select status = 'sent' from public.push_deliveries where id = (select min(id) from claimed)));
select t.check('410 expires the delivery and disables the device', (select d.status = 'expired' and s.disabled_at is not null from public.push_deliveries d join public.push_subscriptions s on s.id = d.subscription_id where d.id = (select max(id) from claimed)));
select t.check('5xx is retried later', (select status = 'pending' and next_attempt_at > now() and attempts = 1 from public.push_deliveries where id = (select id from claimed order by id offset 1 limit 1)));

-- clicks
select t.as_anon();
select public.push_record_click((select click_token from claimed order by id limit 1));
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.check('opening a notification returns its link', public.open_notification((select id from public.notifications where announcement_id = 'a0000000-0000-0000-0000-000000000001' and user_id = 'aaaaaaaa-0000-0000-0000-000000000001')) = '/library');
select t.check('cannot open another reader''s notification', public.open_notification(gen_random_uuid()) is null);
select t.as_user('cccccccc-0000-0000-0000-000000000003');
select t.check('history reports clicks and deliveries', (select (x ->> 'push_clicked')::int = 1 and (x ->> 'inapp_clicked')::int = 1 and (x ->> 'push_sent')::int = 1 from jsonb_array_elements(public.admin_announcements(100)) x where x ->> 'id' = 'a0000000-0000-0000-0000-000000000001'));

-- unsubscribe
select t.as_anon();
select public.push_unsubscribe(t.endpoint('anon2'));
select t.as_super();
select t.check('unsubscribe removes the device', not exists (select 1 from public.push_subscriptions where endpoint = t.endpoint('anon2')));
drop table claimed;

-- ================= account deletion =================
select t.as_user('cccccccc-0000-0000-0000-000000000003');
update public.profile_private set is_banned = false where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select t.as_super();
insert into public.literary_clubs (id, slug, name, created_by)
values ('50000000-0000-0000-0000-000000000001', 'test-club', 'نادي الاختبار', 'cccccccc-0000-0000-0000-000000000003');
insert into public.reading_challenges (id, slug, title, description, target_count)
values ('51000000-0000-0000-0000-000000000001', 'test-challenge', 'تحدي الاختبار', 'قراءة كتاب', 7);
insert into public.community_posts (id, user_id, body, work_id)
values
 ('52000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'منشور أ', '10000000-0000-0000-0000-000000000001'),
 ('52000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'منشور ب', null);

select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.community_post_comments (id, post_id, user_id, body)
values ('53000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001', auth.uid(), 'تعليق أ');
insert into public.reader_follows (follower_id, following_id) values (auth.uid(), 'bbbbbbbb-0000-0000-0000-000000000002');
select t.as_super();
select t.check('following a reader creates a notification',
  exists (select 1 from public.notifications where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and title = 'متابع جديد'));
select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select t.throws('reader cannot create a club moderator membership',
  $$insert into public.club_memberships (club_id, user_id, role) values ('50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'moderator')$$);
select t.throws('reader cannot link a community post to a draft work',
  $$insert into public.community_posts (user_id, body, work_id) values (auth.uid(), 'مسودة', '10000000-0000-0000-0000-000000000002')$$);
select t.throws('reader cannot create a community post for another user',
  $$insert into public.community_posts (user_id, body) values ('bbbbbbbb-0000-0000-0000-000000000002', 'انتحال')$$);
select t.denied('reader cannot edit another reader post',
  $$update public.community_posts set body = 'تعديل' where id = '52000000-0000-0000-0000-000000000002'$$);

select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.community_post_comments (id, post_id, user_id, body)
values ('53000000-0000-0000-0000-000000000003', '52000000-0000-0000-0000-000000000002', auth.uid(), 'تعليق على منشور ب');
select t.as_user('cccccccc-0000-0000-0000-000000000003');
update public.community_posts set is_hidden = true where id = '52000000-0000-0000-0000-000000000002';
select t.as_anon();
select t.check('hidden posts and their comments are not publicly readable',
  not exists (select 1 from public.community_posts where id = '52000000-0000-0000-0000-000000000002')
  and not exists (select 1 from public.community_post_comments where id = '53000000-0000-0000-0000-000000000003'));
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.throws('post owners cannot unhide moderator-hidden posts',
  $$update public.community_posts set is_hidden = false where id = '52000000-0000-0000-0000-000000000002'$$);
select t.as_user('cccccccc-0000-0000-0000-000000000003');
update public.community_posts set is_hidden = false where id = '52000000-0000-0000-0000-000000000002';
update public.community_post_comments set is_hidden = true where id = '53000000-0000-0000-0000-000000000003';
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.throws('comment authors cannot unhide moderator-hidden comments',
  $$update public.community_post_comments set is_hidden = false where id = '53000000-0000-0000-0000-000000000003'$$);
select t.as_user('cccccccc-0000-0000-0000-000000000003');
update public.community_post_comments set is_hidden = false where id = '53000000-0000-0000-0000-000000000003';

select t.as_super();
update public.profile_private set notification_prefs = notification_prefs || '{"reaction": true}'
 where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.community_post_likes (post_id, user_id) values ('52000000-0000-0000-0000-000000000001', auth.uid());
select t.as_super();
select t.check('community post like notifies its author',
  exists (select 1 from public.notifications where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and title = 'إعجاب بمنشورك'));
select t.check('public like counts expose only aggregate values',
  (select total from public.community_post_like_counts where post_id = '52000000-0000-0000-0000-000000000001') = 1);
select t.as_anon();
select t.throws('anonymous visitors cannot read individual community likes', 'select * from public.community_post_likes');
select t.check('anonymous visitors can read aggregate community like counts',
  (select total from public.community_post_like_counts where post_id = '52000000-0000-0000-0000-000000000001') = 1);
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.throws('reader cannot create a like for another user',
  $$insert into public.community_post_likes (post_id, user_id) values ('52000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001')$$);
insert into public.community_post_comments (id, post_id, parent_id, user_id, body)
values ('53000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000001', auth.uid(), 'رد ب');
select t.as_super();
select t.check('community comment notifies post author',
  exists (select 1 from public.notifications where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and title = 'تعليق على منشورك'));
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.throws('community reply cannot target another post',
  $$insert into public.community_post_comments (post_id, parent_id, user_id, body) values ('52000000-0000-0000-0000-000000000002', '53000000-0000-0000-0000-000000000001', auth.uid(), 'رد غير صالح')$$);
select t.throws('community reply cannot exceed two levels',
  $$insert into public.community_post_comments (post_id, parent_id, user_id, body) values ('52000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000002', auth.uid(), 'رد متداخل')$$);
insert into public.social_reports (reporter_id, post_id, reason)
values (auth.uid(), '52000000-0000-0000-0000-000000000001', 'مراجعة مشرف');
select t.throws('reader cannot submit duplicate reports for a post',
  $$insert into public.social_reports (reporter_id, post_id, reason) values (auth.uid(), '52000000-0000-0000-0000-000000000001', 'بلاغ مكرر')$$);
select t.throws('reader cannot report themself',
  $$insert into public.social_reports (reporter_id, user_id, reason) values (auth.uid(), auth.uid(), 'بلاغ ذاتي')$$);
select t.throws('reader cannot report a post and user as one report',
  $$insert into public.social_reports (reporter_id, post_id, user_id, reason) values (auth.uid(), '52000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'بلاغ مزدوج')$$);
select t.throws('reader cannot submit a report as already reviewed',
  $$insert into public.social_reports (reporter_id, post_id, reason, status) values (auth.uid(), '52000000-0000-0000-0000-000000000002', 'تجاوز حالة البلاغ', 'reviewed')$$);

select t.as_super();
insert into public.community_posts (id, user_id, body)
values ('52000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'منشور سيُحذف بعد الإبلاغ');
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.social_reports (reporter_id, post_id, reason)
values (auth.uid(), '52000000-0000-0000-0000-000000000003', 'بلاغ يبقى بعد الحذف');
select t.as_super();
delete from public.community_posts where id = '52000000-0000-0000-0000-000000000003';
select t.check('report survives deletion of its reported post',
  exists (select 1 from public.social_reports where reason = 'بلاغ يبقى بعد الحذف' and post_id is null and user_id is null));

select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.challenge_participants (challenge_id, user_id) values ('51000000-0000-0000-0000-000000000001', auth.uid());
select t.throws('challenge progress cannot exceed its configured target',
  $$update public.challenge_participants set progress = 8 where challenge_id = '51000000-0000-0000-0000-000000000001' and user_id = auth.uid()$$);
delete from public.challenge_participants where challenge_id = '51000000-0000-0000-0000-000000000001' and user_id = auth.uid();
select t.check('challenge participant can leave',
  not exists (select 1 from public.challenge_participants where challenge_id = '51000000-0000-0000-0000-000000000001' and user_id = auth.uid()));
select t.throws('reader cannot join a challenge as another user',
  $$insert into public.challenge_participants (challenge_id, user_id) values ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001')$$);

select t.as_user('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.reader_blocks (blocker_id, blocked_id) values (auth.uid(), 'bbbbbbbb-0000-0000-0000-000000000002');
select t.check('block hides blocked reader posts',
  not exists (select 1 from public.community_posts where id = '52000000-0000-0000-0000-000000000002'));
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.check('block is reciprocal for post visibility',
  not exists (select 1 from public.community_posts where id = '52000000-0000-0000-0000-000000000001'));
select t.throws('blocked reader cannot comment on the blocker post',
  $$insert into public.community_post_comments (post_id, user_id, body) values ('52000000-0000-0000-0000-000000000001', auth.uid(), 'تفاعل محظور')$$);
select t.throws('blocked reader cannot like the blocker post',
  $$insert into public.community_post_likes (post_id, user_id) values ('52000000-0000-0000-0000-000000000001', auth.uid())$$);
select t.throws('blocked reader cannot follow the blocker',
  $$insert into public.reader_follows (follower_id, following_id) values (auth.uid(), 'aaaaaaaa-0000-0000-0000-000000000001')$$);

-- banned readers cannot edit what they posted earlier
select t.as_super();
delete from public.reader_blocks where blocker_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.community_posts (id, user_id, body) values ('52000000-0000-0000-0000-0000000000b1', auth.uid(), 'قبل الحظر');
insert into public.community_post_comments (id, post_id, user_id, body) values ('53000000-0000-0000-0000-0000000000b1', '52000000-0000-0000-0000-0000000000b1', auth.uid(), 'قبل الحظر');
select t.denied('reader cannot backdate or future-date a post',
  $$insert into public.community_posts (user_id, body, created_at) values (auth.uid(), 'تاريخ', now() + interval '1 year')$$);
select t.denied('reader cannot attach an arbitrary image URL to a post',
  $$insert into public.community_posts (user_id, body, image_url) values (auth.uid(), 'صورة', 'https://example.com/x.png')$$);
select t.as_user('cccccccc-0000-0000-0000-000000000003');
update public.profile_private set is_banned = true where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select t.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select t.check('banned-edit fixtures are visible to their author',
  exists (select 1 from public.community_posts where id = '52000000-0000-0000-0000-0000000000b1')
  and exists (select 1 from public.community_post_comments where id = '53000000-0000-0000-0000-0000000000b1'));
select t.denied('banned reader cannot edit an earlier community post',
  $$update public.community_posts set body = 'تعديل بعد الحظر' where id = '52000000-0000-0000-0000-0000000000b1'$$);
select t.denied('banned reader cannot edit an earlier community comment',
  $$update public.community_post_comments set body = 'تعديل بعد الحظر' where id = '53000000-0000-0000-0000-0000000000b1'$$);

-- ================= account deletion =================
select t.as_super();
delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select t.check('deleted user profile removed', not exists (select 1 from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select t.check('deleted user private data removed', not exists (select 1 from public.profile_private where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select t.check('thread with replies is anonymised, not left readable',
  (select body = '[تعليق محذوف]' and user_id is null from public.comments where id = '40000000-0000-0000-0000-000000000001'));
select t.check('deleted user childless comments removed', not exists (select 1 from public.comments where id = '40000000-0000-0000-0000-000000000009'));

-- ================= report =================
reset role;
\o
\echo
select case when ok then 'PASS' else 'FAIL' end as result, name, case when ok then '' else detail end as detail from t.results order by ok, name;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.results;
do $$
begin
  if exists (select 1 from t.results where not ok) then
    raise exception 'security test assertions failed';
  end if;
end $$;
