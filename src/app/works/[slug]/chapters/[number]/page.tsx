/* eslint-disable @next/next/no-img-element -- direct display of configured Storage images */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getChapter, getChapterList, getChapterStats, getComments, getPolls, getWork } from "@/lib/data";
import { loadOptionalReaderData } from "@/lib/reader-optional";
import { ReaderShell } from "@/components/ReaderShell";
import { Comments } from "@/components/Comments";
import { PollCard } from "@/components/community";
import { Countdown } from "@/components/Countdown";
import { formatDate, toArabicDigits, toBlocks, truncate } from "@/lib/text";
import { siteUrl } from "@/lib/site";
import { isAllowedStorageImageUrl } from "@/lib/storage-url";

type Props = { params: Promise<{ slug: string; number: string }>; searchParams: Promise<{ commentsPage?: string | string[] }> };
const parseNumber = (n: string) => (/^\d{1,5}$/.test(n) ? Number(n) : NaN);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, number } = await params;
  const work = await getWork(slug); const n = parseNumber(number);
  if (!work || Number.isNaN(n)) return { title: "غير موجود", robots: { index: false } };
  const ch = await getChapter(work.id, n);
  if (!ch) return { title: `${work.title} — الفصل ${n}`, robots: { index: false } };
  const description = truncate(ch.teaser || ch.body, 160);
  const title = `${ch.title} — ${work.title}`;
  return { title, description, alternates: { canonical: `/works/${slug}/chapters/${n}` },
    openGraph: { type: "article", title, description, publishedTime: ch.published_at ?? undefined, images: isAllowedStorageImageUrl(ch.atmosphere_url, ["media"]) ? [{ url: ch.atmosphere_url! }] : isAllowedStorageImageUrl(work.cover_url, ["covers"]) ? [{ url: work.cover_url! }] : undefined } };
}

export default async function ChapterPage({ params, searchParams }: Props) {
  const { slug, number } = await params;
  const { commentsPage } = await searchParams;
  const rawPage = Array.isArray(commentsPage) ? commentsPage[0] : commentsPage;
  const page = rawPage && /^\d{1,5}$/.test(rawPage) ? Number(rawPage) : 1;
  const n = parseNumber(number);
  const work = await getWork(slug);
  if (!work || Number.isNaN(n)) notFound();
  const chapter = await getChapter(work.id, n);

  if (!chapter) {
    // Not readable: show the public teaser + countdown if this installment is scheduled, otherwise 404.
    const supabase = await createClient();
    const { data: up, error } = await supabase.from("upcoming_chapters").select("number, teaser, scheduled_at").eq("work_id", work.id).eq("number", n).maybeSingle();
    if (error) {
      console.error("Could not load scheduled chapter details", error);
      throw new Error("تعذّر تحميل موعد الفصل.", { cause: error });
    }
    if (!up) notFound();
    return (
      <div className="narrow-x py-24 text-center">
        <p className="eyebrow">{work.title}</p>
        <h1 className="font-title text-4xl my-3">الفصل {toArabicDigits(n)} لم يُنشر بعد</h1>
        {up.teaser && <p className="font-read text-2xl leading-loose text-muted my-6">{up.teaser}</p>}
        <p className="mb-3">{formatDate(up.scheduled_at, true)}</p><Countdown to={up.scheduled_at} />
        <div className="mt-8"><Link href={`/works/${slug}`} className="btn">العودة إلى العمل</Link></div>
      </div>
    );
  }

  const viewer = await getViewer();
  const supabase = await createClient();
  const [listResult, statsResult, discussionResult, pollsResult] = await Promise.all([
    loadOptionalReaderData("chapter list", () => getChapterList(work.id), [chapter]),
    loadOptionalReaderData("chapter statistics", () => getChapterStats(chapter.id), null),
    loadOptionalReaderData("comments", () => getComments({ chapterId: chapter.id }, page), {
      comments: [], reactions: {}, mine: {}, page: 1, pageCount: 1, total: 0,
    }),
    loadOptionalReaderData("polls", () => getPolls(work.id, chapter.id), []),
  ]);
  const list = listResult.data;
  const stats = statsResult.data;
  const discussion = discussionResult.data;
  const polls = pollsResult.data;
  const idx = list.findIndex((c) => c.number === chapter.number);
  const prev = idx > 0 ? list[idx - 1] : null; const nextCh = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;
  const upcomingResult = nextCh ? { data: null, ok: true } : await loadOptionalReaderData(
    "upcoming chapter",
    async () => {
      const { data, error } = await supabase.from("upcoming_chapters").select("number, teaser, scheduled_at").eq("work_id", work.id).order("scheduled_at").limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
    null,
  );
  const up = upcomingResult.data;

  let serverProgress = 0;
  if (viewer) {
    const progressResult = await loadOptionalReaderData(
      "reading progress",
      async () => {
        const { data, error } = await supabase.from("reading_progress").select("progress")
          .eq("user_id", viewer.id).eq("chapter_id", chapter.id).maybeSingle();
        if (error) throw error;
        return Number(data?.progress ?? 0);
      },
      0,
    );
    serverProgress = progressResult.data;
  }

  const blocks = toBlocks(chapter.body);
  const path = `/works/${slug}/chapters/${chapter.number}`;
  const jsonLd = { "@context": "https://schema.org", "@type": "Chapter", name: chapter.title, position: chapter.number, isPartOf: { "@type": "Book", name: work.title }, author: { "@type": "Person", name: "Anas Ajlab" }, inLanguage: "ar", url: `${siteUrl()}${path}`, ...(chapter.published_at ? { datePublished: chapter.published_at } : {}) };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <ReaderShell chapterId={chapter.id} workSlug={slug} number={chapter.number} title={chapter.title} isLoggedIn={!!viewer} serverProgress={serverProgress}
        toc={list.map((c) => ({ number: c.number, title: c.title }))} audioUrl={chapter.audio_url}>
        <header className="reader-heading text-center mb-10 reader-chrome-keep">
          <Link href={`/works/${slug}`} className="eyebrow">{work.title}</Link>
          <p className="text-[var(--r-muted)] mt-2">الفصل {toArabicDigits(chapter.number)} · {toArabicDigits(chapter.reading_minutes)} دقائق قراءة</p>
          <h1 className="font-title text-4xl md:text-5xl mt-2">{chapter.title}</h1>
          {isAllowedStorageImageUrl(chapter.atmosphere_url, ["media"]) && (<img src={chapter.atmosphere_url!} alt="" loading="lazy" className="mx-auto mt-6 max-h-72 w-full object-cover opacity-90" />)}
        </header>
        <div className="prose-ar">{blocks.map((b, i) => b.type === "p" ? <p key={i} className="whitespace-pre-line">{b.text}</p> : <div key={i} className="scene-break" aria-hidden>* * *</div>)}</div>
        {chapter.author_note && <aside className="mt-12 border-t border-[var(--r-line)] pt-6 text-[var(--r-muted)]"><p className="eyebrow mb-1">كلمة الكاتب</p><p className="font-read whitespace-pre-line">{chapter.author_note}</p></aside>}

        <nav aria-label="التنقل بين الفصول" className="mt-14 flex justify-between gap-3 no-print">
          {prev ? <Link className="btn" href={`/works/${slug}/chapters/${prev.number}`}>→ {prev.title}</Link> : <span />}
          {nextCh ? <Link className="btn btn-solid" href={`/works/${slug}/chapters/${nextCh.number}`}>{nextCh.title} ←</Link> : <span />}
        </nav>
        {!nextCh && up && (
          <div className="panel mt-8 text-center"><p className="eyebrow">الفصل القادم</p>{up.teaser && <p className="font-title text-xl my-2">{up.teaser}</p>}<p className="text-sm mb-2">{formatDate(up.scheduled_at, true)}</p><Countdown to={up.scheduled_at} /></div>
        )}
        {!nextCh && !up && listResult.ok && upcomingResult.ok && <p className="text-center text-[var(--r-muted)] mt-8">وصلت إلى آخر ما نُشر حتى الآن.</p>}

        {stats && (
          <dl className="mt-10 grid grid-cols-3 gap-3 text-center text-sm" aria-label="إحصاءات الفصل">
            {[["قراءة", stats.views], ["أتمّوا الفصل", stats.completions], ["تعليق", stats.comments]].map(([l, v]) => (
              <div key={String(l)} className="border border-[var(--r-line)] py-3"><dd className="font-title text-2xl text-gold">{toArabicDigits(v as number)}</dd><dt className="text-[var(--r-muted)]">{l}</dt></div>))}
          </dl>
        )}
        {polls.length > 0 && <div className="mt-10 grid gap-4 text-ivory">{polls.map((p) => <PollCard key={p.id} poll={p} path={path} loggedIn={!!viewer} />)}</div>}
        <div className="text-ivory">{discussionResult.ok
          ? <Comments comments={discussion.comments} reactions={discussion.reactions} mine={discussion.mine} workId={work.id} chapterId={chapter.id} path={path} viewerId={viewer?.id ?? null} page={discussion.page} pageCount={discussion.pageCount} total={discussion.total} />
          : <p role="status" className="mt-14 text-center text-muted">تعذّر تحميل النقاش الآن.</p>}</div>
      </ReaderShell>
    </>
  );
}
