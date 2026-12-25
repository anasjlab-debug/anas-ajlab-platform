"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { announcementSchema } from "@/lib/notifications";
import { dispatchPush } from "@/lib/push/send";
import { rateLimit } from "@/lib/ratelimit";
import { isAllowedStorageImageUrl } from "@/lib/storage-url";
import { fieldErrors } from "@/lib/validation";
import { zonedLocalToUtc } from "@/lib/tz";
import { toArabicDigits } from "@/lib/text";
import type { ActionState } from "./result";

async function adminClient() {
  const viewer = await getViewer();
  return viewer?.isAdmin ? { viewer, supabase: await createClient() } : null;
}

const FORBIDDEN = { error: "هذه العملية للكاتب فقط." };

export async function saveAnnouncement(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await adminClient();
  if (!admin) return FORBIDDEN;
  const get = (k: string) => String(fd.get(k) ?? "");
  const parsed = announcementSchema.safeParse({
    id: get("id"), title: get("title"), body: get("body"), category: get("category"), audience: get("audience"),
    link: get("link"), imageUrl: get("imageUrl"), workId: get("workId"), mode: get("mode"),
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const v = parsed.data;
  if (v.imageUrl && !isAllowedStorageImageUrl(v.imageUrl, ["covers", "media"])) return { fields: { imageUrl: "استخدم رابط صورة من مخزن الوسائط أو الأغلفة." } };
  const scheduled = v.mode === "schedule" ? zonedLocalToUtc(get("scheduledAt")) : null;
  if (v.mode === "schedule" && (!scheduled || scheduled.getTime() <= Date.now())) return { fields: { scheduledAt: "اختر موعدًا في المستقبل." } };
  if (v.mode === "send" && !rateLimit(`announce:${admin.viewer.id}`, 6, 10 * 60_000).ok) return { error: "أرسلت عدة إعلانات متقاربة. انتظر قليلًا." };

  const { data, error } = await admin.supabase.rpc("admin_save_announcement", {
    p_id: v.id, p_title: v.title, p_body: v.body, p_category: v.category, p_audience: v.audience,
    p_link: v.link || null, p_image: v.imageUrl || null, p_work: v.audience === "followers" ? v.workId : null,
    p_mode: v.mode, p_scheduled_at: scheduled?.toISOString() ?? null,
  });
  if (error) {
    console.error("announcement save failed", { code: error.code, message: error.message });
    return { error: "تعذّر حفظ الإعلان. حاول مرة أخرى." };
  }
  revalidatePath("/studio/notifications");
  const row = (data as { already_sent: boolean; inapp_recipients: number; push_recipients: number }[])[0];
  if (row?.already_sent) return { ok: "هذا الإعلان أُرسل من قبل، ولم يُرسل ثانية." };
  if (v.mode === "send") {
    after(dispatchPush);
    return { ok: `أُرسل: ${toArabicDigits(row.inapp_recipients)} إشعار داخلي، و${toArabicDigits(row.push_recipients)} جهاز في طابور التنبيهات.` };
  }
  return { ok: v.mode === "schedule" ? "جُدول الإعلان." : "حُفظت المسودة." };
}

export async function deleteAnnouncement(id: string): Promise<ActionState> {
  const admin = await adminClient();
  if (!admin) return FORBIDDEN;
  const { error } = await admin.supabase.rpc("admin_delete_announcement", { p_id: id });
  if (error) return { error: "تعذّر الحذف. ربما أُرسل الإعلان بالفعل." };
  revalidatePath("/studio/notifications");
  return { ok: "حُذف." };
}

export async function saveAutoNotify(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await adminClient();
  if (!admin) return FORBIDDEN;
  const { error } = await admin.supabase.from("site_settings").update({ auto_notify: fd.get("auto") === "on" }).eq("id", 1).select("id").single();
  if (error) return { error: "تعذّر حفظ الإعداد." };
  revalidatePath("/studio/notifications");
  return { ok: "حُفظ الإعداد." };
}
