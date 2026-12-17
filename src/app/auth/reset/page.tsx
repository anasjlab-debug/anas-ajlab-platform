import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/Form";
import { resetPasswordAction } from "@/app/actions/auth";

export const metadata: Metadata = { title: "كلمة مرور جديدة", robots: { index: false } };

export default function ResetPage() {
  return (
    <div className="narrow-x py-16">
      <h1 className="font-title text-4xl text-gold mb-8">كلمة مرور جديدة</h1>
      <ActionForm action={resetPasswordAction} submit="حفظ كلمة المرور">
        {(s) => <Field name="password" label="كلمة المرور الجديدة" type="password" autoComplete="new-password" state={s} hint="10 أحرف على الأقل، مع حروف وأرقام" />}
      </ActionForm>
    </div>
  );
}
