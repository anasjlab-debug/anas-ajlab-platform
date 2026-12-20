import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";

export type Work = {
  id: string; slug: string; kind: "novel" | "poetry" | "essay" | "story"; title: string; subtitle: string | null; summary: string | null;
  cover_url: string | null; accent_color: string | null; status: string; is_featured: boolean; is_serialized: boolean;
  keywords: string[]; published_at: string | null; seo_title: string | null; seo_description: string | null;
};
export type Chapter = {
  id: string; work_id: string; number: number; slug: string; title: string; body: string; teaser: string | null; author_note: string | null;
  atmosphere_url: string | null; audio_url: string | null; status: string; scheduled_at: string | null; published_at: string | null; reading_minutes: number;
};
export type Poem = { id: string; work_id: string; position: number; slug: string; title: string; body: string; status: string };
export type AuthorProfile = {
  name_ar: string | null; name_en: string; name_fr: string | null; tagline: string | null; biography: string | null;
  photo_url: string | null; contact_email: string | null; socials: Record<string, string>;
};

const WORK_COLS = "id, slug, kind, title, subtitle, summary, cover_url, accent_color, status, is_featured, is_serialized, keywords, published_at, seo_title, seo_description";
const CHAPTER_LIST_COLS = "id, work_id, number, slug, title, teaser, status, scheduled_at, published_at, reading_minutes";
const COMMENT_COLS = "id, parent_id, body, is_spoiler, is_featured, is_author_reply, status, created_at, user_id, profiles!comments_user_id_fkey(display_name, username, avatar_url)";
const COMMENT_PAGE_SIZE = 20;

function throwOnReadError(error: { message: string } | null, message: string): void {
  if (error) throw new Error(message, { cause: error });
}

async function db() {
  if (!isSupabaseConfigured()) return null;
  return createClient();
}

export async function getAuthor(): Promise<AuthorProfile | null> {
  const s = await db(); if (!s) return null;
  const { data, error } = await s.from("author_profile").select("*").eq("id", 1).maybeSingle();
  throwOnReadError(error, "تعذّر تحميل ملف الكاتب.");
  return (data as AuthorProfile) ?? null;
}

export async function getSettings() {
  const s = await db(); if (!s) return null;
  const { data, error } = await s.from("site_settings").select("*").eq("id", 1).maybeSingle();
  throwOnReadError(error, "تعذّر تحميل إعدادات المنصة.");
  return data as { comments_require_moderation: boolean; community_guidelines: string | null; announcement: string | null } | null;
}

export async function getFeaturedWork(): Promise<Work | null> {
  const s = await db(); if (!s) return null;
  const { data, error } = await s.from("works").select(WORK_COLS).eq("status", "published").eq("is_featured", true).order("published_at", { ascending: false }).limit(1).maybeSingle();
  throwOnReadError(error, "تعذّر تحميل العمل المختار.");
  if (data) return data as Work;
  const { data: latest, error: latestError } = await s.from("works").select(WORK_COLS).eq("status", "published").order("published_at", { ascending: false }).limit(1).maybeSingle();
  throwOnReadError(latestError, "تعذّر تحميل أحدث الأعمال.");
  return (latest as Work) ?? null;
}

export async function getRecentWorks(limit = 6): Promise<Work[]> {
  const s = await db(); if (!s) return [];
  const { data, error } = await s.from("works").select(WORK_COLS).eq("status", "published").order("published_at", { ascending: false }).limit(limit);
  throwOnReadError(error, "تعذّر تحميل الأعمال.");
  return (data as Work[]) ?? [];
}

export async function getLatestChapters(limit = 5) {
  const s = await db(); if (!s) return [];
  const { data, error } = await s.from("chapters").select(`${CHAPTER_LIST_COLS}, works!inner(slug, title, status)`)
    .eq("status", "published").order("published_at", { ascending: false }).limit(limit);
  throwOnReadError(error, "تعذّر تحميل أحدث الفصول.");
  return (data ?? []) as unknown as (Pick<Chapter, "id" | "number" | "title" | "teaser" | "published_at" | "reading_minutes"> & { works: { slug: string; title: string } })[];
}

export async function getUpcoming(limit = 5) {
  const s = await db(); if (!s) return [];
  const { data, error } = await s.from("upcoming_chapters").select("id, work_id, number, teaser, scheduled_at").order("scheduled_at").limit(limit);
  throwOnReadError(error, "تعذّر تحميل مواعيد الفصول.");
  if (!data?.length) return [];
  const { data: works, error: workError } = await s.from("works").select("id, slug, title").in("id", data.map((d) => d.work_id));
  throwOnReadError(workError, "تعذّر تحميل الأعمال المرتبطة بالمواعيد.");
  const byId = new Map((works ?? []).map((w) => [w.id, w]));
  return data.map((d) => ({ ...d, work: byId.get(d.work_id) ?? null })).filter((d) => d.work);
}

export async function getQuoteOfDay() {
  const s = await db(); if (!s) return null;
  const { data, error } = await s.rpc("quote_of_day");
  throwOnReadError(error, "تعذّر تحميل اقتباس اليوم.");
  const q = Array.isArray(data) ? data[0] : data;
  if (!q?.id) return null;
  let work: { slug: string; title: string } | null = null;
  if (q.work_id) {
    const r = await s.from("works").select("slug, title").eq("id", q.work_id).maybeSingle();
    throwOnReadError(r.error, "تعذّر تحميل مصدر الاقتباس.");
    work = r.data;
  }
  return { text: q.text as string, source_note: q.source_note as string | null, work };
}

export async function searchWorks(opts: { q?: string; kind?: string; sort?: string }): Promise<Work[]> {
  const s = await db(); if (!s) return [];
  let query = s.from("works").select(WORK_COLS).in("status", ["published", "archived"]);
  if (opts.kind && ["novel", "poetry", "essay", "story"].includes(opts.kind)) query = query.eq("kind", opts.kind);
  const q = opts.q?.trim().slice(0, 80).replace(/[%,()*\\]/g, " ").trim();
  if (q) query = query.or(`title.ilike.%${q}%,subtitle.ilike.%${q}%,summary.ilike.%${q}%,keywords.cs.{"${q.replace(/"/g, "")}"}`);
  if (opts.sort === "title") query = query.order("title");
  else if (opts.sort === "oldest") query = query.order("published_at", { ascending: true });
  else query = query.order("published_at", { ascending: false });
  const { data, error } = await query.limit(60);
  throwOnReadError(error, "تعذّر البحث في المكتبة.");
  return (data as Work[]) ?? [];
}

export async function getWork(slug: string): Promise<Work | null> {
  const s = await db(); if (!s) return null;
  const { data, error } = await s.from("works").select(WORK_COLS).eq("slug", slug).maybeSingle();
  throwOnReadError(error, "تعذّر تحميل العمل.");
  return (data as Work) ?? null;
}

export async function getChapterList(workId: string) {
  const s = await db(); if (!s) return [];
  const { data, error } = await s.from("chapters").select(CHAPTER_LIST_COLS).eq("work_id", workId).in("status", ["published", "archived", "scheduled"]).order("number");
  throwOnReadError(error, "تعذّر تحميل فهرس الفصول.");
  const now = Date.now();
  // RLS already hides future-scheduled rows from readers; this keeps admins' public view identical.
  return ((data ?? []) as Omit<Chapter, "body" | "author_note" | "atmosphere_url" | "audio_url">[]).filter(
    (c) => c.status !== "scheduled" || (c.scheduled_at && new Date(c.scheduled_at).getTime() <= now),
  );
}

export async function getChapter(workId: string, number: number): Promise<Chapter | null> {
  const s = await db(); if (!s) return null;
  const { data, error } = await s.from("chapters").select("*").eq("work_id", workId).eq("number", number).maybeSingle();
  throwOnReadError(error, "تعذّر تحميل الفصل.");
  if (!data) return null;
  const c = data as Chapter;
  if (c.status === "draft") return null;
  if (c.status === "scheduled" && (!c.scheduled_at || new Date(c.scheduled_at).getTime() > Date.now())) return null;
  return c;
}

export async function getPoems(workId: string): Promise<Poem[]> {
  const s = await db(); if (!s) return [];
  const { data, error } = await s.from("poems").select("*").eq("work_id", workId).in("status", ["published", "archived"]).order("position");
  throwOnReadError(error, "تعذّر تحميل القصائد.");
  return (data as Poem[]) ?? [];
}

export async function getLore(workId: string) {
  const s = await db(); if (!s) return [];
  const { data, error } = await s.from("lore_entries").select("*").eq("work_id", workId).in("status", ["published", "archived"]).order("kind").order("position");
  throwOnReadError(error, "تعذّر تحميل مواد العمل.");
  return (data ?? []) as { id: string; kind: string; title: string; body: string | null; image_url: string | null; event_label: string | null; reveal_after_chapter: number }[];
}

export async function getNextUpcoming(workId: string) {
  const s = await db(); if (!s) return null;
  const { data, error } = await s.from("upcoming_chapters").select("number, teaser, scheduled_at").eq("work_id", workId).order("scheduled_at").limit(1).maybeSingle();
  throwOnReadError(error, "تعذّر تحميل موعد الفصل القادم.");
  return data as { number: number; teaser: string | null; scheduled_at: string } | null;
}

export async function getChapterStats(chapterId: string) {
  const s = await db(); if (!s) return null;
  const [statsResult, commentsResult] = await Promise.all([
    s.from("chapter_stats").select("views, completions").eq("chapter_id", chapterId).maybeSingle(),
    s.from("comments").select("id", { count: "exact", head: true }).eq("chapter_id", chapterId).eq("status", "approved"),
  ]);
  throwOnReadError(statsResult.error, "تعذّر تحميل إحصاءات الفصل.");
  throwOnReadError(commentsResult.error, "تعذّر تحميل عدد التعليقات.");
  const stats = statsResult.data, comments = commentsResult.count;
  return { views: Number(stats?.views ?? 0), completions: Number(stats?.completions ?? 0), comments: comments ?? 0 };
}

export type CommentRow = {
  id: string; parent_id: string | null; body: string; is_spoiler: boolean; is_featured: boolean; is_author_reply: boolean; status: string;
  created_at: string; user_id: string | null; profiles: { display_name: string; username: string; avatar_url: string | null } | null;
};

export async function getComments(
  scope: { chapterId?: string; workId?: string },
  requestedPage = 1,
): Promise<{ comments: CommentRow[]; reactions: Record<string, Record<string, number>>; mine: Record<string, string>; page: number; pageCount: number; total: number }> {
  const empty = { comments: [], reactions: {}, mine: {}, page: 1, pageCount: 1, total: 0 };
  const s = await db(); if (!s) return empty;
  if (!scope.chapterId && !scope.workId) throw new Error("تعذّر تحديد موضع النقاش.");

  const fetchRootPage = (page: number) => {
    let query = s.from("comments").select(COMMENT_COLS, { count: "exact" }).is("parent_id", null);
    query = scope.chapterId ? query.eq("chapter_id", scope.chapterId) : query.eq("work_id", scope.workId!).is("chapter_id", null);
    return query.order("created_at", { ascending: false }).range((page - 1) * COMMENT_PAGE_SIZE, page * COMMENT_PAGE_SIZE - 1);
  };
  const fetchTotal = () => {
    let query = s.from("comments").select("id", { count: "exact", head: true });
    query = scope.chapterId ? query.eq("chapter_id", scope.chapterId) : query.eq("work_id", scope.workId!).is("chapter_id", null);
    return query;
  };
  const pageRequested = Number.isFinite(requestedPage) ? Math.min(10000, Math.max(1, Math.trunc(requestedPage))) : 1;
  const [rootsResult, totalResult] = await Promise.all([
    fetchRootPage(pageRequested),
    fetchTotal(),
  ]);
  throwOnReadError(rootsResult.error, "تعذّر تحميل النقاش.");
  throwOnReadError(totalResult.error, "تعذّر تحميل عدد التعليقات.");
  const pageCount = Math.max(1, Math.ceil((rootsResult.count ?? 0) / COMMENT_PAGE_SIZE));
  const page = Math.min(pageRequested, pageCount);
  const finalRoots = page === pageRequested ? rootsResult : await fetchRootPage(page);
  throwOnReadError(finalRoots.error, "تعذّر تحميل النقاش.");
  const roots = (finalRoots.data ?? []) as unknown as CommentRow[];
  const rootIds = roots.map((comment) => comment.id);
  let replies: CommentRow[] = [];
  if (rootIds.length) {
    const replyResult = await s.from("comments").select(COMMENT_COLS).in("parent_id", rootIds).order("created_at").limit(500);
    throwOnReadError(replyResult.error, "تعذّر تحميل ردود النقاش.");
    replies = (replyResult.data ?? []) as unknown as CommentRow[];
  }
  const comments = [...roots, ...replies];
  const ids = comments.map((c) => c.id);
  const reactions: Record<string, Record<string, number>> = {};
  const mine: Record<string, string> = {};
  if (ids.length) {
    const { data: counts, error: countError } = await s.from("comment_reaction_counts").select("comment_id, kind, total").in("comment_id", ids);
    throwOnReadError(countError, "تعذّر تحميل تفاعلات التعليقات.");
    for (const r of counts ?? []) (reactions[r.comment_id] ??= {})[r.kind] = r.total;
    const { data: authData } = await s.auth.getUser();
    const { data: own, error: ownError } = authData.user
      ? await s.from("reactions").select("comment_id, kind").in("comment_id", ids)
      : { data: [], error: null };
    throwOnReadError(ownError, "تعذّر تحميل تفاعلاتك.");
    for (const r of own ?? []) mine[r.comment_id] = r.kind;
  }
  return { comments, reactions, mine, page, pageCount, total: totalResult.count ?? 0 };
}

export async function getPolls(workId: string, chapterId?: string) {
  const s = await db(); if (!s) return [];
  let q = s.from("polls").select("id, kind, question, closes_at, is_active, chapter_id, poll_options(id, label, position)").eq("work_id", workId).eq("is_active", true);
  if (chapterId) q = q.or(`chapter_id.is.null,chapter_id.eq.${chapterId}`);
  const { data, error } = await q.order("created_at", { ascending: false });
  throwOnReadError(error, "تعذّر تحميل الاستطلاعات.");
  const polls = (data ?? []) as unknown as { id: string; kind: string; question: string; closes_at: string | null; poll_options: { id: string; label: string; position: number }[] }[];
  const out = [];
  const { data: authData } = await s.auth.getUser();
  for (const p of polls) {
    const { data: res, error: resultError } = await s.rpc("poll_results", { p_poll: p.id });
    throwOnReadError(resultError, "تعذّر تحميل نتائج الاستطلاع.");
    const { data: mine, error: voteError } = authData.user
      ? await s.from("poll_votes").select("option_id").eq("poll_id", p.id).maybeSingle()
      : { data: null, error: null };
    throwOnReadError(voteError, "تعذّر تحميل تصويتك.");
    out.push({ ...p, results: (res ?? []) as { option_id: string; label: string; votes: number }[], myVote: mine?.option_id ?? null });
  }
  return out;
}

export async function getPredictions(workId: string) {
  const s = await db(); if (!s) return [];
  const { data, error } = await s.from("predictions").select("id, body, status, created_at, profiles(display_name)").eq("work_id", workId).order("created_at", { ascending: false }).limit(30);
  throwOnReadError(error, "تعذّر تحميل التوقعات.");
  return (data ?? []) as unknown as { id: string; body: string; status: string; created_at: string; profiles: { display_name: string } | null }[];
}
