import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getChapterList, getComments, getLore, getNextUpcoming, getPolls, getPoems, getPredictions, getWork } from "@/lib/data";
import { Cover, EmptyState } from "@/components/WorkCard";
import { Countdown } from "@/components/Countdown";
import { Comments } from "@/components/Comments";
import { PollCard, PredictionForm, WorkActions } from "@/components/community";
import { KIND_LABEL, siteUrl } from "@/lib/site";
import { formatDate, toArabicDigits, toBlocks, truncate } from "@/lib/text";
import { isAllowedStorageImageUrl } from "@/lib/storage-url";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ commentsPage?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const work = await getWork((await params).slug);
  if (!work) return { title: "غير موجود", robots: { index: false } };
  const description = work.seo_description || truncate(work.summary ?? `${KIND_LABEL[work.kind]} بقلم أنس أجلاب`, 160);
  const coverUrl = isAllowedStorageImageUrl(work.cover_url, ["covers"]) ? work.cover_url : undefined;
  return {
    title: work.seo_title || work.title, description, keywords: work.keywords,
    alternates: { canonical: `/works/${work.slug}` },
    openGraph: { type: "book", title: work.title, description, url: `/works/${work.slug}`, images: coverUrl ? [{ url: coverUrl }] : undefined },
  };
}

const LORE_LABEL: Record<string, string> = { character: "الشخصيات", location: "الأماكن", event: "الخط الزمني", quote: "اقتباسات", illustration: "رسومات", literary_note: "ملاحظات أدبية", author_note: "كواليس الكاتب" };

export default async function WorkPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { commentsPage } = await searchParams;
  const rawPage = Array.isArray(commentsPage) ? commentsPage[0] : commentsPage;
  const page = rawPage && /^\d{1,5}$/.test(rawPage) ? Number(rawPage) : 1;
  const work = await getWork(slug);
  if (!work) notFound();
  const viewer = await getViewer();
  const supabase = await createClient();

  const [chapters, poems, lore, next, polls, predictions, discussion] = await Promise.all([
    getChapterList(work.id), getPoems(work.id), getLore(work.id), getNextUpcoming(work.id), getPolls(work.id), getPredictions(work.id), getComments({ workId: work.id }, page),
  ]);

  let following = false, favorite = false, maxRead = 0, resume: { number: number } | null = null;
  if (viewer) {
    const [f, v, prog] = await Promise.all([
      supabase.from("follows").select("work_id").eq("work_id", work.id).maybeSingle(),
      supabase.from("favorites").select("work_id").eq("work_id", work.id).maybeSingle(),
      supabase.from("reading_progress").select("chapter_id, completed, updated_at").eq("work_id", work.id).order("updated_at", { ascending: false }),
    ]);
    if (f.error || v.error || prog.error) throw new Error("تعذّر تحميل حالة القراءة لهذا العمل.");
    following = !!f.data; favorite = !!v.data;
    const numberById = new Map(chapters.map((c) => [c.id, c.number]));
    for (const p of prog.data ?? []) if (p.completed) maxRead = Math.max(maxRead, numberById.get(p.chapter_id) ?? 0);
    const last = prog.data?.[0];
    if (last && numberById.has(last.chapter_id)) resume = { number: numberById.get(last.chapter_id)! };
  }
  const visibleLore = lore.filter((l) => l.reveal_after_chapter === 0 || l.reveal_after_chapter <= maxRead);
  const hiddenLore = lore.length - visibleLore.length;
  const loreGroups = Object.entries(Object.groupBy(visibleLore, (l) => l.kind));
  const first = chapters[0];
  const path = `/works/${work.slug}`;
  const coverUrl = isAllowedStorageImageUrl(work.cover_url, ["covers"]) ? work.cover_url : null;
  const jsonLd = { "@context": "https://schema.org", "@type": work.kind === "poetry" ? "Book" : "CreativeWorkSeries", name: work.title, author: { "@type": "Person", name: "Anas Ajlab" }, inLanguage: "ar", url: `${siteUrl()}${path}`, ...(coverUrl ? { image: coverUrl } : {}), ...(work.summary ? { description: work.summary } : {}) };

  return (
    <div className="container-x work-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <header className="work-hero grid gap-10 md:grid-cols-[minmax(220px,300px)_1fr]">
        <div className="work-hero-cover max-w-[300px] mx-auto md:mx-0 w-full"><Cover work={work} /></div>
        <div className="work-hero-copy">
          <span className="badge">{KIND_LABEL[work.kind]}</span>{work.status === "archived" && <span className="badge ms-2 !text-muted">مؤرشف</span>}
          <h1 className="work-hero-title font-title mt-3" style={{ color: work.accent_color ?? undefined }}>{work.title}</h1>
          {work.subtitle && <p className="font-title text-2xl text-muted">{work.subtitle}</p>}
          {work.summary && <div className="work-hero-summary font-read text-xl leading-loose mt-5 space-y-3">{toBlocks(work.summary).map((b, i) => b.type === "p" ? <p key={i}>{b.text}</p> : null)}</div>}
          <div className="flex flex-wrap gap-3 mt-6">
            {resume ? <Link className="btn btn-solid" href={`${path}/chapters/${resume.number}`}>تابع القراءة (الفصل {toArabicDigits(resume.number)})</Link>
              : first ? <Link className="btn btn-solid" href={`${path}/chapters/${first.number}`}>ابدأ القراءة</Link> : poems[0] ? <Link className="btn btn-solid" href={`${path}/poems/${poems[0].slug}`}>ابدأ القراءة</Link> : null}
          </div>
          {work.is_serialized && <div className="mt-4"><WorkActions workId={work.id} slug={work.slug} following={following} favorite={favorite} loggedIn={!!viewer} /></div>}
          {!work.is_serialized && <div className="mt-4"><WorkActions workId={work.id} slug={work.slug} following={following} favorite={favorite} loggedIn={!!viewer} /></div>}
        </div>
      </header>

      {next && (
        <section className="panel mt-12 text-center" aria-label="الفصل القادم">
          <p className="eyebrow">الفصل القادم · {toArabicDigits(next.number)}</p>
          {next.teaser && <p className="font-title text-2xl my-2">{next.teaser}</p>}
          <p className="text-sm text-muted mb-2">{formatDate(next.scheduled_at, true)}</p>
          <Countdown to={next.scheduled_at} />
        </section>
      )}

      {work.kind === "poetry" ? (
        <section className="mt-14"><h2 className="font-title text-3xl text-gold mb-4">القصائد</h2>
          {poems.length === 0 ? <EmptyState title="لا قصائد منشورة بعد" /> : (
            <ol className="divide-y divide-line">{poems.map((p) => (<li key={p.id}><Link href={`${path}/poems/${p.slug}`} className="flex gap-4 py-3 hover:text-gold"><span className="text-muted w-8">{toArabicDigits(p.position)}</span><span className="font-title text-xl">{p.title}</span></Link></li>))}</ol>)}
        </section>
      ) : (
        <section className="mt-14"><h2 className="font-title text-3xl text-gold mb-4">الفصول</h2>
          {chapters.length === 0 ? <EmptyState title="لا فصول منشورة بعد">تابع العمل لتصلك إشعارات عند نشر الفصل الأول.</EmptyState> : (
            <ol className="divide-y divide-line">{[...chapters].reverse().map((c) => (
              <li key={c.id}><Link href={`${path}/chapters/${c.number}`} className="flex flex-wrap items-baseline justify-between gap-2 py-3 hover:text-gold">
                <span><span className="text-muted">{toArabicDigits(c.number)}.</span> <span className="font-title text-xl">{c.title}</span></span>
                <span className="text-xs text-muted">{toArabicDigits(c.reading_minutes)} د · {c.published_at && formatDate(c.published_at)}</span></Link></li>))}</ol>)}
        </section>
      )}

      {(loreGroups.length > 0 || hiddenLore > 0) && (
        <section className="mt-14"><h2 className="font-title text-3xl text-gold mb-4">عالم العمل</h2>
          {loreGroups.map(([kind, items]) => (
            <div key={kind} className="mb-8"><h3 className="eyebrow mb-3">{LORE_LABEL[kind] ?? kind}</h3>
              <div className="grid gap-4 md:grid-cols-2">{items!.map((l) => (<article key={l.id} className="panel"><h4 className="font-title text-xl">{l.title}</h4>{l.event_label && <p className="text-xs text-gold">{l.event_label}</p>}{l.body && <p className="text-muted mt-1 whitespace-pre-wrap">{l.body}</p>}</article>))}</div></div>))}
          {hiddenLore > 0 && <p className="text-sm text-muted">{viewer ? `${toArabicDigits(hiddenLore)} عنصر إضافي ينفتح كلما تقدّمت في القراءة، حمايةً لك من الحرق.` : "سجّل الدخول وتابع القراءة لتنفتح عناصر إضافية دون حرق للأحداث."}</p>}
        </section>
      )}

      {(polls.length > 0 || work.is_serialized) && (
        <section className="mt-14"><h2 className="font-title text-3xl text-gold mb-4">استطلاعات وتوقعات</h2>
          <div className="grid gap-4 md:grid-cols-2">{polls.map((p) => <PollCard key={p.id} poll={p} path={path} loggedIn={!!viewer} />)}</div>
          {work.is_serialized && (<div className="mt-6 grid gap-6 md:grid-cols-2">
            <div><PredictionForm workId={work.id} path={path} loggedIn={!!viewer} /></div>
            <ul className="space-y-2">{predictions.map((p) => (<li key={p.id} className="panel text-sm"><b>{p.profiles?.display_name ?? "قارئ"}</b>{p.status === "pending" && <span className="badge ms-2 !text-muted">قيد المراجعة</span>}<p className="mt-1">{p.body}</p></li>))}</ul></div>)}
        </section>
      )}

      <Comments comments={discussion.comments} reactions={discussion.reactions} mine={discussion.mine} workId={work.id} path={path} viewerId={viewer?.id ?? null} page={discussion.page} pageCount={discussion.pageCount} total={discussion.total} />
    </div>
  );
}
