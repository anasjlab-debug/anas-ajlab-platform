"use client";
import { ActionForm, Field } from "@/components/Form";
import { registerAction } from "@/app/actions/auth";

export function RegisterForm() {
  return (
    <ActionForm action={registerAction} submit="إنشاء الحساب">
      {(s) => (<>
        <Field name="displayName" label="اسم العرض (يظهر بجانب تعليقاتك)" autoComplete="nickname" state={s} />
        <Field name="username" label="اسم المستخدم" autoComplete="username" state={s} hint="3–30 حرفًا: حروف وأرقام و _ . -" />
        <Field name="email" label="البريد الإلكتروني (خاص، لا يُعرض)" type="email" autoComplete="email" state={s} />
        <Field name="password" label="كلمة المرور" type="password" autoComplete="new-password" state={s} hint="10 أحرف على الأقل، مع حروف وأرقام" />
      </>)}
    </ActionForm>
  );
}
