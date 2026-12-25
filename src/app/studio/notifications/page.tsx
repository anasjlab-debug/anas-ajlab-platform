import { randomUUID } from "node:crypto";
import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteAnnouncement, saveAutoNotify } from "@/app/actions/notifications";
import { ConfirmForm, StudioForm } from "@/components/studio";
import { AUDIENCES, CATEGORIES, STATUSES, emptyDraft, type Draft } from "@/lib/notifications";
import { vapidConfig } from "@/lib/push/send";
import { formatDate, toArabicDigits } from "@/lib/text";
import { SITE_TZ, utcToZonedInput } from "@/lib/tz";
import { siteUrl } from "@/lib/site";
import { Composer } from "./composer";

export const metadata: Metadata = { title: "مركز الإشعارات" };

type Row = {
  id: string; source: string; category: keyof typeof CATEGORIES; audience: keyof typeof AUDIENCES; title: string; status: keyof typeof STATUSES;
  scheduled_at: string | null; sent_at: string | null; created_at: string; inapp_recipients: number; push_recipients: number;
  inapp_read: number; inapp_clicked: number; push_sent: number; push_pending: number; push_failed: number; push_expired: number; push_clicked: number;
};

export default async function NotificationCenter({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await requireAdmin();
  const { edit } = await searchParams;
  const supabase = await createClient();

  // Tell the database scheduler where the sender lives (production only).
  if (process.env.VERCEL_ENV === "production" && siteUrl().startsWith("https://")) {
    await supabase.rpc("admin_set_dispatch_url", { p_url: `${siteUrl().replace(/\/$/, "")}/api/push/dispatch` });
  }

  const [history, overview, settings, works] = await Promise.all([
    supabase.rpc("admin_announcements", { p_limit: 40 }),
    supabase.rpc("admin_notification_overview"),
    supabase.from("site_settings").select("auto_notify").eq("id", 1).single(),
    supabase.from("works").select("id, slug, title").eq("status", "published").order("title"),
  ]);
  if (history.error || overview.error || settings.error) {
    console.error("Notification Center unavailable", history.error?.message ?? overview.error?.message ?? settings.error?.message);
    return (<div className="space-y-4"><h1 className="font-title text-4xl text-gold">مركز الإشعارات</h1>
      <p className="panel border-danger text-sm">تعذّر تحميل المركز. تأكّد من تطبيق ترقية قاعدة البيانات <span dir="ltr">0008_notification_center.sql</span>.</p></div>);
  }
  const rows = (history.data ?? []) as Row[];
  const o = overview.data as { readers: number; devices: number; devices_anonymous: number; queue_pending: number; dispatch_connected: boolean };

  let initial: Draft = emptyDraft(randomUUID());
  if (edit && /^[0-9a-f-]{36}$/i.test(edit)) {
    const { data } = await supabase.from("announcements").select("*").eq("id", edit).in("status", ["draft", "scheduled"]).maybeSingle();
    if (data) initial = { id: data.id, title: data.title, body: data.body ?? "", category: data.category, audience: data.audience, link: data.link ?? "",
      imageUrl: data.image_url ?? "", workId: data.work_id ?? "", scheduledAt: data.scheduled_at ? utcToZonedInput(data.scheduled_at) : "" };
  }
  const n = (value: number) => toArabicDigits(value);
  const stats: [string, number][] = [["قارئ مسجّل", o.readers], ["جهاز مشترك", o.devices], ["منها لزوار", o.devices_anonymous], ["في الانتظار", o.queue_pending]];

  return (
    <div className="space-y-10">
      <h1 className="font-title text-4xl text-gold">مركز الإشعارات</h1>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{stats.map(([label, value]) => (
        <div key={label} className="panel flex flex-col-reverse"><dt className="text-sm text-muted">{label}</dt><dd className="font-title text-4xl text-gold">{n(value)}</dd></div>))}</dl>

      {!vapidConfig() && <p role="status" className="panel border-gold text-sm">الإشعارات الداخلية تعمل. تنبيهات المتصفح متوقفة حتى تُضبط مفاتيح <span dir="ltr">VAPID</span> في الخادم.</p>}
      {vapidConfig() && !o.dispatch_connected && <p role="status" className="panel border-gold text-sm">المُرسل المجدول غير مربوط بعد: يُربط تلقائيًا عند فتح هذه الصفحة على موقع الإنتاج.</p>}

      <section>
        <h2 className="font-title text-2xl mb-3">{edit && initial.title ? "تعديل الإعلان" : "إعلان جديد"}</h2>
        <Composer key={edit ?? "new"} initial={initial} works={works.data ?? []} timezone={SITE_TZ} />
      </section>

      <section className="panel">
        <h2 className="font-title text-2xl mb-2">الإشعارات التلقائية</h2>
        <StudioForm action={saveAutoNotify} submit="حفظ" className="space-y-3">
          <label className="flex items-start gap-2"><input type="checkbox" name="auto" defaultChecked={settings.data.auto_notify} className="mt-2" /> أبلغ القرّاء تلقائيًا عند نشر رواية أو عمل أو فصل أو قصيدة</label>
          <p className="text-xs text-muted">لا يُرسل شيء للمسودات أو التعديلات أو إعادة النشر. أوقفها مؤقتًا قبل استيراد محتوى قديم دفعة واحدة.</p>
        </StudioForm>
      </section>

      <section>
        <h2 className="font-title text-2xl mb-3">السجل</h2>
        {!rows.length ? <p className="text-muted text-sm">لا إعلانات بعد.</p> : (
          <ul className="space-y-3">{rows.map((r) => (
            <li key={r.id} className="panel">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-title text-xl break-words min-w-0">{r.title}</p>
                <span className={`text-xs border px-2 ${r.status === "sent" ? "border-ok text-ok" : "border-gold text-gold"}`}>{STATUSES[r.status]}</span>
              </div>
              <p className="text-xs text-muted">{CATEGORIES[r.category]} · {AUDIENCES[r.audience]}{r.source !== "manual" && " · تلقائي"}</p>
              <p className="text-xs text-muted">{r.status === "sent" && r.sent_at ? `أُرسل ${formatDate(r.sent_at, true)}` : r.status === "scheduled" && r.scheduled_at ? `موعده ${formatDate(r.scheduled_at, true)}` : `أُنشئ ${formatDate(r.created_at, true)}`}</p>
              {r.status === "sent" ? (
                <dl className="mt-2 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
                  <div><dt className="inline text-muted">داخل المنصة: </dt><dd className="inline">المستلمون: {n(r.inapp_recipients)}، قرأه: {n(r.inapp_read)}، فتحه: {n(r.inapp_clicked)}</dd></div>
                  <div><dt className="inline text-muted">تنبيهات الأجهزة: </dt><dd className="inline">الأجهزة: {n(r.push_recipients)}، وصل لخدمة الإشعار: {n(r.push_sent)}، ينتظر: {n(r.push_pending)}، فشل: {n(r.push_failed)}، منتهٍ: {n(r.push_expired)}، نقر: {n(r.push_clicked)}</dd></div>
                </dl>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={`/studio/notifications?edit=${r.id}`} className="btn btn-sm">تعديل</Link>
                  <ConfirmForm action={deleteAnnouncement.bind(null, r.id)} label="حذف" message="حذف هذا الإعلان؟" />
                </div>
              )}
            </li>))}</ul>)}
      </section>
    </div>
  );
}
