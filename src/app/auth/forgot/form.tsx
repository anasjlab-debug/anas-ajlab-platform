"use client";
import { ActionForm, Field } from "@/components/Form";
import { forgotAction } from "@/app/actions/auth";

export function ForgotForm() {
  return <ActionForm action={forgotAction} submit="أرسل الرابط">{(s) => <Field name="email" label="البريد الإلكتروني" type="email" autoComplete="email" state={s} />}</ActionForm>;
}
