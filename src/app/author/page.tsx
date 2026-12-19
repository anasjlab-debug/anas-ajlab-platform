import type { Metadata } from "next";
import Image from "next/image";
import { getAuthor, getRecentWorks } from "@/lib/data";
import { EmptyState, WorkCard } from "@/components/WorkCard";
import { toBlocks } from "@/lib/text";
import { isAllowedStorageImageUrl } from "@/lib/storage-url";

export const metadata: Metadata = { title: "عن الكاتب", alternates: { canonical: "/author" } };

export default async function AuthorPage() {
  const [a, works] = await Promise.all([getAuthor(), getRecentWorks(3)]);
  const name = a?.name_ar || a?.name_en || "أنس أجلاب";
  const paragraphs = a?.biography ? toBlocks(a.biography) : [];
  const photoUrl = isAllowedStorageImageUrl(a?.photo_url, ["covers"]) ? a?.photo_url : null;
  const jsonLd = { "@context": "https://schema.org", "@type": "Person", name, ...(photoUrl ? { image: photoUrl } : {}) };
  return (
    <div className="container-x author-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <section className={`author-hero ${photoUrl ? "" : "author-hero-no-image"}`}>
        <div>
          <p className="eyebrow">صوتٌ أدبيّ</p>
          <h1 className="font-title text-6xl text-gold mb-2">{name}</h1>
          {a?.tagline && <p className="font-title text-3xl text-muted mb-8">{a.tagline}</p>}
          {paragraphs.length ? (
            <div className="author-biography font-read text-xl leading-loose space-y-4">{paragraphs.map((b, i) => b.type === "p" ? <p key={i}>{b.text}</p> : <hr key={i} className="rule" />)}</div>
          ) : <EmptyState title="النبذة لم تُكتب بعد">سيكتبها الكاتب بنفسه من الاستوديو.</EmptyState>}
        </div>
        {photoUrl && <Image src={photoUrl} alt={name} width={320} height={400} className="author-photo" />}
      </section>
      <section className="home-section">
        <div className="home-section-heading"><div><p className="eyebrow">من المكتبة</p><h2 className="font-title">أعمال منشورة</h2></div></div>
        {works.length ? <div className="grid grid-cols-2 md:grid-cols-3 gap-5 md:gap-8">{works.map((work) => <WorkCard key={work.id} work={work} />)}</div> : <EmptyState title="لا أعمال منشورة بعد" />}
      </section>
    </div>
  );
}
