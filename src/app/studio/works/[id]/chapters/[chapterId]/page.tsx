import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { deleteChapter, saveChapter } from "@/app/actions/studio";
import { ChapterForm, ConfirmForm } from "@/components/studio";
import { utcToZonedInput } from "@/lib/tz";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ChapterEditor({ params, searchParams }: { params: Promise<{ id: string; chapterId: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { id, chapterId } = await params; const { saved } = await searchParams;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data: work, error: workError } = await supabase.from("works").select("id, title, slug").eq("id", id).maybeSingle();
  if (workError) throw new Error("تعذّر تحميل العمل في الاستوديو.");
  if (!work) notFound();
  const isNew = chapterId === "new";
  let initial = { number: 1, slug: "chapter-1", title: "", body: "", teaser: "", authorNote: "", atmosphereUrl: "", audioUrl: "", status: "draft", scheduledLocal: "" } as Parameters<typeof ChapterForm>[0]["initial"];
  if (isNew) {
    const { data: last, error } = await supabase.from("chapters").select("number").eq("work_id", id).order("number", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error("تعذّر تحميل رقم الفصل التالي.");
    const n = (last?.number ?? 0) + 1;
    initial = { ...initial, number: n, slug: `chapter-${n}` };
  } else {
    if (!UUID.test(chapterId)) notFound();
    const { data: c, error } = await supabase.from("chapters").select("*").eq("id", chapterId).eq("work_id", id).maybeSingle();
    if (error) throw new Error("تعذّر تحميل الفصل في الاستوديو.");
    if (!c) notFound();
    initial = { id: c.id, number: c.number, slug: c.slug, title: c.title, body: c.body, teaser: c.teaser ?? "", authorNote: c.author_note ?? "", atmosphereUrl: c.atmosphere_url ?? "", audioUrl: c.audio_url ?? "", status: c.status, scheduledLocal: c.scheduled_at ? utcToZonedInput(c.scheduled_at) : "" };
  }
  return (
    <div className="space-y-6">
      <p className="text-sm"><Link href={`/studio/works/${id}`} className="text-gold">← {work.title}</Link></p>
      <div className="flex items-center justify-between"><h1 className="font-title text-4xl text-gold">{isNew ? "فصل جديد" : `تحرير: ${initial.title}`}</h1>
        {!isNew && <ConfirmForm action={deleteChapter.bind(null, id, chapterId)} label="حذف الفصل" message="سيُحذف الفصل وتعليقاته نهائيًا. هل أنت متأكد؟" />}</div>
      {saved && <p role="status" className="panel border-ok text-ok">حُفظ الفصل.</p>}
      <ChapterForm action={saveChapter} workId={id} initial={initial} />
    </div>
  );
}
