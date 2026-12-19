import Link from "next/link";
import type { Metadata } from "next";
import { RegisterForm } from "./form";

export const metadata: Metadata = { title: "إنشاء حساب", robots: { index: false } };

export default function RegisterPage() {
  return (
    <div className="narrow-x auth-page">
      <h1 className="font-title text-4xl text-gold mb-2">انضم إلى حلقة القرّاء</h1>
      <p className="text-muted mb-2">بريدك الإلكتروني لا يظهر لأحد أبدًا. الذي يظهر بجانب تعليقاتك هو اسم العرض فقط.</p>
      <p className="text-muted mb-8 text-sm">سنرسل رسالة تأكيد إلى بريدك قبل تفعيل الحساب.</p>
      <RegisterForm />
      <p className="mt-6 text-sm text-muted">لديك حساب؟ <Link href="/auth/login" className="text-gold">سجّل الدخول</Link></p>
    </div>
  );
}
