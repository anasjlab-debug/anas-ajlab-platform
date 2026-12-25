/* eslint-disable @next/next/no-img-element -- preview of an author-supplied Storage image */
"use client";

import { startTransition, useActionState, useState } from "react";
import { saveAnnouncement } from "@/app/actions/notifications";
import type { ActionState } from "@/app/actions/result";
import { AUDIENCES, CATEGORIES, emptyDraft, type Draft } from "@/lib/notifications";

export function Composer({ initial, works, timezone }: { initial: Draft; works: { id: string; slug: string; title: string }[]; timezone: string }) {
  const [draft, setDraft] = useState(initial);
  const [state, action, pending] = useActionState(async (previous: ActionState, fd: FormData) => {
    const result = await saveAnnouncement(previous, fd);
    // A sent announcement is final: start a fresh one. A failed attempt keeps its id so a retry cannot send twice.
    if (result?.ok && fd.get("mode") === "send") setDraft(emptyDraft(crypto.randomUUID()));
    return result;
  }, null);
  const set = (key: keyof Draft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value }));
  const error = (key: string) => state?.fields?.[key] && <p role="alert" className="field-error">{state.fields[key]}</p>;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    if (fd.get("mode") === "send" && !window.confirm(`إرسال «${draft.title}» الآن؟ لا يمكن التراجع بعد الإرسال.`)) return;
    startTransition(() => action(fd));
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <input type="hidden" name="id" value={draft.id} />
        <div><label htmlFor="title" className="label">العنوان</label><input id="title" name="title" className="input" maxLength={120} value={draft.title} onChange={set("title")} />{error("title")}</div>
        <div><label htmlFor="body" className="label">نص الرسالة</label><textarea id="body" name="body" className="textarea !min-h-[100px]" maxLength={400} value={draft.body} onChange={set("body")} />{error("body")}</div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label htmlFor="category" className="label">التصنيف</label><select id="category" name="category" className="select" value={draft.category} onChange={set("category")}>{Object.entries(CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div><label htmlFor="audience" className="label">الجمهور</label><select id="audience" name="audience" className="select" value={draft.audience} onChange={set("audience")}>{Object.entries(AUDIENCES).filter(([v]) => v !== "followers_and_guests").map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        </div>
        {draft.audience === "followers" ? (
          <div><label htmlFor="workId" className="label">العمل</label><select id="workId" name="workId" className="select" value={draft.workId} onChange={set("workId")}><option value="">اختر…</option>{works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}</select>{error("workId")}</div>
        ) : <input type="hidden" name="workId" value="" />}
        <div><label htmlFor="link" className="label">الصفحة المقصودة (اختياري)</label><input id="link" name="link" className="input" dir="ltr" list="pages" placeholder="/library" value={draft.link} onChange={set("link")} />
          <datalist id="pages"><option value="/library" /><option value="/circle" /><option value="/author" />{works.map((w) => <option key={w.id} value={`/works/${w.slug}`}>{w.title}</option>)}</datalist>{error("link")}</div>
        <div><label htmlFor="imageUrl" className="label">رابط صورة (اختياري، من صفحة الوسائط)</label><input id="imageUrl" name="imageUrl" className="input" dir="ltr" value={draft.imageUrl} onChange={set("imageUrl")} />{error("imageUrl")}</div>
        <div><label htmlFor="scheduledAt" className="label">موعد الجدولة (بتوقيت {timezone})</label><input id="scheduledAt" name="scheduledAt" type="datetime-local" className="input" dir="ltr" value={draft.scheduledAt} onChange={set("scheduledAt")} />{error("scheduledAt")}</div>
        {state?.error && <p role="alert" className="panel border-danger text-danger text-sm">{state.error}</p>}
        {state?.ok && <p role="status" className="panel border-ok text-ok text-sm">{state.ok}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" name="mode" value="send" className="btn btn-solid" disabled={pending}>أرسل الآن</button>
          <button type="submit" name="mode" value="schedule" className="btn" disabled={pending}>جدوِل</button>
          <button type="submit" name="mode" value="draft" className="btn btn-ghost" disabled={pending}>احفظ مسودة</button>
        </div>
      </form>
      <aside aria-label="معاينة الإشعار" className="self-start xl:sticky xl:top-24 space-y-3">
        <p className="eyebrow">معاينة</p>
        <div className="panel border-gold">
          <p className="text-xs text-muted mb-1">{CATEGORIES[draft.category as keyof typeof CATEGORIES]}</p>
          <p className="font-title text-2xl text-ivory break-words">{draft.title || "عنوان الإعلان"}</p>
          <p className="text-sm text-muted break-words">{draft.body || "نص الرسالة يظهر هنا."}</p>
          {draft.imageUrl.startsWith("https://") && <img src={draft.imageUrl} alt="" className="mt-3 w-full max-h-44 object-cover" />}
          {draft.link && <p className="text-xs text-gold mt-2" dir="ltr">{draft.link}</p>}
        </div>
        <p className="text-xs text-muted">يختلف شكل تنبيه المتصفح قليلًا من جهاز إلى آخر.</p>
      </aside>
    </div>
  );
}
