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

async function db() {
  if (!isSupabaseConfigured()) return null;
  return createClient();
}

export async function getAuthor(): Promise<AuthorProfile | null> {
  const s = await db(); if (!s) return null;
  const { data } = await s.from("author_profile").select("*").eq("id", 1).maybeSingle();
  return (data as AuthorProfile) ?? null;
}

export async function getSettings() {
  const s = await db(); if (!s) return null;
  const { data } = await s.from("site_settings").select("*").eq("id", 1).maybeSingle();
  return data as { comments_require_moderation: boolean; community_guidelines: string | null; announcement: string | null } | null;
}

export async function getFeaturedWork(): Promise<Work | null> {
  const s = await db(); if (!s) return null;
  const { data } = await s.from("works").select(WORK_COLS).eq("status", "published").eq("is_featured", true).order("published_at", { ascending: false }).limit(1).maybeSingle();
  if (data) return data as Work;
  const { data: latest } = await s.from("works").select(WORK_COLS).eq("status", "published").order("published_at", { ascending: false }).limit(1).maybeSingle();
  return (latest as Work) ?? null;
}

export async function getRecentWorks(limit = 6): Promise<Work[]> {
  const s = await db(); if (!s) return [];
  const { data } = await s.from("works").select(WORK_COLS).eq("status", "published").order("published_at", { ascending: false }).limit(limit);
  return (data as Work[]) ?? [];
}

export async function getLatestChapters(limit = 5) {
  const s = await db(); if (!s) return [];
  const { data } = await s.from("chapters").select(`${CHAPTER_LIST_COLS}, works!inner(slug, title, status)`)
    .eq("status", "published").order("published_at", { ascending: false }).limit(limit);
  return (data ?? []) as unknown as (Pick<Chapter, "id" | "number" | "title" | "teaser" | "published_at" | "reading_minutes"> & { works: { slug: string; title: string } })[];
}

export async function getUpcoming(limit = 5) {
  const s = await db(); if (!s) return [];
  const { data } = await s.from("upcoming_chapters").select("id, work_id, number, teaser, scheduled_at").order("scheduled_at").limit(limit);
  if (!data?.length) return [];
  const { data: works } = await s.from("works").select("id, slug, title").in("id", data.map((d) => d.work_id));
  const byId = new Map((works ?? []).map((w) => [w.id, w]));
  return data.map((d) => ({ ...d, work: byId.get(d.work_id) ?? null })).filter((d) => d.work);
}

export async function getQuoteOfDay() {
  const s = await db(); if (!s) return null;
  const { data } = await s.rpc("quote_of_day");
  const q = Array.isArray(data) ? data[0] : data;
  if (!q?.id) return null;
  let work: { slug: string; title: string } | null = null;
  if (q.work_id) { const r = await s.from("works").select("slug, title").eq("id", q.work_id).maybeSingle(); work = r.data; }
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
  const { data } = await query.limit(60);
  return (data as Work[]) ?? [];
}

export async function getWork(slug: string): Promise<Work | null> {
  const s = await db(); if (!s) return null;
  const { data } = await s.from("works").select(WORK_COLS).eq("slug", slug).maybeSingle();
  return (data as Work) ?? null;
}

export async function getChapterList(workId: string) {
  const s = await db(); if (!s) return [];
  const { data } = await s.from("chapters").select(CHAPTER_LIST_COLS).eq("work_id", workId).in("status", ["published", "archived", "scheduled"]).order("number");
  const now = Date.now();
  // RLS already hides future-scheduled rows from readers; this keeps admins' public view identical.
  return ((data ?? []) as Omit<Chapter, "body" | "author_note" | "atmosphere_url" | "audio_url">[]).filter(
    (c) => c.status !== "scheduled" || (c.scheduled_at && new Date(c.scheduled_at).getTime() <= now),
  );
}

export async function getChapter(workId: string, number: number): Promise<Chapter | null> {
  const s = await db(); if (!s) return null;
  const { data } = await s.from("chapters").select("*").eq("work_id", workId).eq("number", number).maybeSingle();
  if (!data) return null;
  const c = data as Chapter;
  if (c.status === "draft") return null;
  if (c.status === "scheduled" && (!c.scheduled_at || new Date(c.scheduled_at).getTime() > Date.now())) return null;
  return c;
}

export async function getPoems(workId: string): Promise<Poem[]> {
  const s = await db(); if (!s) return [];
  const { data } = await s.from("poems").select("*").eq("work_id", workId).in("status", ["published", "archived"]).order("position");
  return (data as Poem[]) ?? [];
}

export async function getLore(workId: string) {
  const s = await db(); if (!s) return [];
  const { data } = await s.from("lore_entries").select("*").eq("work_id", workId).in("status", ["published", "archived"]).order("kind").order("position");
  return (data ?? []) as { id: string; kind: string; title: string; body: string | null; image_url: string | null; event_label: string | null; reveal_after_chapter: number }[];
}

export async function getNextUpcoming(workId: string) {
  const s = await db(); if (!s) return null;
  const { data } = await s.from("upcoming_chapters").select("number, teaser, scheduled_at").eq("work_id", workId).order("scheduled_at").limit(1).maybeSingle();
  return data as { number: number; teaser: string | null; scheduled_at: string } | null;
}

export async function getChapterStats(chapterId: string) {
  const s = await db(); if (!s) return null;
  const [{ data: stats }, { count: comments }] = await Promise.all([
    s.from("chapter_stats").select("views, completions").eq("chapter_id", chapterId).maybeSingle(),
    s.from("comments").select("id", { count: "exact", head: true }).eq("chapter_id", chapterId).eq("status", "approved"),
  ]);
  return { views: Number(stats?.views ?? 0), completions: Number(stats?.completions ?? 0), comments: comments ?? 0 };
}

export type CommentRow = {
  id: string; parent_id: string | null; body: string; is_spoiler: boolean; is_featured: boolean; is_author_reply: boolean; status: string;
  created_at: string; user_id: string | null; profiles: { display_name: string; username: string; avatar_url: string | null } | null;
};

export async function getComments(scope: { chapterId?: string; workId?: string }): Promise<{ comments: CommentRow[]; reactions: Record<string, Record<string, number>>; mine: Record<string, string> }> {
  const s = await db(); if (!s) return { comments: [], reactions: {}, mine: {} };
  let q = s.from("comments").select("id, parent_id, body, is_spoiler, is_featured, is_author_reply, status, created_at, user_id, profiles(display_name, username, avatar_url)").order("created_at");
  q = scope.chapterId ? q.eq("chapter_id", scope.chapterId) : q.eq("work_id", scope.workId!).is("chapter_id", null);
  const { data } = await q.limit(300);
  const comments = (data ?? []) as unknown as CommentRow[];
  const ids = comments.map((c) => c.id);
  const reactions: Record<string, Record<string, number>> = {};
  const mine: Record<string, string> = {};
  if (ids.length) {
    const { data: counts } = await s.from("comment_reaction_counts").select("comment_id, kind, total").in("comment_id", ids);
    for (const r of counts ?? []) (reactions[r.comment_id] ??= {})[r.kind] = r.total;
    const { data: own } = await s.from("reactions").select("comment_id, kind").in("comment_id", ids);
    for (const r of own ?? []) mine[r.comment_id] = r.kind;
  }
  return { comments, reactions, mine };
}

export async function getPolls(workId: string, chapterId?: string) {
  const s = await db(); if (!s) return [];
  let q = s.from("polls").select("id, kind, question, closes_at, is_active, chapter_id, poll_options(id, label, position)").eq("work_id", workId).eq("is_active", true);
  if (chapterId) q = q.or(`chapter_id.is.null,chapter_id.eq.${chapterId}`);
  const { data } = await q.order("created_at", { ascending: false });
  const polls = (data ?? []) as unknown as { id: string; kind: string; question: string; closes_at: string | null; poll_options: { id: string; label: string; position: number }[] }[];
  const out = [];
  for (const p of polls) {
    const { data: res } = await s.rpc("poll_results", { p_poll: p.id });
    const { data: mine } = await s.from("poll_votes").select("option_id").eq("poll_id", p.id).maybeSingle();
    out.push({ ...p, results: (res ?? []) as { option_id: string; label: string; votes: number }[], myVote: mine?.option_id ?? null });
  }
  return out;
}

export async function getPredictions(workId: string) {
  const s = await db(); if (!s) return [];
  const { data } = await s.from("predictions").select("id, body, status, created_at, profiles(display_name)").eq("work_id", workId).order("created_at", { ascending: false }).limit(30);
  return (data ?? []) as unknown as { id: string; body: string; status: string; created_at: string; profiles: { display_name: string } | null }[];
}
