// TEST TOOL ONLY: a tiny stand-in for the Supabase REST API that serves labelled fixture data
// so the production server can be smoke-tested without a Supabase project. It supports only eq filters.
import http from "node:http";

const now = Date.now();
const iso = (ms) => new Date(now + ms).toISOString();
const work = { id: "10000000-0000-0000-0000-000000000001", slug: "fixture-novel", kind: "novel", title: "رواية تجريبية للاختبار", subtitle: "عنوان فرعي", summary: "ملخص تجريبي.\n\nفقرة ثانية.", cover_url: null, accent_color: "#c5a46d", status: "published", is_featured: true, is_serialized: true, keywords: ["اختبار"], published_at: iso(-86400000), seo_title: null, seo_description: null };
const ch = (n, body = "") => ({ id: `20000000-0000-0000-0000-00000000000${n}`, work_id: work.id, number: n, slug: `chapter-${n}`, title: `الفصل التجريبي ${n}`, body, teaser: "تشويقة تجريبية", author_note: "كلمة تجريبية", atmosphere_url: null, audio_url: null, status: "published", scheduled_at: null, published_at: iso(-3600000 * n), reading_minutes: 2, works: { slug: work.slug, title: work.title, status: "published" } });
const chapters = [ch(1, "الفقرة الأولى من نص الاختبار.\n\n***\n\nالفقرة الثانية بعد فاصل المشهد."), ch(2, "نص الفصل الثاني.")];
const comment = (id, parent) => ({ id, parent_id: parent, body: "تعليق تجريبي <script>alert(1)</script>", is_spoiler: id.endsWith("2"), is_featured: false, is_author_reply: !!parent, status: "approved", created_at: iso(-60000), user_id: "aaaaaaaa-0000-0000-0000-000000000001", profiles: { display_name: "قارئ تجريبي", username: "reader-a", avatar_url: null }, works: { slug: work.slug, title: work.title }, chapters: { number: 1, title: "الفصل التجريبي 1" } });
const reader = (id, username, display_name) => ({ id, username, display_name, avatar_url: null, bio: "قارئ يحب الأدب العربي.", favorite_genres: ["رواية"], reading_interests: ["السرد"], favorite_books: ["كتاب تجريبي"], created_at: iso(-86400000 * 12) });
const readerA = reader("aaaaaaaa-0000-0000-0000-000000000001", "reader-a", "قارئ تجريبي");
const readerB = reader("bbbbbbbb-0000-0000-0000-000000000002", "reader-b", "قارئة تجريبية");
const post = { id: "52000000-0000-0000-0000-000000000001", user_id: readerA.id, kind: "experience", body: "أحببت إيقاع الحكاية، وأود أن أسمع كيف قرأتم الفصل الأخير.", work_id: work.id, is_hidden: false, created_at: iso(-1800000), profiles: readerA, works: { slug: work.slug, title: work.title } };
const tables = {
  works: [work], chapters, poems: [], lore_entries: [{ id: "l1", kind: "character", title: "شخصية تجريبية", body: "وصف", image_url: null, event_label: null, reveal_after_chapter: 0 }],
  profiles: [readerA, readerB], community_posts: [post],
  community_post_likes: [{ post_id: post.id, user_id: readerB.id }],
  community_post_like_counts: [{ post_id: post.id, total: 1 }],
  community_post_comments: [{ id: "53000000-0000-0000-0000-000000000001", post_id: post.id, parent_id: null, body: "أتفق معك، الإيقاع يترك مساحة للتأمل.", created_at: iso(-900000), is_hidden: false, profiles: readerB }],
  reader_follows: [], reader_blocks: [],
  literary_clubs: [{ id: "50000000-0000-0000-0000-000000000001", slug: "arabic-novels", name: "رفّ الرواية العربية", description: "نقرأ رواية ونتبادل الانطباعات." }],
  club_memberships: [],
  reading_challenges: [{ id: "51000000-0000-0000-0000-000000000001", slug: "seven-days", title: "قراءة كل يوم", description: "اقرأ قليلًا كل يوم لمدة أسبوع.", target_count: 7, is_active: true, starts_at: iso(-86400000), ends_at: iso(86400000 * 10) }],
  challenge_participants: [],
  social_reports: [],
  user_badges: [],
  author_profile: [{ name_ar: null, name_en: "Anas Ajlab", name_fr: null, tagline: null, biography: null, photo_url: null, contact_email: null, socials: {} }],
  site_settings: [{ comments_require_moderation: true, community_guidelines: null, announcement: null }],
  upcoming_chapters: [{ id: "u1", work_id: work.id, number: 3, teaser: "تلميح عن الفصل القادم", scheduled_at: iso(86400000) }],
  chapter_stats: [{ views: 12, completions: 5 }], comments: [comment("c1", null), comment("c2", null), comment("c3", "c1")],
  comment_reaction_counts: [{ comment_id: "c1", kind: "like", total: 2 }], reactions: [], polls: [], predictions: [], follows: [], favorites: [], reading_progress: [], notifications: [],
};
const rpc = { quote_of_day: [{ id: "q1", text: "اقتباس تجريبي للاختبار", work_id: null, source_note: "للاختبار" }], poll_results: [], record_chapter_view: null, is_admin: false };

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const json = (code, body, extra = {}) => { res.writeHead(code, { "content-type": "application/json", ...extra }); res.end(JSON.stringify(body)); };
  if (url.pathname.startsWith("/auth/v1")) return json(401, { msg: "no session" });
  const m = /^\/rest\/v1\/(rpc\/)?([a-z_]+)/.exec(url.pathname);
  if (!m) return json(404, {});
  if (m[1]) return json(200, rpc[m[2]] ?? null);
  let rows = tables[m[2]];
  if (!rows) return json(404, { message: "unknown table " + m[2] });
  // minimal PostgREST filter support: col=eq.value on columns the fixture row actually has
  for (const [col, expr] of url.searchParams) {
    if (!expr.startsWith("eq.")) continue;
    const val = expr.slice(3);
    rows = rows.filter((r) => !(col in r) || String(r[col]) === val);
  }
  if (req.method === "HEAD") { res.writeHead(200, { "content-range": `0-0/${rows.length}` }); return res.end(); }
  if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) return rows[0] ? json(200, rows[0]) : json(406, { code: "PGRST116", message: "no rows" });
  json(200, rows, { "content-range": `0-${Math.max(0, rows.length - 1)}/${rows.length}` });
}).listen(54321, () => console.log("mock supabase on :54321"));
