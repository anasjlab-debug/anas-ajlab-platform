import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDate, toArabicDigits } from "@/lib/text";
import { EmptyState } from "@/components/WorkCard";

export default async function StudioHome() {
  const supabase = await createClient();
  const [{ data: d }, { data: top }, { data: upcoming }] = await Promise.all([
    supabase.rpc("admin_dashboard"),
    supabase.from("chapter_stats").select("views, completions, chapters(number, title, works(title))").order("views", { ascending: false }).limit(5),
    supabase.from("chapters").select("id, number, title, scheduled_at, work_id, works(title)").eq("status", "scheduled").order("scheduled_at").limit(5),
  ]);
  const stat = (k: string) => toArabicDigits(Number((d as Record<string, number> | null)?.[k] ?? 0));
  const cards: [string, string, string?][] = [
    ["تعليقات تنتظر المراجعة", "comments_pending", "/studio/moderation"], ["بلاغات مفتوحة", "reports_open", "/studio/moderation"], ["توقعات تنتظر المراجعة", "predictions_pending", "/studio/moderation"],
    ["فصول مجدولة", "chapters_scheduled", "/studio/calendar"], ["فصول منشورة", "chapters_published"], ["أعمال منشورة", "works_published"],
    ["قرّاء مسجّلون", "readers", "/studio/readers"], ["قرّاء جدد (٧ أيام)", "new_readers_7d"], ["مرات القراءة", "views_total"], ["فصول أُتمّت", "completions_total"],
  ];
  return (
    <div className="space-y-10">
      <h1 className="font-title text-4xl text-gold">لوحة التحكم</h1>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">{cards.map(([l, k, href]) => {
        const inner = (<><p className="font-title text-3xl text-gold">{stat(k)}</p><p className="text-sm text-muted">{l}</p></>);
        return href ? <Link key={k} href={href} className="panel hover:border-gold">{inner}</Link> : <div key={k} className="panel">{inner}</div>;
      })}</div>
      <div className="flex flex-wrap gap-3"><Link href="/studio/works/new" className="btn btn-solid">عمل جديد</Link><Link href="/studio/media" className="btn">رفع وسائط</Link></div>
      <div className="grid gap-8 lg:grid-cols-2">
        <section><h2 className="font-title text-2xl mb-3">الأكثر قراءة</h2>
          {!top?.length ? <EmptyState title="لا بيانات بعد" /> : <ol className="space-y-2">{top.map((t, i) => { const c = t.chapters as unknown as { number: number; title: string; works: { title: string } } | null; return c && (<li key={i} className="panel flex justify-between"><span>{c.works.title} — {c.title}</span><span className="text-muted text-sm">{toArabicDigits(Number(t.views))} قراءة · {toArabicDigits(Number(t.completions))} إتمام</span></li>); })}</ol>}</section>
        <section><h2 className="font-title text-2xl mb-3">القادم في الجدول</h2>
          {!upcoming?.length ? <EmptyState title="لا فصول مجدولة">أنشئ فصلًا واختر «مجدول».</EmptyState> : <ul className="space-y-2">{upcoming.map((u) => (<li key={u.id} className="panel"><Link className="hover:text-gold" href={`/studio/works/${u.work_id}/chapters/${u.id}`}>{(u.works as unknown as { title: string })?.title} — الفصل {toArabicDigits(u.number)}: {u.title}</Link><p className="text-sm text-muted">{u.scheduled_at && formatDate(u.scheduled_at, true)}</p></li>))}</ul>}</section>
      </div>
    </div>
  );
}
