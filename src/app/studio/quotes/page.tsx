import { createClient } from "@/lib/supabase/server";
import { deleteQuote, saveQuote } from "@/app/actions/studio";
import { Area, ConfirmForm, Input, StudioForm } from "@/components/studio";
import { EmptyState } from "@/components/WorkCard";

export default async function QuotesPage() {
  const supabase = await createClient();
  const [quotesResult, worksResult] = await Promise.all([
    supabase.from("quotes").select("id, text, show_on, source_note, works(title)").order("created_at", { ascending: false }),
    supabase.from("works").select("id, title").order("title"),
  ]);
  if (quotesResult.error || worksResult.error) throw new Error("تعذّر تحميل الاقتباسات.");
  const quotes = quotesResult.data, works = worksResult.data;
  return (
    <div className="space-y-10">
      <h1 className="font-title text-4xl text-gold">الاقتباسات</h1>
      <p className="text-sm text-muted">اقتباس اليوم يظهر في الصفحة الرئيسية. ثبّت اقتباسًا ليوم معيّن، وإلا تدور الاقتباسات تلقائيًا يومًا بعد يوم.</p>
      <StudioForm action={saveQuote} submit="إضافة اقتباس">
        <Area name="text" label="نص الاقتباس" rows={3} />
        <div className="grid gap-4 md:grid-cols-3">
          <div><label htmlFor="workId" className="label">من عمل (اختياري)</label><select id="workId" name="workId" className="select"><option value="">—</option>{works?.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}</select></div>
          <Input name="sourceNote" label="مصدر (إن لم يكن من عمل)" /><Input name="showOn" label="تثبيت ليوم (اختياري)" type="date" dir="ltr" />
        </div>
      </StudioForm>
      {!quotes?.length ? <EmptyState title="لا اقتباسات بعد" /> : (
        <ul className="space-y-2">{quotes.map((q) => (<li key={q.id} className="panel flex items-start justify-between gap-4"><div><p className="font-title text-xl">{q.text}</p><p className="text-xs text-muted">{(q.works as unknown as { title: string } | null)?.title ?? q.source_note}{q.show_on && ` · مثبّت: ${q.show_on}`}</p></div><ConfirmForm action={deleteQuote.bind(null, q.id)} label="حذف" message="حذف الاقتباس؟" /></li>))}</ul>)}
    </div>
  );
}
