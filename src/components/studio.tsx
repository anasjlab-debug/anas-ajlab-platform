/* eslint-disable @next/next/no-img-element -- direct previews of Supabase Storage uploads */
"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import type { ActionState } from "@/app/actions/result";
import { readingMinutes, toArabicDigits, toBlocks } from "@/lib/text";
import { zonedLocalToUtc } from "@/lib/tz";
import { createClient } from "@/lib/supabase/client";

export function StudioForm({ action, children, submit = "حفظ", className = "space-y-4" }: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>; children: React.ReactNode; submit?: string; className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const messages = state?.fields ? Object.values(state.fields) : [];
  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error && <p role="alert" className="panel border-danger text-danger text-sm">{state.error}</p>}
      {messages.length > 0 && <ul role="alert" className="panel border-danger text-danger text-sm list-disc ps-5">{messages.map((m, i) => <li key={i}>{m}</li>)}</ul>}
      {state?.ok && <p role="status" className="panel border-ok text-ok text-sm">{state.ok}</p>}
      <button className="btn btn-solid" disabled={pending}>{pending ? "جارٍ الحفظ…" : submit}</button>
    </form>
  );
}

/** Destructive actions always ask first. */
export function ConfirmForm({ action, label, message, className = "btn btn-danger btn-sm" }: { action: () => Promise<ActionState>; label: string; message: string; className?: string }) {
  const [state, formAction, pending] = useActionState(async () => action(), null);
  return (
    <form action={formAction} onSubmit={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>
      {state?.error && <p role="alert" className="text-danger text-xs">{state.error}</p>}
      {state?.ok && <p role="status" className="text-ok text-xs">{state.ok}</p>}
      <button className={className} type="submit" disabled={pending}>{pending ? "جارٍ التنفيذ…" : label}</button>
    </form>
  );
}

export function QuickForm({ action, label, className = "btn btn-ghost btn-sm" }: { action: () => Promise<ActionState>; label: string; className?: string }) {
  const [state, formAction, pending] = useActionState(async () => action(), null);
  return (
    <form action={formAction}>
      {state?.error && <p role="alert" className="text-danger text-xs">{state.error}</p>}
      {state?.ok && <p role="status" className="text-ok text-xs">{state.ok}</p>}
      <button className={className} type="submit" disabled={pending}>{pending ? "جارٍ التنفيذ…" : label}</button>
    </form>
  );
}

export function Input({ name, label, defaultValue, type = "text", required, dir, hint, placeholder }: { name: string; label: string; defaultValue?: string | number | null; type?: string; required?: boolean; dir?: "ltr" | "rtl"; hint?: string; placeholder?: string }) {
  return (<div><label htmlFor={name} className="label">{label}</label><input id={name} name={name} type={type} defaultValue={defaultValue ?? ""} required={required} dir={dir} placeholder={placeholder} className="input" />{hint && <p className="text-xs text-muted mt-1">{hint}</p>}</div>);
}
export function Area({ name, label, defaultValue, rows = 5, hint }: { name: string; label: string; defaultValue?: string | null; rows?: number; hint?: string }) {
  return (<div><label htmlFor={name} className="label">{label}</label><textarea id={name} name={name} rows={rows} defaultValue={defaultValue ?? ""} className="textarea font-read !text-lg" />{hint && <p className="text-xs text-muted mt-1">{hint}</p>}</div>);
}
export function Select({ name, label, defaultValue, options }: { name: string; label: string; defaultValue?: string; options: [string, string][] }) {
  return (<div><label htmlFor={name} className="label">{label}</label><select id={name} name={name} defaultValue={defaultValue} className="select">{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>);
}

export function ChapterForm({ action, workId, initial }: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>; workId: string;
  initial: { id?: string; number: number; slug: string; title: string; body: string; teaser: string; authorNote: string; atmosphereUrl: string; audioUrl: string; status: string; scheduledLocal: string };
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [body, setBody] = useState(initial.body);
  const [status, setStatus] = useState(initial.status);
  const [when, setWhen] = useState(initial.scheduledLocal);
  const [preview, setPreview] = useState(false);
  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  const utc = useMemo(() => (when ? zonedLocalToUtc(when) : null), [when]);
  const messages = state?.fields ? Object.values(state.fields) : [];

  // warn before leaving with unsaved edits
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty]);

  return (
    <form action={formAction} onChange={() => setDirty(true)} onSubmit={() => setDirty(false)} className="space-y-5">
      <input type="hidden" name="workId" value={workId} /><input type="hidden" name="id" value={initial.id ?? ""} />
      <div className="grid gap-4 md:grid-cols-[1fr_120px_1fr]">
        <Input name="title" label="عنوان الفصل" defaultValue={initial.title} required />
        <Input name="number" label="الرقم" type="number" defaultValue={initial.number} required dir="ltr" />
        <Input name="slug" label="الرابط (لاتيني)" defaultValue={initial.slug} required dir="ltr" hint="مثل: chapter-1" />
      </div>
      <div>
        <div className="flex items-center justify-between mb-1"><label htmlFor="body" className="label !mb-0">نص الفصل</label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreview((p) => !p)}>{preview ? "تحرير" : "معاينة"}</button></div>
        <textarea id="body" name="body" value={body} onChange={(e) => setBody(e.target.value)} className={`textarea font-read !text-xl !min-h-[28rem] ${preview ? "hidden" : ""}`} required />
        {preview && (
          <div className="reader p-6 border border-line min-h-[28rem]" data-theme="dark"><div className="prose-ar">{toBlocks(body).map((b, i) => b.type === "p" ? <p key={i} className="whitespace-pre-line">{b.text}</p> : <div key={i} className="scene-break">* * *</div>)}</div></div>
        )}
        <p className="text-xs text-muted mt-1">{toArabicDigits(words)} كلمة · ≈ {toArabicDigits(readingMinutes(body))} دقيقة قراءة · سطر فارغ = فقرة جديدة · سطر <bdi>***</bdi> = فاصل مشهد</p>
      </div>
      <Area name="teaser" label="تشويقة الفصل (تظهر قبل النشر وفي الإشعارات)" defaultValue={initial.teaser} rows={3} />
      <Area name="authorNote" label="كلمة الكاتب (اختياري، تظهر أسفل الفصل)" defaultValue={initial.authorNote} rows={3} />
      <div className="grid gap-4 md:grid-cols-2">
        <Input name="atmosphereUrl" label="رابط صورة الفصل (اختياري)" defaultValue={initial.atmosphereUrl} dir="ltr" hint="ارفع الصورة من «الوسائط» وألصق الرابط" />
        <Input name="audioUrl" label="رابط موسيقى هادئة (اختياري)" defaultValue={initial.audioUrl} dir="ltr" hint="لا تُشغَّل تلقائيًا أبدًا" />
      </div>
      <div className="panel space-y-3">
        <div className="grid gap-4 md:grid-cols-2">
          <div><label htmlFor="status" className="label">الحالة</label>
            <select id="status" name="status" value={status} onChange={(e) => setStatus(e.target.value)} className="select">
              <option value="draft">مسودة</option><option value="scheduled">مجدول</option><option value="published">منشور الآن</option><option value="archived">مؤرشف</option></select></div>
          {status === "scheduled" && (
            <div><label htmlFor="scheduledAt" className="label">موعد النشر</label>
              <input id="scheduledAt" name="scheduledAt" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="input" dir="ltr" required /></div>)}
        </div>
        {status === "scheduled" && utc && <p className="text-sm text-muted">سيُنشر تلقائيًا في: <b dir="ltr" className="text-ivory">{utc.toISOString().replace("T", " ").slice(0, 16)} UTC</b> — تأكد أن هذا هو الموعد الذي تقصده. يُنشر من الخادم حتى لو أُغلق المتصفح.</p>}
        {status === "published" && <p className="text-sm text-gold">سيصبح الفصل متاحًا للجميع فور الحفظ، ويُشعَر المتابعون.</p>}
      </div>
      {state?.error && <p role="alert" className="panel border-danger text-danger text-sm">{state.error}</p>}
      {messages.length > 0 && <ul role="alert" className="panel border-danger text-danger text-sm list-disc ps-5">{messages.map((m, i) => <li key={i}>{m}</li>)}</ul>}
      <button className="btn btn-solid" disabled={pending}>{pending ? "جارٍ الحفظ…" : "حفظ الفصل"}</button>
    </form>
  );
}

const BUCKETS: Record<string, { label: string; mimes: string[]; max: number }> = {
  covers: { label: "أغلفة وصور الكاتب", mimes: ["image/jpeg", "image/png", "image/webp"], max: 5 * 1024 * 1024 },
  media: { label: "صور الفصول", mimes: ["image/jpeg", "image/png", "image/webp"], max: 5 * 1024 * 1024 },
  audio: { label: "صوتيات", mimes: ["audio/mpeg", "audio/ogg", "audio/mp4"], max: 15 * 1024 * 1024 },
};

/** Uploads straight from the browser to Supabase Storage using the administrator's own session. */
export function MediaManager() {
  const [bucket, setBucket] = useState("covers");
  const [files, setFiles] = useState<{ name: string; url: string }[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const supabase = useMemo(() => createClient(), []);

  const list = async (b: string) => {
    const { data } = await supabase.storage.from(b).list("", { limit: 60, sortBy: { column: "created_at", order: "desc" } });
    return (data ?? []).filter((f) => f.name && !f.name.endsWith("/")).map((f) => ({ name: f.name, url: supabase.storage.from(b).getPublicUrl(f.name).data.publicUrl }));
  };
  const refresh = async (b: string) => setFiles(await list(b));
  useEffect(() => {
    let cancelled = false;
    list(bucket).then((f) => { if (!cancelled) setFiles(f); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket]);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    const rule = BUCKETS[bucket];
    if (!rule.mimes.includes(file.type)) return setMsg(`النوع غير مسموح. المسموح: ${rule.mimes.join("، ")}`);
    if (file.size > rule.max) return setMsg(`الملف أكبر من ${toArabicDigits(rule.max / 1024 / 1024)} ميغابايت`);
    setBusy(true); setMsg(null);
    const ext = file.type.split("/")[1].replace("mpeg", "mp3").replace("mp4", "m4a");
    const name = `${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(bucket).upload(name, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
    setBusy(false);
    if (error) return setMsg("تعذّر الرفع. تأكد أنك مسجّل كمسؤول.");
    setMsg("تم الرفع. انسخ الرابط من القائمة."); refresh(bucket);
  };
  const remove = async (name: string) => { if (!window.confirm("حذف هذا الملف نهائيًا؟ ستنكسر الروابط التي تستعمله.")) return; await supabase.storage.from(bucket).remove([name]); refresh(bucket); };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <div><label htmlFor="bucket" className="label">المجلد</label><select id="bucket" className="select" value={bucket} onChange={(e) => setBucket(e.target.value)}>{Object.entries(BUCKETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div><label htmlFor="file" className="label">ملف جديد</label><input id="file" type="file" accept={BUCKETS[bucket].mimes.join(",")} disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} className="input" /></div>
      </div>
      {msg && <p role="status" className="panel text-sm">{msg}</p>}
      {files.length === 0 ? <p className="text-muted text-sm">لا ملفات في هذا المجلد.</p> : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{files.map((f) => (
          <li key={f.name} className="panel space-y-2">
            {bucket !== "audio" ? <img src={f.url} alt="" className="h-32 w-full object-cover" loading="lazy" /> : <audio controls preload="none" src={f.url} className="w-full" />}
            <input readOnly value={f.url} dir="ltr" className="input !text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="رابط الملف" />
            <div className="flex gap-2"><button className="btn btn-sm" onClick={() => navigator.clipboard.writeText(f.url).then(() => setMsg("نُسخ الرابط"))}>نسخ</button><button className="btn btn-danger btn-sm" onClick={() => remove(f.name)}>حذف</button></div>
          </li>))}</ul>)}
    </div>
  );
}

export function RevealEmail({ userId, reveal }: { userId: string; reveal: (id: string) => Promise<{ email?: string; error?: string }> }) {
  const [v, setV] = useState<string | null>(null);
  if (v) return <span dir="ltr" className="text-sm">{v}</span>;
  return <button className="btn btn-ghost btn-sm" onClick={async () => { if (!window.confirm("سيُسجَّل في سجل التدقيق أنك اطلعت على هذا البريد. متابعة؟")) return; const r = await reveal(userId); setV(r.email ?? r.error ?? "—"); }}>إظهار البريد</button>;
}
