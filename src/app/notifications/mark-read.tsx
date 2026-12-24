"use client";

import { markNotificationsRead } from "@/app/actions/reader";
import { ActionForm } from "@/components/Form";

/** Client wrapper: a server component cannot pass a render function to ActionForm. */
export function MarkAllReadForm() {
  return (
    <ActionForm action={markNotificationsRead} submit="تعليم الكل كمقروء" className="">
      {() => <input type="hidden" name="scope" value="all" />}
    </ActionForm>
  );
}
