import Link from "next/link";
import type { Metadata } from "next";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "تسجيل الدخول", robots: { index: false } };

const NOTICES: Record<string, string> = {
  verify: "أرسلنا إليك رسالة تأكيد. افتحها لتفعيل حسابك ثم سجّل الدخول.",
  "link-invalid": "الرابط غير صالح أو انتهت صلاحيته.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; notice?: string }> }) {
  const { next, notice } = await searchParams;
  return (
    <div className="narrow-x auth-page">
      <h1 className="font-title text-4xl text-gold mb-2">تسجيل الدخول</h1>
      <p className="text-muted mb-8">القراءة مفتوحة للجميع. الحساب مطلوب فقط للتعليق والمتابعة وحفظ تقدّمك.</p>
      {notice && NOTICES[notice] && <p role="status" className="panel mb-6 text-sm">{NOTICES[notice]}</p>}
      <LoginForm next={next ?? "/"} />
      <p className="mt-6 text-sm text-muted flex gap-4 flex-wrap">
        <Link href="/auth/register" className="text-gold">إنشاء حساب جديد</Link>
        <Link href="/auth/forgot" className="hover:text-gold">نسيت كلمة المرور؟</Link>
      </p>
    </div>
  );
}
