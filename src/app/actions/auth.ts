"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { loginSchema, registerSchema, forgotSchema, resetSchema, fieldErrors } from "@/lib/validation";
import { rateLimit } from "@/lib/ratelimit";
import { clientKey } from "@/lib/request";
import { safeNext } from "@/lib/safe-redirect";
import { siteUrl } from "@/lib/site";
import type { ActionState } from "./result";

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function registerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ip = await clientKey();
  if (!rateLimit(`register:${ip}`, 5, 60 * 60_000).ok) return { error: "محاولات كثيرة. حاول لاحقًا." };
  const parsed = registerSchema.safeParse({
    email: text(fd, "email"), password: text(fd, "password"), username: text(fd, "username"), displayName: text(fd, "displayName"),
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const { email, password, displayName } = parsed.data;
  const username = parsed.data.username.toLowerCase();

  const supabase = await createClient();
  const { data: taken, error: profileError } = await supabase.from("profiles").select("id").eq("username", username).maybeSingle();
  if (profileError) return { error: "تعذّر التحقق من اسم المستخدم. حاول مرة أخرى." };
  if (taken) return { fields: { username: "اسم المستخدم مستعمل، اختر اسمًا آخر" } };

  const { error } = await supabase.auth.signUp({
    email, password,
    options: { data: { username, display_name: displayName }, emailRedirectTo: `${siteUrl()}/auth/callback?next=/account` },
  });
  if (error) {
    if (/password/i.test(error.message)) return { fields: { password: "كلمة المرور غير مقبولة، جرّب أخرى أقوى" } };
    return { error: "تعذّر إنشاء الحساب الآن. حاول مرة أخرى." };
  }
  // Same message whether or not the address already exists (no account enumeration).
  redirect("/auth/login?notice=verify");
}

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ip = await clientKey();
  if (!rateLimit(`login:${ip}`, 10, 10 * 60_000).ok) return { error: "محاولات كثيرة. انتظر قليلًا ثم أعد المحاولة." };
  const parsed = loginSchema.safeParse({ email: text(fd, "email"), password: text(fd, "password") });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  if (!rateLimit(`login-acct:${parsed.data.email}`, 8, 10 * 60_000).ok) return { error: "محاولات كثيرة لهذا الحساب. انتظر قليلًا." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (/not confirmed/i.test(error.message)) return { error: "لم يتم تأكيد بريدك بعد. افتح رسالة التأكيد التي أرسلناها إليك." };
    return { error: "البريد أو كلمة المرور غير صحيحة." };
  }
  redirect(safeNext(text(fd, "next"), "/"));
}

export async function logoutAction() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error("تعذّر إنهاء الجلسة. حاول مرة أخرى.");
  redirect("/");
}

export async function forgotAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ip = await clientKey();
  if (!rateLimit(`forgot:${ip}`, 5, 60 * 60_000).ok) return { error: "محاولات كثيرة. حاول لاحقًا." };
  const parsed = forgotSchema.safeParse({ email: text(fd, "email") });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: `${siteUrl()}/auth/callback?next=/auth/reset` });
  if (error) return { error: "تعذّر إرسال طلب الاستعادة الآن. حاول لاحقًا." };
  return { ok: "إن كان البريد مسجّلًا لدينا فقد أرسلنا إليه رابط استعادة كلمة المرور." };
}

export async function resetPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = resetSchema.safeParse({ password: text(fd, "password") });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const { data, error: sessionError } = await supabase.auth.getUser();
  if (sessionError) return { error: "تعذّر التحقق من رابط الاستعادة. اطلب رابطًا جديدًا." };
  if (!data.user) return { error: "انتهت صلاحية الرابط. اطلب رابطًا جديدًا." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "تعذّر تغيير كلمة المرور. جرّب كلمة أخرى." };
  redirect("/account?notice=password-changed");
}

/** Permanently deletes the signed-in account. Requires typing the confirmation word. */
export async function deleteAccountAction(_: ActionState, fd: FormData): Promise<ActionState> {
  if (text(fd, "confirm").trim() !== "حذف") return { error: "اكتب كلمة «حذف» للتأكيد." };
  const supabase = await createClient();
  const { data, error: sessionError } = await supabase.auth.getUser();
  if (sessionError) return { error: "تعذّر التحقق من جلسة الدخول." };
  if (!data.user) return { error: "يلزم تسجيل الدخول." };
  if (!rateLimit(`delete:${data.user.id}`, 3, 60 * 60_000).ok) return { error: "محاولات كثيرة." };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: "خدمة حذف الحساب غير مهيأة على الخادم." };
  const { error } = await createServiceClient().auth.admin.deleteUser(data.user.id);
  if (error) return { error: "تعذّر حذف الحساب. تواصل مع الكاتب." };
  await supabase.auth.signOut();
  redirect("/?notice=account-deleted");
}
