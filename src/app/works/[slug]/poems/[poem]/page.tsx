import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPoems, getWork } from "@/lib/data";
import { toArabicDigits, truncate } from "@/lib/text";

type Props = { params: Promise<{ slug: string; poem: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, poem } = await params;
  const work = await getWork(slug); if (!work) return { robots: { index: false } };
  const p = (await getPoems(work.id)).find((x) => x.slug === poem); if (!p) return { robots: { index: false } };
  return { title: `${p.title} — ${work.title}`, description: truncate(p.body, 160), alternates: { canonical: `/works/${slug}/poems/${poem}` } };
}

export default async function PoemPage({ params }: Props) {
  const { slug, poem } = await params;
  const work = await getWork(slug); if (!work) notFound();
  const poems = await getPoems(work.id);
  const i = poems.findIndex((x) => x.slug === poem); if (i < 0) notFound();
  const p = poems[i];
  return (
    <div className="narrow-x poem-page py-14 text-center">
      <Link href={`/works/${slug}`} className="eyebrow">{work.title}</Link>
      <h1 className="font-title text-5xl text-gold my-4">{p.title}</h1>
      <p className="text-muted mb-8">قصيدة {toArabicDigits(p.position)}</p>
      {/* Verse line breaks are the poet's; preserved exactly */}
      <div className="font-read text-2xl leading-[2.4] whitespace-pre-line">{p.body}</div>
      <nav className="mt-14 flex justify-between" aria-label="التنقل بين القصائد">
        {i > 0 ? <Link className="btn" href={`/works/${slug}/poems/${poems[i - 1].slug}`}>→ {poems[i - 1].title}</Link> : <span />}
        {i < poems.length - 1 ? <Link className="btn btn-solid" href={`/works/${slug}/poems/${poems[i + 1].slug}`}>{poems[i + 1].title} ←</Link> : <span />}
      </nav>
    </div>
  );
}
