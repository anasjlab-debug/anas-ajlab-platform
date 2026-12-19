import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { quickChapterStatus } from "@/app/actions/studio";
import { QuickForm } from "@/components/studio";
import { EmptyState } from "@/components/WorkCard";
import { formatDate, toArabicDigits } from "@/lib/text";
import { Countdown } from "@/components/Countdown";

export default async function CalendarPage() {
  const supabase = await createClient();
  const [scheduledResult, recentResult] = await Promise.all([
    supabase.from("chapters").select("id, number, title, scheduled_at, work_id, works(title)").eq("status", "scheduled").order("scheduled_at"),
    supabase.from("chapters").select("id, number, title, published_at, work_id, works(title)").eq("status", "published").order("published_at", { ascending: false }).limit(10),
  ]);
  if (scheduledResult.error || recentResult.error) throw new Error("تعذّر تحميل تقويم النشر.");
  const scheduled = scheduledResult.data, recent = recentResult.data;
  type Row = { id: string; number: number; title: string; scheduled_at?: string; published_at?: string; work_id: string; works: { title: string } | null };
  const row = (c: Row, at: string | undefined) => (<li key={c.id} className="panel flex flex-wrap items-center justify-between gap-2">
    <Link href={`/studio/works/${c.work_id}/chapters/${c.id}`} className="hover:text-gold">{c.works?.title} — الفصل {toArabicDigits(c.number)}: {c.title}</Link><span className="text-sm text-muted">{at && formatDate(at, true)}</span></li>);
  const next = (scheduled as unknown as Row[] | null)?.[0];
  return (
    <div className="space-y-10">
      <h1 className="font-title text-4xl text-gold">تقويم النشر</h1>
      <p className="text-sm text-muted">تُنشر الفصول المجدولة من الخادم في موعدها دون حاجة لفتح المتصفح. الفصل الذي يحين موعده يصبح متاحًا للقرّاء في الحال.</p>
      {next?.scheduled_at && <div className="panel text-center"><p className="eyebrow">الفصل التالي</p><Countdown to={next.scheduled_at} /></div>}
      <section><h2 className="font-title text-2xl mb-3">المجدولة</h2>
        {!scheduled?.length ? <EmptyState title="لا فصول مجدولة" /> : <ul className="space-y-2">{(scheduled as unknown as Row[]).map((c) => (<div key={c.id}>{row(c, c.scheduled_at)}<div className="mt-1 flex gap-2"><QuickForm action={quickChapterStatus.bind(null, c.id, "published")} label="انشر الآن" /><QuickForm action={quickChapterStatus.bind(null, c.id, "draft")} label="أعد إلى مسودة" /></div></div>))}</ul>}</section>
      <section><h2 className="font-title text-2xl mb-3">آخر ما نُشر</h2>
        {!recent?.length ? <p className="text-muted text-sm">لا شيء بعد.</p> : <ul className="space-y-2">{(recent as unknown as Row[]).map((c) => row(c, c.published_at))}</ul>}</section>
    </div>
  );
}
