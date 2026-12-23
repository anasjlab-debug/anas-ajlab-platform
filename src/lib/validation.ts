import { z } from "zod";

const username = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_.\-\u0600-\u06FF]{3,30}$/, "اسم المستخدم من 3 إلى 30 حرفًا (حروف وأرقام و _ . - فقط)");
const displayName = z.string().trim().min(2, "الاسم قصير جدًا").max(40, "الاسم طويل جدًا");
const email = z.string().trim().toLowerCase().email("البريد الإلكتروني غير صالح").max(254);
export const password = z
  .string()
  .min(10, "كلمة المرور يجب ألا تقل عن 10 أحرف")
  .max(72, "كلمة المرور طويلة جدًا")
  .refine((p) => /[A-Za-z\u0600-\u06FF]/.test(p) && /\d/.test(p), "يجب أن تحتوي كلمة المرور على حروف وأرقام");

export const registerSchema = z.object({ email, password, username, displayName });
export const loginSchema = z.object({ email, password: z.string().min(1, "أدخل كلمة المرور").max(72) });
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ password });

export const commentSchema = z.object({
  body: z.string().trim().min(2, "التعليق قصير جدًا").max(2000, "التعليق طويل جدًا (الحد 2000 حرف)"),
  isSpoiler: z.boolean().default(false),
});
export const reportSchema = z.object({ reason: z.string().trim().min(3, "اذكر سبب البلاغ").max(500) });
export const predictionSchema = z.object({ body: z.string().trim().min(3, "التوقع قصير جدًا").max(600) });

export const profileSchema = z.object({
  displayName,
  username,
  bio: z.string().trim().max(500).optional().default(""),
  realName: z.string().trim().max(80).optional().default(""),
  favoriteGenres: z.string().optional().default("").transform((v) => v.split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 20)),
  readingInterests: z.string().optional().default("").transform((v) => v.split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 20)),
  favoriteBooks: z.string().optional().default("").transform((v) => v.split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 30)),
});

const slug = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "الرابط: أحرف لاتينية صغيرة وأرقام وشرطات فقط").min(2).max(80);
const optionalText = z.string().trim().max(5000).optional().transform((v) => (v ? v : null));
const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^https:\/\//.test(v), "الرابط يجب أن يبدأ بـ https://");

export const workSchema = z.object({
  title: z.string().trim().min(1, "العنوان مطلوب").max(200),
  slug,
  kind: z.enum(["novel", "poetry", "essay", "story"]),
  subtitle: optionalText,
  summary: optionalText,
  coverUrl: optionalUrl,
  accentColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "لون غير صالح").optional().or(z.literal("")).transform((v) => v || null),
  status: z.enum(["draft", "published", "archived"]),
  isFeatured: z.boolean().default(false),
  isSerialized: z.boolean().default(false),
  keywords: z.string().optional().default("").transform((v) => v.split(/[,،]/).map((k) => k.trim()).filter(Boolean).slice(0, 20)),
});

export const chapterSchema = z
  .object({
    title: z.string().trim().min(1, "العنوان مطلوب").max(200),
    slug,
    number: z.coerce.number().int().positive(),
    body: z.string().max(200_000),
    teaser: optionalText,
    authorNote: optionalText,
    atmosphereUrl: optionalUrl,
    audioUrl: optionalUrl,
    status: z.enum(["draft", "scheduled", "published", "archived"]),
    scheduledAt: z.string().optional().transform((v) => (v ? new Date(v) : null)),
  })
  .superRefine((v, ctx) => {
    if (v.status === "scheduled") {
      if (!v.scheduledAt || Number.isNaN(v.scheduledAt.getTime())) ctx.addIssue({ code: "custom", path: ["scheduledAt"], message: "حدّد موعد النشر" });
      else if (v.scheduledAt.getTime() <= Date.now()) ctx.addIssue({ code: "custom", path: ["scheduledAt"], message: "موعد النشر يجب أن يكون في المستقبل" });
    }
  });

export type FieldErrors = Record<string, string>;
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
