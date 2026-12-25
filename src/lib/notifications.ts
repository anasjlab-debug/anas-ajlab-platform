import { z } from "zod";

export const CATEGORIES = {
  announcement: "إعلان من المنصة",
  editorial: "مادة تحريرية",
  new_novel: "رواية جديدة",
  new_chapter: "فصل جديد",
  new_work: "عمل أدبي جديد",
} as const;

export const AUDIENCES = {
  everyone: "الجميع (المسجّلون والأجهزة المشتركة)",
  registered: "المسجّلون فقط",
  push: "المشتركون في التنبيهات، ومنهم الزوار",
  followers: "متابعو عمل بعينه",
  followers_and_guests: "متابعو العمل والزوار المشتركون",
} as const;

export const STATUSES = { draft: "مسودة", scheduled: "مجدول", sent: "أُرسل", cancelled: "ملغى" } as const;

export const TOPICS = {
  new_chapter: "الفصول الجديدة",
  new_work: "الروايات والأعمال الجديدة",
  announcement: "إعلانات الكاتب",
} as const;
export type Topic = keyof typeof TOPICS;

/** Same-site path only. Mirrors public.safe_internal_path in the database. */
export function isSafeInternalPath(value: string): boolean {
  return value.length <= 300 && /^\/($|[^/\\])/.test(value) && !/[\u0000-\u001f\u007f]/.test(value);
}

/** The server sends requests to subscription endpoints, so only real push services are accepted (SSRF guard). */
export function isPushEndpoint(value: string): boolean {
  if (value.length > 1000 || /[\s\u0000-\u001f]/.test(value)) return false;
  return /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)\//.test(value);
}

export const subscriptionSchema = z.object({
  endpoint: z.string().refine(isPushEndpoint),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{86,88}=?$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22,24}(==)?$/),
  }),
  topics: z.array(z.enum(["new_chapter", "new_work", "announcement"])).max(3).optional(),
});

export const announcementSchema = z
  .object({
    id: z.string().uuid("معرّف غير صالح"),
    title: z.string().trim().min(3, "العنوان قصير جدًا").max(120, "العنوان طويل (الحد 120 حرفًا)"),
    body: z.string().trim().max(400, "النص طويل (الحد 400 حرف)"),
    category: z.enum(["announcement", "editorial", "new_novel", "new_chapter", "new_work"]),
    audience: z.enum(["everyone", "registered", "push", "followers"]),
    link: z.string().trim().refine((v) => v === "" || isSafeInternalPath(v), "الرابط داخلي ويبدأ بـ / مثل ‎/library"),
    imageUrl: z.string().trim().max(500),
    workId: z.string().uuid().or(z.literal("")),
    mode: z.enum(["draft", "schedule", "send"]),
  })
  .superRefine((v, ctx) => {
    if (v.audience === "followers" && !v.workId) ctx.addIssue({ code: "custom", path: ["workId"], message: "اختر العمل" });
  });

export type Draft = {
  id: string; title: string; body: string; category: string; audience: string;
  link: string; imageUrl: string; workId: string; scheduledAt: string;
};

export const emptyDraft = (id: string): Draft => ({ id, title: "", body: "", category: "announcement", audience: "everyone", link: "", imageUrl: "", workId: "", scheduledAt: "" });
