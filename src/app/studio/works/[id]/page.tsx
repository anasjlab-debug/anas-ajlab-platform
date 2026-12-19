import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { deleteLore, deletePoem, deletePoll, deleteWork, quickChapterStatus, saveLore, savePoem, savePoll, saveWork, setPollActive } from "@/app/actions/studio";
import { Area, ConfirmForm, Input, QuickForm, Select, StudioForm } from "@/components/studio";
import { KIND_LABEL } from "@/lib/site";
import { formatDate, toArabicDigits } from "@/lib/text";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS: [string, string][] = [["draft", "مسودة"], ["published", "منشور"], ["archived", "مؤرشف"]];
const CH_STATUS: Record<string, string> = { draft: "مسودة", scheduled: "مجدول", published: "منشور", archived: "مؤرشف" };
const LORE: [string, string][] = [["character", "شخصية"], ["location", "مكان"], ["event", "حدث في الخط الزمني"], ["quote", "اقتباس"], ["illustration", "رسم"], ["literary_note", "ملاحظة أدبية"], ["author_note", "كواليس الكاتب"]];

export default async function EditWork({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { id } = await params; const { saved } = await searchParams;
  const supabase = await createClient();
  const isNew = id === "new";
  if (!isNew && !UUID.test(id)) notFound();
  const workResult = isNew ? { data: null, error: null } : await supabase.from("works").select("*").eq("id", id).maybeSingle();
  if (workResult.error) throw new Error("تعذّر تحميل العمل في الاستوديو.");
  const w = workResult.data;
  if (!isNew && !w) notFound();

  let chapters: { id: string; number: number; title: string; status: string; scheduled_at: string | null; published_at: string | null }[] = [];
  let poems: { id: string; position: number; title: string; slug: string; status: string }[] = [];
  let lore: { id: string; kind: string; title: string; reveal_after_chapter: number; status: string }[] = [];
  let polls: { id: string; kind: string; question: string; is_active: boolean }[] = [];
  if (!isNew) {
    const [chapterResult, poemResult, loreResult, pollResult] = await Promise.all([
      supabase.from("chapters").select("id, number, title, status, scheduled_at, published_at").eq("work_id", id).order("number"),
      supabase.from("poems").select("id, position, title, slug, status").eq("work_id", id).order("position"),
      supabase.from("lore_entries").select("id, kind, title, reveal_after_chapter, status").eq("work_id", id).order("kind"),
      supabase.from("polls").select("id, kind, question, is_active").eq("work_id", id).order("created_at", { ascending: false }),
    ]);
    if (chapterResult.error || poemResult.error || loreResult.error || pollResult.error) {
      throw new Error("تعذّر تحميل محتوى العمل في الاستوديو.");
    }
    chapters = chapterResult.data ?? [];
    poems = poemResult.data ?? [];
    lore = loreResult.data ?? [];
    polls = pollResult.data ?? [];
  }

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-title text-4xl text-gold">{isNew ? "عمل جديد" : w!.title}</h1>
        {!isNew && <div className="flex gap-2"><Link className="btn btn-sm" href={`/works/${w!.slug}`} target="_blank">عرض في الموقع</Link>
          <ConfirmForm action={deleteWork.bind(null, id)} label="حذف العمل" message="سيُحذف العمل وكل فصوله وتعليقاته نهائيًا. هل أنت متأكد؟" /></div>}
      </div>
      {saved && <p role="status" className="panel border-ok text-ok">حُفظ.</p>}

      <section aria-labelledby="work-h"><h2 id="work-h" className="sr-only">بيانات العمل</h2>
        <StudioForm action={saveWork} submit="حفظ العمل">
          <input type="hidden" name="id" value={isNew ? "" : id} />
          <div className="grid gap-4 md:grid-cols-2">
            <Input name="title" label="العنوان" defaultValue={w?.title} required />
            <Input name="slug" label="الرابط (لاتيني)" defaultValue={w?.slug} required dir="ltr" hint="مثل: my-novel — يظهر في عنوان الصفحة" />
            <Select name="kind" label="النوع" defaultValue={w?.kind ?? "novel"} options={Object.entries(KIND_LABEL)} />
            <Select name="status" label="الحالة" defaultValue={w?.status ?? "draft"} options={STATUS} />
          </div>
          <Input name="subtitle" label="عنوان فرعي" defaultValue={w?.subtitle} />
          <Area name="summary" label="الملخص / الغلاف الخلفي" defaultValue={w?.summary} rows={5} />
          <div className="grid gap-4 md:grid-cols-2">
            <Input name="coverUrl" label="رابط الغلاف" defaultValue={w?.cover_url} dir="ltr" hint="ارفعه من «الوسائط» ثم ألصق الرابط" />
            <Input name="accentColor" label="لون العمل المميّز" defaultValue={w?.accent_color} dir="ltr" placeholder="#c5a46d" hint="يمنح العمل هويته البصرية" />
            <Input name="keywords" label="كلمات مفتاحية" defaultValue={w?.keywords?.join("، ")} hint="افصل بينها بفاصلة" />
            <Input name="seoTitle" label="عنوان محركات البحث (اختياري)" defaultValue={w?.seo_title} />
          </div>
          <Input name="seoDescription" label="وصف محركات البحث (اختياري)" defaultValue={w?.seo_description} />
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2"><input type="checkbox" name="isFeatured" defaultChecked={w?.is_featured} /> العمل المختار في الصفحة الرئيسية</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="isSerialized" defaultChecked={w?.is_serialized} /> منشور على حلقات (متابعة وتوقعات)</label>
          </div>
        </StudioForm>
      </section>

      {!isNew && w!.kind !== "poetry" && (
        <section><div className="flex items-center justify-between mb-3"><h2 className="font-title text-2xl">الفصول</h2><Link className="btn btn-solid btn-sm" href={`/studio/works/${id}/chapters/new`}>فصل جديد</Link></div>
          {!chapters.length ? <p className="text-muted">لا فصول بعد.</p> : (
            <ul className="divide-y divide-line">{chapters.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/studio/works/${id}/chapters/${c.id}`} className="hover:text-gold"><span className="text-muted">{toArabicDigits(c.number)}.</span> <span className="font-title text-lg">{c.title}</span></Link>
                <span className="flex items-center gap-2 text-sm text-muted">{CH_STATUS[c.status]}{c.status === "scheduled" && c.scheduled_at && ` · ${formatDate(c.scheduled_at, true)}`}
                  {c.status !== "published" && <QuickForm action={quickChapterStatus.bind(null, c.id, "published")} label="انشر الآن" />}
                  {c.status === "published" && <QuickForm action={quickChapterStatus.bind(null, c.id, "archived")} label="أرشفة" />}</span></li>))}</ul>)}
        </section>
      )}

      {!isNew && w!.kind === "poetry" && (
        <section><h2 className="font-title text-2xl mb-3">القصائد</h2>
          <ul className="divide-y divide-line mb-6">{poems.map((p) => (<li key={p.id} className="flex items-center justify-between py-2"><span>{toArabicDigits(p.position)}. {p.title} <span className="text-muted text-sm">({CH_STATUS[p.status]})</span></span><ConfirmForm action={deletePoem.bind(null, id, p.id)} label="حذف" message="حذف هذه القصيدة نهائيًا؟" /></li>))}</ul>
          <details className="panel"><summary className="cursor-pointer text-gold">إضافة قصيدة</summary>
            <StudioForm action={savePoem} submit="حفظ القصيدة" className="space-y-3 mt-4"><input type="hidden" name="workId" value={id} />
              <div className="grid gap-3 md:grid-cols-3"><Input name="title" label="العنوان" required /><Input name="slug" label="الرابط (لاتيني)" required dir="ltr" /><Input name="position" label="الترتيب" type="number" defaultValue={poems.length + 1} required dir="ltr" /></div>
              <Area name="body" label="نص القصيدة (يُحفظ كل سطر كما كتبته)" rows={12} /><Select name="status" label="الحالة" options={STATUS} /></StudioForm></details></section>
      )}

      {!isNew && (
        <>
          <section><h2 className="font-title text-2xl mb-1">عالم العمل</h2><p className="text-sm text-muted mb-3">شخصيات وأماكن وخط زمني وملاحظات. «يظهر بعد الفصل» يؤجّل ظهور العنصر حتى يبلغ القارئ ذلك الفصل (0 = دائمًا).</p>
            <ul className="divide-y divide-line mb-4">{lore.map((l) => (<li key={l.id} className="flex items-center justify-between py-2"><span>{LORE.find(([k]) => k === l.kind)?.[1]} — {l.title} <span className="text-muted text-sm">· بعد الفصل {toArabicDigits(l.reveal_after_chapter)} · {CH_STATUS[l.status]}</span></span><ConfirmForm action={deleteLore.bind(null, id, l.id)} label="حذف" message="حذف هذا العنصر؟" /></li>))}</ul>
            <details className="panel"><summary className="cursor-pointer text-gold">إضافة عنصر</summary>
              <StudioForm action={saveLore} submit="إضافة" className="space-y-3 mt-4"><input type="hidden" name="workId" value={id} />
                <div className="grid gap-3 md:grid-cols-3"><Select name="kind" label="النوع" options={LORE} /><Input name="title" label="العنوان / الاسم" required /><Input name="reveal" label="يظهر بعد الفصل" type="number" defaultValue={0} dir="ltr" /></div>
                <Input name="eventLabel" label="موضع في الخط الزمني (للأحداث)" /><Area name="body" label="الوصف" rows={4} /><Select name="status" label="الحالة" options={STATUS} /></StudioForm></details></section>

          <section><h2 className="font-title text-2xl mb-3">استطلاعات وتوقعات</h2>
            <ul className="divide-y divide-line mb-4">{polls.map((p) => (<li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{p.question} <span className="text-muted text-sm">({p.kind === "prediction" ? "توقّع" : "استطلاع"} · {p.is_active ? "مفتوح" : "مغلق"})</span></span>
              <span className="flex gap-2"><QuickForm action={setPollActive.bind(null, id, p.id, !p.is_active)} label={p.is_active ? "إغلاق" : "فتح"} /><ConfirmForm action={deletePoll.bind(null, id, p.id)} label="حذف" message="حذف الاستطلاع وأصواته؟" /></span></li>))}</ul>
            <details className="panel"><summary className="cursor-pointer text-gold">استطلاع جديد</summary>
              <StudioForm action={savePoll} submit="إنشاء" className="space-y-3 mt-4"><input type="hidden" name="workId" value={id} />
                <Input name="question" label="السؤال" required /><Area name="options" label="الخيارات (كل خيار في سطر، من 2 إلى 8)" rows={4} />
                <div className="grid gap-3 md:grid-cols-2"><Select name="kind" label="النوع" options={[["poll", "استطلاع"], ["prediction", "توقّع"]]} /><Input name="closesAt" label="يُغلق في (اختياري)" type="datetime-local" dir="ltr" /></div></StudioForm></details></section>
        </>
      )}
    </div>
  );
}
