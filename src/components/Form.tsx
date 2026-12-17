"use client";

import { useActionState } from "react";
import type { ActionState } from "@/app/actions/result";

export function FieldError({ message }: { message?: string }) {
  return message ? <p role="alert" className="field-error">{message}</p> : null;
}

export function Feedback({ state }: { state: ActionState }) {
  if (!state) return null;
  return (
    <>
      {state.error && <p role="alert" className="panel border-danger text-danger text-sm">{state.error}</p>}
      {state.ok && <p role="status" className="panel border-ok text-ok text-sm">{state.ok}</p>}
    </>
  );
}

export function Field({ name, label, type = "text", state, autoComplete, hint, required = true, defaultValue }: {
  name: string; label: string; type?: string; state: ActionState; autoComplete?: string; hint?: string; required?: boolean; defaultValue?: string;
}) {
  const err = state?.fields?.[name];
  return (
    <div>
      <label htmlFor={name} className="label">{label}</label>
      <input id={name} name={name} type={type} required={required} autoComplete={autoComplete} defaultValue={defaultValue}
        className="input" aria-invalid={!!err} aria-describedby={err ? `${name}-err` : undefined} dir={type === "email" || type === "password" ? "ltr" : undefined} />
      {hint && !err && <p className="text-xs text-muted mt-1">{hint}</p>}
      {err && <div id={`${name}-err`}><FieldError message={err} /></div>}
    </div>
  );
}

export function ActionForm({ action, children, submit, className = "space-y-4", danger = false }: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  children: (state: ActionState) => React.ReactNode;
  submit: string; className?: string; danger?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className={className}>
      {children(state)}
      <Feedback state={state} />
      <button type="submit" disabled={pending} className={`btn ${danger ? "btn-danger" : "btn-solid"} w-full sm:w-auto`}>{pending ? "جارٍ التنفيذ…" : submit}</button>
    </form>
  );
}
