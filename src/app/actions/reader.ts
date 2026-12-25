"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { commentSchema, predictionSchema, profileSchema, reportSchema, fieldErrors } from "@/lib/validation";
import { rateLimit } from "@/lib/ratelimit";
import { safeNext } from "@/lib/safe-redirect";
import type { ActionState } from "./result";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");

/** Translates database trigger errors into reader-friendly Arabic. */
function friendly(message: string | undefined): string {
  const m = message ?? "";
  if (/duplicate comment/i.test(m)) return "لقد نشرت هذا التعليق من قبل.";
  if (/too many/i.test(m)) return "أرسلت الكثير في وقت قصير. انتظر قليلًا.";
  if (/account restricted/i.test(m)) return "حسابك مقيّد حاليًا عن المشاركة.";
  if (/poll is closed/i.test(m)) return "هذا الاستطلاع مغلق.";
  if (/duplicate key/i.test(m)) return "تمّ هذا الإجراء من قبل.";
  if (/row-level security|permission denied/i.test(m)) return "لا تملك صلاحية هذا الإجراء.";
  return "حدث خطأ غير متوقع. حاول مرة أخرى.";
}

async function userOrNull() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) throw new Error("تعذّر التحقق من جلسة الدخول.");
  return { supabase, user: data.user };
}

export async function toggleFavorite(workId: string, slug: string): Promise<{ active?: boolean; error?: string }> {
  if (!isId(workId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  const { data: existing, error: readError } = await supabase.from("favorites").select("work_id").eq("work_id", workId).maybeSingle();
  if (readError) return { error: friendly(readError.message) };
  if (existing) {
    const { error } = await supabase.from("favorites").delete().eq("work_id", workId).eq("user_id", user.id).select("work_id").single();
    if (error) return { error: friendly(error.message) };
  }
  else { const { error } = await supabase.from("favorites").insert({ work_id: workId, user_id: user.id }); if (error) return { error: friendly(error.message) }; }
  revalidatePath(`/works/${slug}`); revalidatePath("/account");
  return { active: !existing };
}

export async function toggleFollow(workId: string, slug: string): Promise<{ active?: boolean; error?: string }> {
  if (!isId(workId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  const { data: existing, error: readError } = await supabase.from("follows").select("work_id").eq("work_id", workId).maybeSingle();
  if (readError) return { error: friendly(readError.message) };
  if (existing) {
    const { error } = await supabase.from("follows").delete().eq("work_id", workId).eq("user_id", user.id).select("work_id").single();
    if (error) return { error: friendly(error.message) };
  }
  else { const { error } = await supabase.from("follows").insert({ work_id: workId, user_id: user.id }); if (error) return { error: friendly(error.message) }; }
  revalidatePath(`/works/${slug}`);
  return { active: !existing };
}

/** Called by the reader (throttled client-side). Anonymous readers keep progress in localStorage instead. */
export async function saveProgress(chapterId: string, progress: number, completed: boolean): Promise<{ ok: boolean }> {
  if (!isId(chapterId) || !Number.isFinite(progress)) return { ok: false };
  const { supabase, user } = await userOrNull();
  if (!user) return { ok: false };
  if (!rateLimit(`progress:${user.id}`, 60, 60_000).ok) return { ok: false };
  const { error } = await supabase.from("reading_progress").upsert(
    { user_id: user.id, chapter_id: chapterId, progress: Math.min(1, Math.max(0, progress)), completed },
    { onConflict: "user_id,chapter_id" },
  );
  return { ok: !error };
}

export async function recordView(chapterId: string): Promise<void> {
  if (!isId(chapterId)) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_chapter_view", { p_chapter: chapterId });
  if (error) console.error("Chapter view could not be recorded.");
}

export async function addBookmark(chapterId: string, position: number, note?: string): Promise<{ ok?: boolean; error?: string }> {
  if (!isId(chapterId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  if (!rateLimit(`bm:${user.id}`, 30, 60_000).ok) return { error: friendly("too many") };
  const { error } = await supabase.from("bookmarks").insert({ user_id: user.id, chapter_id: chapterId, position: Math.min(1, Math.max(0, position)), note: note?.slice(0, 300) || null });
  return error ? { error: friendly(error.message) } : { ok: true };
}

export async function removeBookmark(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = text(fd, "id");
  if (!isId(id)) return { error: "طلب غير صالح" };
  const supabase = await createClient();
  const { error } = await supabase.from("bookmarks").delete().eq("id", id).select("id").single();
  if (error) return { error: friendly(error.message) };
  revalidatePath("/account");
  return { ok: "حُذفت العلامة." };
}

export async function postComment(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "سجّل الدخول لتشارك في الحلقة." };
  const parsed = commentSchema.safeParse({ body: text(fd, "body"), isSpoiler: fd.get("isSpoiler") === "on" });
  if (!parsed.success) return { fields: fieldErrors(parsed.error), error: Object.values(fieldErrors(parsed.error))[0] };
  if (!rateLimit(`comment:${user.id}`, 6, 5 * 60_000).ok) return { error: friendly("too many") };

  const chapterId = text(fd, "chapterId"), workId = text(fd, "workId"), parentId = text(fd, "parentId");
  if (!isId(workId) || (chapterId && !isId(chapterId)) || (parentId && !isId(parentId))) return { error: "طلب غير صالح" };

  const { data, error } = await supabase.from("comments")
    .insert({ work_id: workId, chapter_id: chapterId || null, parent_id: parentId || null, body: parsed.data.body, is_spoiler: parsed.data.isSpoiler })
    .select("status").single();
  if (error) return { error: friendly(error.message) };
  revalidatePath(safeNext(text(fd, "path"), "/"));
  return { ok: data.status === "approved" ? "نُشر تعليقك." : "وصل تعليقك، وسيظهر بعد أن يراجعه الكاتب." };
}

export async function react(commentId: string, kind: string): Promise<{ error?: string }> {
  if (!isId(commentId) || !["like", "love", "insight", "moved"].includes(kind)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  if (!rateLimit(`react:${user.id}`, 60, 60_000).ok) return { error: friendly("too many") };
  const { data: existing, error: readError } = await supabase.from("reactions").select("kind").eq("comment_id", commentId).maybeSingle();
  if (readError) return { error: friendly(readError.message) };
  let error;
  if (!existing) ({ error } = await supabase.from("reactions").insert({ comment_id: commentId, user_id: user.id, kind }));
  else if (existing.kind === kind) ({ error } = await supabase.from("reactions").delete().eq("comment_id", commentId).eq("user_id", user.id));
  else ({ error } = await supabase.from("reactions").update({ kind }).eq("comment_id", commentId).eq("user_id", user.id));
  return error ? { error: friendly(error.message) } : {};
}

export async function reportComment(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "سجّل الدخول للإبلاغ." };
  const parsed = reportSchema.safeParse({ reason: text(fd, "reason") });
  if (!parsed.success) return { error: Object.values(fieldErrors(parsed.error))[0] };
  const commentId = text(fd, "commentId");
  if (!isId(commentId)) return { error: "طلب غير صالح" };
  const { error } = await supabase.from("reports").insert({ comment_id: commentId, reason: parsed.data.reason });
  if (error) return { error: /duplicate/i.test(error.message) ? "سبق أن أبلغت عن هذا التعليق." : friendly(error.message) };
  return { ok: "شكرًا، وصل بلاغك إلى الكاتب." };
}

export async function vote(pollId: string, optionId: string, path: string): Promise<{ error?: string }> {
  if (!isId(pollId) || !isId(optionId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  const { error } = await supabase.from("poll_votes").insert({ poll_id: pollId, option_id: optionId, user_id: user.id });
  if (error) return { error: friendly(error.message) };
  revalidatePath(safeNext(path, "/"));
  return {};
}

export async function postPrediction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "سجّل الدخول لتشارك بتوقعك." };
  const parsed = predictionSchema.safeParse({ body: text(fd, "body") });
  if (!parsed.success) return { error: Object.values(fieldErrors(parsed.error))[0] };
  const workId = text(fd, "workId");
  if (!isId(workId)) return { error: "طلب غير صالح" };
  const { data, error } = await supabase.from("predictions").insert({ work_id: workId, body: parsed.data.body }).select("status").single();
  if (error) return { error: friendly(error.message) };
  revalidatePath(safeNext(text(fd, "path"), "/"));
  return { ok: data.status === "approved" ? "نُشر توقعك." : "وصل توقعك وسيظهر بعد المراجعة." };
}

export async function markNotificationsRead(previousState: ActionState, fd: FormData): Promise<ActionState> {
  void previousState;
  if (fd.get("scope") !== "all") return { error: "طلب غير صالح." };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "يلزم تسجيل الدخول." };
  const q = supabase.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("user_id", user.id).is("read_at", null);
  const { error } = await q;
  if (error) return { error: friendly(error.message) };
  revalidatePath("/notifications");
  return { ok: "عُلّمت الإشعارات كمقروءة." };
}

export async function updateProfile(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "يلزم تسجيل الدخول." };
  const parsed = profileSchema.safeParse({
    displayName: text(fd, "displayName"),
    username: text(fd, "username"),
    bio: text(fd, "bio"),
    realName: text(fd, "realName"),
    favoriteGenres: text(fd, "favoriteGenres"),
    readingInterests: text(fd, "readingInterests"),
    favoriteBooks: text(fd, "favoriteBooks"),
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const username = parsed.data.username.toLowerCase();
  const { error } = await supabase.rpc("update_reader_profile_social", {
    p_display_name: parsed.data.displayName,
    p_username: username,
    p_bio: parsed.data.bio || null,
    p_real_name: parsed.data.realName || null,
    p_favorite_genres: parsed.data.favoriteGenres,
    p_reading_interests: parsed.data.readingInterests,
    p_favorite_books: parsed.data.favoriteBooks,
  });
  if (error) return /profiles_username_key|duplicate/i.test(error.message) ? { fields: { username: "اسم المستخدم مستعمل" } } : { error: friendly(error.message) };
  revalidatePath("/account");
  return { ok: "حُفظت التغييرات." };
}

export async function updateNotificationPrefs(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "يلزم تسجيل الدخول." };
  const keys = ["new_chapter", "reply", "author_reply", "reaction", "announcement", "badge", "new_work"];
  const prefs = Object.fromEntries(keys.map((k) => [k, fd.get(k) === "on"]));
  const { error } = await supabase.from("profile_private").update({ notification_prefs: prefs }).eq("user_id", user.id).select("user_id").single();
  if (error) return { error: friendly(error.message) };
  revalidatePath("/account");
  return { ok: "حُفظت تفضيلات الإشعارات." };
}

export async function createCommunityPost(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "يلزم تسجيل الدخول للنشر." };
  const body = text(fd, "body").trim();
  const kind = text(fd, "kind");
  if (body.length < 1 || body.length > 3000) return { error: "النص يجب أن يكون بين حرف واحد و3000 حرف." };
  if (!["thought", "experience", "recommendation", "question", "review", "quotation", "discussion"].includes(kind)) return { error: "اختر نوع منشور صحيحًا." };
  if (!rateLimit(`post:${user.id}`, 12, 10 * 60_000).ok) return { error: friendly("too many") };
  const workId = text(fd, "workId");
  if (workId && !isId(workId)) return { error: "العمل المرتبط غير صالح." };
  const insert: { user_id: string; kind: string; body: string; work_id?: string } = { user_id: user.id, kind, body };
  if (workId) insert.work_id = workId;
  const { error } = await supabase.from("community_posts").insert(insert);
  if (error) return { error: friendly(error.message) };
  revalidatePath("/circle");
  return { ok: "نُشر منشورك في الحلقة." };
}

export async function toggleCommunityPostLike(postId: string): Promise<{ active?: boolean; error?: string }> {
  if (!isId(postId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  const { data: existing, error: readError } = await supabase.from("community_post_likes").select("post_id").eq("post_id", postId).eq("user_id", user.id).maybeSingle();
  if (readError) return { error: friendly(readError.message) };
  if (existing) {
    const { error } = await supabase.from("community_post_likes").delete().eq("post_id", postId).eq("user_id", user.id);
    if (error) return { error: friendly(error.message) };
  } else {
    const { error } = await supabase.from("community_post_likes").insert({ post_id: postId, user_id: user.id });
    if (error) return { error: friendly(error.message) };
  }
  revalidatePath("/circle");
  return { active: !existing };
}

export async function deleteCommunityPost(postId: string): Promise<{ ok?: boolean; error?: string }> {
  if (!isId(postId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  const { data, error } = await supabase.from("community_posts").delete().eq("id", postId).eq("user_id", user.id).select("id").maybeSingle();
  if (error) return { error: friendly(error.message) };
  if (!data) return { error: "لم يُحذف المنشور؛ قد لا تملكه أو أنه لم يعد موجودًا." };
  revalidatePath("/circle");
  return { ok: true };
}

export async function editCommunityPost(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "يلزم تسجيل الدخول." };
  const postId = text(fd, "postId");
  const body = text(fd, "body").trim();
  if (!isId(postId)) return { error: "طلب غير صالح" };
  if (body.length < 1 || body.length > 3000) return { error: "النص يجب أن يكون بين حرف واحد و3000 حرف." };
  const { data, error } = await supabase.from("community_posts").update({ body }).eq("id", postId).eq("user_id", user.id).select("id").maybeSingle();
  if (error) return { error: friendly(error.message) };
  if (!data) return { error: "لم يُحدّث المنشور؛ قد لا تملكه أو أنه لم يعد موجودًا." };
  revalidatePath("/circle");
  return { ok: "حُدّث المنشور." };
}

export async function toggleReaderFollow(targetId: string): Promise<{ active?: boolean; error?: string }> {
  if (!isId(targetId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  if (targetId === user.id) return { error: "لا يمكنك متابعة نفسك." };
  const { data: existing, error: readError } = await supabase.from("reader_follows").select("following_id").eq("follower_id", user.id).eq("following_id", targetId).maybeSingle();
  if (readError) return { error: friendly(readError.message) };
  if (existing) {
    const { error } = await supabase.from("reader_follows").delete().eq("follower_id", user.id).eq("following_id", targetId);
    if (error) return { error: friendly(error.message) };
  } else {
    const { error } = await supabase.from("reader_follows").insert({ follower_id: user.id, following_id: targetId });
    if (error) return { error: friendly(error.message) };
  }
  revalidatePath("/circle");
  revalidatePath(`/readers`);
  return { active: !existing };
}

export async function toggleReaderBlock(targetId: string): Promise<{ active?: boolean; error?: string }> {
  if (!isId(targetId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  if (targetId === user.id) return { error: "لا يمكنك حظر نفسك." };
  const { data: existing, error: readError } = await supabase.from("reader_blocks").select("blocked_id").eq("blocker_id", user.id).eq("blocked_id", targetId).maybeSingle();
  if (readError) return { error: friendly(readError.message) };
  if (existing) {
    const { error } = await supabase.from("reader_blocks").delete().eq("blocker_id", user.id).eq("blocked_id", targetId);
    if (error) return { error: friendly(error.message) };
  } else {
    const { error } = await supabase.from("reader_blocks").insert({ blocker_id: user.id, blocked_id: targetId });
    if (error) return { error: friendly(error.message) };
  }
  revalidatePath("/circle");
  return { active: !existing };
}

export async function toggleClubMembership(clubId: string): Promise<{ active?: boolean; error?: string }> {
  if (!isId(clubId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  const { data: existing, error: readError } = await supabase.from("club_memberships").select("club_id").eq("club_id", clubId).eq("user_id", user.id).maybeSingle();
  if (readError) return { error: friendly(readError.message) };
  if (existing) {
    const { error } = await supabase.from("club_memberships").delete().eq("club_id", clubId).eq("user_id", user.id);
    if (error) return { error: friendly(error.message) };
  } else {
    const { error } = await supabase.from("club_memberships").insert({ club_id: clubId, user_id: user.id });
    if (error) return { error: friendly(error.message) };
  }
  revalidatePath("/circle");
  return { active: !existing };
}

export async function toggleChallengeParticipation(challengeId: string): Promise<{ active?: boolean; error?: string }> {
  if (!isId(challengeId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  const { data: existing, error: readError } = await supabase.from("challenge_participants").select("challenge_id").eq("challenge_id", challengeId).eq("user_id", user.id).maybeSingle();
  if (readError) return { error: friendly(readError.message) };
  if (existing) {
    const { error } = await supabase.from("challenge_participants").delete().eq("challenge_id", challengeId).eq("user_id", user.id);
    if (error) return { error: friendly(error.message) };
  } else {
    const { data: challenge, error: challengeError } = await supabase.from("reading_challenges").select("is_active, starts_at, ends_at").eq("id", challengeId).maybeSingle();
    if (challengeError) return { error: friendly(challengeError.message) };
    const now = Date.now();
    if (!challenge?.is_active || new Date(challenge.starts_at).getTime() > now || (challenge.ends_at && new Date(challenge.ends_at).getTime() < now)) {
      return { error: "هذا التحدي غير متاح حاليًا." };
    }
    const { error } = await supabase.from("challenge_participants").insert({ challenge_id: challengeId, user_id: user.id });
    if (error) return { error: friendly(error.message) };
  }
  revalidatePath("/circle");
  return { active: !existing };
}

export async function advanceChallenge(challengeId: string): Promise<{ ok?: boolean; error?: string }> {
  if (!isId(challengeId)) return { error: "طلب غير صالح" };
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "login" };
  const { data: participant, error: readError } = await supabase.from("challenge_participants")
    .select("progress, challenge_id, reading_challenges(target_count)")
    .eq("challenge_id", challengeId).eq("user_id", user.id).maybeSingle();
  if (readError) return { error: friendly(readError.message) };
  if (!participant) return { error: "انضم إلى التحدي أولًا." };
  const relation = participant.reading_challenges as unknown as { target_count: number } | { target_count: number }[] | null;
  const targetCount = Array.isArray(relation) ? relation[0]?.target_count ?? 365 : relation?.target_count ?? 365;
  const next = Math.min(targetCount, Number(participant.progress) + 1);
  const { error } = await supabase.from("challenge_participants")
    .update({ progress: next, completed_at: next >= targetCount ? new Date().toISOString() : null })
    .eq("challenge_id", challengeId).eq("user_id", user.id);
  if (error) return { error: friendly(error.message) };
  revalidatePath("/circle");
  return { ok: true };
}

export async function reportSocialContent(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "يلزم تسجيل الدخول للإبلاغ." };
  const reason = text(fd, "reason").trim();
  if (reason.length < 3 || reason.length > 500) return { error: "اكتب سببًا بين 3 و500 حرف." };
  const postId = text(fd, "postId");
  const userId = text(fd, "userId");
  if (postId && !isId(postId)) return { error: "طلب غير صالح" };
  if (userId && !isId(userId)) return { error: "طلب غير صالح" };
  if (!postId && !userId) return { error: "حدّد المحتوى المراد الإبلاغ عنه." };
  const { error } = await supabase.from("social_reports").insert({
    reporter_id: user.id,
    post_id: postId || null,
    user_id: userId || null,
    reason,
  });
  if (error) return { error: /duplicate/i.test(error.message) ? "سبق أن أبلغت عن هذا المحتوى." : friendly(error.message) };
  revalidatePath("/circle");
  return { ok: "شكرًا، وصل بلاغك إلى فريق الإشراف." };
}

export async function postCommunityComment(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, user } = await userOrNull();
  if (!user) return { error: "يلزم تسجيل الدخول للتعليق." };
  const postId = text(fd, "postId");
  const body = text(fd, "body").trim();
  const parentId = text(fd, "parentId");
  if (!isId(postId) || (parentId && !isId(parentId))) return { error: "طلب غير صالح" };
  if (body.length < 1 || body.length > 1500) return { error: "التعليق يجب أن يكون بين حرف واحد و1500 حرف." };
  if (!rateLimit(`post-comment:${user.id}`, 30, 5 * 60_000).ok) return { error: friendly("too many") };
  const { error } = await supabase.from("community_post_comments").insert({
    post_id: postId,
    parent_id: parentId || null,
    user_id: user.id,
    body,
  });
  if (error) return { error: friendly(error.message) };
  revalidatePath("/circle");
  return { ok: "نُشر ردّك." };
}
