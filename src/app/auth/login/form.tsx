"use client";
import { ActionForm, Field } from "@/components/Form";
import { loginAction } from "@/app/actions/auth";

export function LoginForm({ next }: { next: string }) {
  return (
    <ActionForm action={loginAction} submit="دخول">
      {(s) => (<>
        <input type="hidden" name="next" value={next} />
        <Field name="email" label="البريد الإلكتروني" type="email" autoComplete="email" state={s} />
        <Field name="password" label="كلمة المرور" type="password" autoComplete="current-password" state={s} />
      </>)}
    </ActionForm>
  );
}
