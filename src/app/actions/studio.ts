"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { chapterSchema, workSchema, fieldErrors } from "@/lib/validation";
import { zonedLocalToUtc } from "@/lib/tz";
import { rateLimit } from "@/lib/ratelimit";
import { isAllowedStorageImageUrl } from "@/lib/storage-url";
import type { ActionState } from "./result";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const opt = (fd: FormData, k: string) => text(fd, k).trim() || null;

/** Every Studio action starts here. The database independently enforces admin-only writes via RLS. */
async function admin() {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) throw new Error("forbidden");
  return { supabase: await createClient(), viewer };
}
async function guard<T>(fn: () => Promise<T>): Promise<T | { error: string }> {
  try { return await fn(); } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return { error: "هذه العملية للكاتب فقط." };
    if (typeof e === "object" && e !== null && "digest" in e && String(e.digest).startsWith("NEXT_REDIRECT")) throw e;
    throw e;
  }
}
const dbError = (m?: string) => /duplicate key|unique/i.test(m ?? "") ? "الرابط أو الرقم مستخدم من قبل، غيّره." : /row-level security|permission denied/i.test(m ?? "") ? "ليست لديك صلاحية." : "تعذّر حفظ البيانات. تحقق من الحقول وحاول مرة أخرى.";

function bust(...paths: string[]) { for (const p of paths) revalidatePath(p); revalidatePath("/"); revalidatePath("/library"); }

// ---------- works ----------
export async function saveWork(_: ActionState, fd: FormData): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    const parsed = workSchema.safeParse({
      title: text(fd, "title"), slug: text(fd, "slug"), kind: text(fd, "kind"), subtitle: text(fd, "subtitle"), summary: text(fd, "summary"),
      coverUrl: text(fd, "coverUrl"), accentColor: text(fd, "accentColor"), status: text(fd, "status"),
      isFeatured: fd.get("isFeatured") === "on", isSerialized: fd.get("isSerialized") === "on", keywords: text(fd, "keywords"),
    });
    if (!parsed.success) return { fields: fieldErrors(parsed.error) } as ActionState;
    const v = parsed.data, id = text(fd, "id");
    if (id && !UUID.test(id)) return { error: "معرّف العمل غير صالح." } as ActionState;
    if (v.coverUrl && !isAllowedStorageImageUrl(v.coverUrl, ["covers"])) return { fields: { coverUrl: "استخدم رابط صورة من مخزن الأغلفة في مشروع Supabase الحالي." } } as ActionState;
    const row = { title: v.title, slug: v.slug, kind: v.kind, subtitle: v.subtitle, summary: v.summary, cover_url: v.coverUrl, accent_color: v.accentColor,
      status: v.status, is_featured: false, is_serialized: v.isSerialized, keywords: v.keywords, seo_title: opt(fd, "seoTitle"), seo_description: opt(fd, "seoDescription") };
    const q = id && UUID.test(id) ? supabase.from("works").update(row).eq("id", id).select("id").single() : supabase.from("works").insert(row).select("id").single();
    const { data, error } = await q;
    if (error) return { error: dbError(error.message) } as ActionState;
    if (v.isFeatured) {
      const { error: featureError } = await supabase.rpc("admin_set_featured_work", { p_work: data.id });
      if (featureError) return { error: dbError(featureError.message) } as ActionState;
    }
    bust(`/works/${v.slug}`);
    redirect(`/studio/works/${data.id}?saved=1`);
  })) as ActionState;
}

export async function deleteWork(id: string): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("works").delete().eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    bust(); redirect("/studio/works");
  })) as ActionState;
}

// ---------- chapters ----------
export async function saveChapter(_: ActionState, fd: FormData): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    const workId = text(fd, "workId"), id = text(fd, "id");
    if (!UUID.test(workId)) return { error: "عمل غير صالح" } as ActionState;
    if (id && !UUID.test(id)) return { error: "معرّف الفصل غير صالح." } as ActionState;
    const local = text(fd, "scheduledAt");
    const scheduledUtc = local ? zonedLocalToUtc(local) : null;
    if (local && !scheduledUtc) return { fields: { scheduledAt: "تاريخ غير صالح" } } as ActionState;
    const parsed = chapterSchema.safeParse({
      title: text(fd, "title"), slug: text(fd, "slug"), number: text(fd, "number"), body: text(fd, "body"), teaser: text(fd, "teaser"), authorNote: text(fd, "authorNote"),
      atmosphereUrl: text(fd, "atmosphereUrl"), audioUrl: text(fd, "audioUrl"), status: text(fd, "status"), scheduledAt: scheduledUtc?.toISOString() ?? "",
    });
    if (!parsed.success) return { fields: fieldErrors(parsed.error) } as ActionState;
    const v = parsed.data;
    if (v.atmosphereUrl && !isAllowedStorageImageUrl(v.atmosphereUrl, ["media"])) return { fields: { atmosphereUrl: "استخدم رابط صورة من مخزن الوسائط في مشروع Supabase الحالي." } } as ActionState;
    const row = { work_id: workId, number: v.number, slug: v.slug, title: v.title, body: v.body, teaser: v.teaser, author_note: v.authorNote,
      atmosphere_url: v.atmosphereUrl, audio_url: v.audioUrl, status: v.status, scheduled_at: v.status === "scheduled" ? v.scheduledAt!.toISOString() : null };
    const q = id && UUID.test(id) ? supabase.from("chapters").update(row).eq("id", id).select("id").single() : supabase.from("chapters").insert(row).select("id").single();
    const { data, error } = await q;
    if (error) return { error: dbError(error.message) } as ActionState;
    bust(`/studio/works/${workId}`);
    redirect(`/studio/works/${workId}/chapters/${data.id}?saved=1`);
  })) as ActionState;
}

export async function deleteChapter(workId: string, id: string): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id) || !UUID.test(workId)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("chapters").delete().eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    bust(); redirect(`/studio/works/${workId}`);
  })) as ActionState;
}

export async function quickChapterStatus(id: string, status: "draft" | "published" | "archived"): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("chapters").update({ status, scheduled_at: null }).eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    bust("/studio/calendar"); return { ok: "تغيّرت حالة الفصل." };
  })) as ActionState;
}

// ---------- poems / lore / polls / quotes ----------
export async function savePoem(_: ActionState, fd: FormData): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    const id = text(fd, "id"), workId = text(fd, "workId");
    const slug = text(fd, "slug").trim(), title = text(fd, "title").trim(), body = text(fd, "body"), position = Number(text(fd, "position"));
    if (id && !UUID.test(id)) return { error: "معرّف القصيدة غير صالح." } as ActionState;
    if (!UUID.test(workId) || !title || !body.trim() || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !Number.isInteger(position) || position < 1) return { error: "تحقق من العنوان والنص والرابط (أحرف لاتينية) والترتيب." } as ActionState;
    const status = ["draft", "published", "archived"].includes(text(fd, "status")) ? text(fd, "status") : "draft";
    const row = { work_id: workId, title, slug, body, position, status };
    const { error } = id
      ? await supabase.from("poems").update(row).eq("id", id).select("id").single()
      : await supabase.from("poems").insert(row).select("id").single();
    if (error) return { error: dbError(error.message) } as ActionState;
    bust(`/studio/works/${workId}`); return { ok: "حُفظت القصيدة." } as ActionState;
  })) as ActionState;
}
export async function deletePoem(workId: string, id: string): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id) || !UUID.test(workId)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("poems").delete().eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    bust(`/studio/works/${workId}`); return { ok: "حُذفت القصيدة." };
  })) as ActionState;
}

export async function saveLore(_: ActionState, fd: FormData): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    const workId = text(fd, "workId"); const title = text(fd, "title").trim();
    const kind = text(fd, "kind"); const reveal = Number(text(fd, "reveal") || 0);
    if (!UUID.test(workId) || !title || !["character", "location", "event", "quote", "illustration", "literary_note", "author_note"].includes(kind) || !Number.isInteger(reveal) || reveal < 0) return { error: "تحقق من الحقول." } as ActionState;
    const status = ["draft", "published", "archived"].includes(text(fd, "status")) ? text(fd, "status") : "draft";
    const { error } = await supabase.from("lore_entries").insert({ work_id: workId, kind, title, body: opt(fd, "body"), event_label: opt(fd, "eventLabel"), reveal_after_chapter: reveal, status }).select("id").single();
    if (error) return { error: dbError(error.message) } as ActionState;
    bust(`/studio/works/${workId}`); return { ok: "أُضيف العنصر." } as ActionState;
  })) as ActionState;
}
export async function deleteLore(workId: string, id: string): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id) || !UUID.test(workId)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("lore_entries").delete().eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    bust(`/studio/works/${workId}`); return { ok: "حُذف العنصر." };
  })) as ActionState;
}

export async function savePoll(_: ActionState, fd: FormData): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    const workId = text(fd, "workId"), question = text(fd, "question").trim(), chapterId = text(fd, "chapterId");
    const options = text(fd, "options").split("\n").map((o) => o.trim()).filter(Boolean);
    if (!UUID.test(workId) || question.length < 3 || options.length < 2) return { error: "اكتب سؤالًا وخيارين على الأقل (كل خيار في سطر)." } as ActionState;
    if (options.length > 8) return { error: "الحد الأقصى ثمانية خيارات." } as ActionState;
    const closesRaw = text(fd, "closesAt");
    const closes = closesRaw ? zonedLocalToUtc(closesRaw) : null;
    if (closesRaw && !closes) return { fields: { closesAt: "موعد الإغلاق غير صالح." } } as ActionState;
    if (closes && closes.getTime() <= Date.now()) return { fields: { closesAt: "موعد الإغلاق يجب أن يكون في المستقبل." } } as ActionState;
    if (chapterId && !UUID.test(chapterId)) return { error: "الفصل المرتبط غير صالح." } as ActionState;
    const { error } = await supabase.rpc("admin_create_poll", {
      p_work: workId,
      p_chapter: chapterId || null,
      p_kind: text(fd, "kind") === "prediction" ? "prediction" : "poll",
      p_question: question,
      p_closes_at: closes?.toISOString() ?? null,
      p_options: options,
    });
    if (error) return { error: dbError(error.message) } as ActionState;
    bust(`/studio/works/${workId}`); return { ok: "أُنشئ الاستطلاع." } as ActionState;
  })) as ActionState;
}
export async function setPollActive(workId: string, id: string, active: boolean): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id) || !UUID.test(workId)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("polls").update({ is_active: active }).eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    bust(`/studio/works/${workId}`); return { ok: active ? "فُتح الاستطلاع." : "أُغلق الاستطلاع." };
  })) as ActionState;
}
export async function deletePoll(workId: string, id: string): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id) || !UUID.test(workId)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("polls").delete().eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    bust(`/studio/works/${workId}`); return { ok: "حُذف الاستطلاع." };
  })) as ActionState;
}

export async function saveQuote(_: ActionState, fd: FormData): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    const body = text(fd, "text").trim(); const workId = text(fd, "workId"); const showOn = text(fd, "showOn");
    if (body.length < 3 || body.length > 600) return { error: "الاقتباس بين 3 و600 حرف." } as ActionState;
    if (workId && !UUID.test(workId)) return { error: "العمل المرتبط غير صالح." } as ActionState;
    if (showOn && (!/^\d{4}-\d{2}-\d{2}$/.test(showOn) || Number.isNaN(Date.parse(`${showOn}T00:00:00Z`)))) return { error: "تاريخ تثبيت الاقتباس غير صالح." } as ActionState;
    const { error } = await supabase.from("quotes").insert({ text: body, work_id: UUID.test(workId) ? workId : null, source_note: opt(fd, "sourceNote"), show_on: /^\d{4}-\d{2}-\d{2}$/.test(showOn) ? showOn : null }).select("id").single();
    if (error) return { error: dbError(error.message) } as ActionState;
    bust("/studio/quotes"); return { ok: "أُضيف الاقتباس." } as ActionState;
  })) as ActionState;
}
export async function deleteQuote(id: string): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("quotes").delete().eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    bust("/studio/quotes"); return { ok: "حُذف الاقتباس." };
  })) as ActionState;
}

// ---------- moderation ----------
export async function moderateComment(id: string, action: "approve" | "reject" | "hide" | "feature" | "unfeature" | "delete"): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id)) return { error: "طلب غير صالح" };
    const result = action === "delete"
      ? await supabase.from("comments").delete().eq("id", id).select("id").single()
      : await supabase.from("comments").update({
          approve: { status: "approved" }, reject: { status: "rejected" }, hide: { status: "hidden" },
          feature: { is_featured: true, status: "approved" }, unfeature: { is_featured: false },
        }[action]).eq("id", id).select("id").single();
    if (result.error) return { error: dbError(result.error.message) };
    revalidatePath("/studio/moderation"); revalidatePath("/circle");
    return { ok: "حُفظ إجراء الإشراف." };
  })) as ActionState;
}

export async function adminReply(_: ActionState, fd: FormData): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    const parentId = text(fd, "parentId"), body = text(fd, "body").trim();
    if (!UUID.test(parentId) || body.length < 2 || body.length > 2000) return { error: "اكتب ردًّا بين حرفين و2000 حرف." } as ActionState;
    const { error } = await supabase.from("comments").insert({ parent_id: parentId, body }).select("id").single();
    if (error) return { error: dbError(error.message) } as ActionState;
    revalidatePath("/studio/moderation"); return { ok: "نُشر ردّك وأُرسل إشعار للقارئ." } as ActionState;
  })) as ActionState;
}

export async function moderatePrediction(id: string, action: "approve" | "reject" | "delete"): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id)) return { error: "طلب غير صالح" };
    const result = action === "delete"
      ? await supabase.from("predictions").delete().eq("id", id).select("id").single()
      : await supabase.from("predictions").update({ status: action === "approve" ? "approved" : "rejected" }).eq("id", id).select("id").single();
    if (result.error) return { error: dbError(result.error.message) };
    revalidatePath("/studio/moderation"); return { ok: "حُفظ إجراء الإشراف." };
  })) as ActionState;
}

export async function resolveReport(id: string, status: "reviewed" | "dismissed"): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("reports").update({ status }).eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    revalidatePath("/studio/moderation"); return { ok: "حُفظت حالة البلاغ." };
  })) as ActionState;
}

export async function resolveSocialReport(id: string, status: "reviewed" | "dismissed"): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("social_reports").update({ status }).eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    revalidatePath("/studio/moderation");
    return { ok: "حُفظت حالة البلاغ." };
  })) as ActionState;
}

export async function moderateCommunityPost(id: string, hidden: boolean): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(id)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("community_posts").update({ is_hidden: hidden }).eq("id", id).select("id").single();
    if (error) return { error: dbError(error.message) };
    revalidatePath("/studio/moderation");
    revalidatePath("/circle");
    return { ok: hidden ? "أُخفي المنشور." : "أُظهر المنشور." };
  })) as ActionState;
}

// ---------- readers ----------
export async function setBan(userId: string, banned: boolean): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    if (!UUID.test(userId)) return { error: "طلب غير صالح" };
    const { error } = await supabase.from("profile_private").update({ is_banned: banned }).eq("user_id", userId).select("user_id").single();
    if (error) return { error: dbError(error.message) };
    revalidatePath("/studio/readers"); return { ok: banned ? "قُيّد الحساب." : "رُفع التقييد." };
  })) as ActionState;
}

/** E-mail addresses are private. Revealing one is an explicit, rate-limited and audited action. */
export async function revealEmail(userId: string): Promise<{ email?: string; error?: string }> {
  try {
    const { supabase, viewer } = await admin();
    if (!UUID.test(userId)) return { error: "طلب غير صالح" };
    if (!rateLimit(`reveal:${viewer.id}`, 20, 60 * 60_000).ok) return { error: "كثير من الطلبات" };
    const { data, error } = await createServiceClient().auth.admin.getUserById(userId);
    if (error || !data.user?.email) return { error: "تعذّر جلب البريد" };
    const { error: auditError } = await supabase.rpc("admin_log_event", { p_action: "reveal_email", p_entity: "profiles", p_entity_id: userId });
    if (auditError) return { error: "تعذّر تسجيل العملية بأمان." };
    return { email: data.user.email };
  } catch (error) {
    if (error instanceof Error && error.message === "forbidden") return { error: "غير مسموح" };
    throw error;
  }
}

// ---------- site & author ----------
export async function saveAuthor(_: ActionState, fd: FormData): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    const socials: Record<string, string> = {};
    for (const line of text(fd, "socials").split("\n")) {
      const [k, ...rest] = line.split("="); const v = rest.join("=").trim();
      if (k?.trim() && /^https:\/\//.test(v)) socials[k.trim().slice(0, 30)] = v.slice(0, 300);
    }
    const photo = opt(fd, "photoUrl");
    if (photo && !isAllowedStorageImageUrl(photo, ["covers"])) return { error: "استخدم رابط صورة من مخزن الأغلفة في مشروع Supabase الحالي." } as ActionState;
    const email = opt(fd, "contactEmail");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "بريد التواصل غير صالح" } as ActionState;
    const { error } = await supabase.from("author_profile").update({ name_ar: opt(fd, "nameAr"), name_en: text(fd, "nameEn").trim() || "Anas Ajlab", name_fr: opt(fd, "nameFr"),
      tagline: opt(fd, "tagline"), biography: opt(fd, "biography"), photo_url: photo, contact_email: email, socials }).eq("id", 1).select("id").single();
    if (error) return { error: dbError(error.message) } as ActionState;
    bust("/author"); return { ok: "حُفظ ملف الكاتب." } as ActionState;
  })) as ActionState;
}

export async function saveSettings(_: ActionState, fd: FormData): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    const { error } = await supabase.from("site_settings").update({ comments_require_moderation: fd.get("moderate") === "on", community_guidelines: opt(fd, "guidelines"), announcement: opt(fd, "announcement") }).eq("id", 1).select("id").single();
    if (error) return { error: dbError(error.message) } as ActionState;
    bust("/circle"); bust("/"); return { ok: "حُفظت الإعدادات." } as ActionState;
  })) as ActionState;
}

export async function broadcast(_: ActionState, fd: FormData): Promise<ActionState> {
  return (await guard(async () => {
    const { supabase } = await admin();
    const link = text(fd, "link").trim();
    const { data, error } = await supabase.rpc("admin_broadcast", { p_title: text(fd, "title"), p_body: text(fd, "body"), p_link: link || null });
    if (error) return { error: /invalid link/.test(error.message) ? "الرابط يجب أن يبدأ بـ /" : /invalid title/.test(error.message) ? "العنوان بين 3 و120 حرفًا" : dbError(error.message) } as ActionState;
    return { ok: `أُرسل الإعلان إلى ${data} قارئ.` } as ActionState;
  })) as ActionState;
}
