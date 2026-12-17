"use client";
import { ActionForm, Field } from "@/components/Form";
import { resetPasswordAction } from "@/app/actions/auth";

export function ResetForm() {
  return <ActionForm action={resetPasswordAction} submit="حفظ كلمة المرور">{(s) => <Field name="password" label="كلمة المرور الجديدة" type="password" autoComplete="new-password" state={s} hint="10 أحرف على الأقل، مع حروف وأرقام" />}</ActionForm>;
}
