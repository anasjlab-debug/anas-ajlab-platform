import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/Form";
import { forgotAction } from "@/app/actions/auth";

export const metadata: Metadata = { title: "استعادة كلمة المرور", robots: { index: false } };

export default function ForgotPage() {
  return (
    <div className="narrow-x py-16">
      <h1 className="font-title text-4xl text-gold mb-8">استعادة كلمة المرور</h1>
      <ActionForm action={forgotAction} submit="أرسل الرابط">
        {(s) => <Field name="email" label="البريد الإلكتروني" type="email" autoComplete="email" state={s} />}
      </ActionForm>
    </div>
  );
}
