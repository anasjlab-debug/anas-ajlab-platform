import type { Metadata } from "next";
import Image from "next/image";
import { getAuthor } from "@/lib/data";
import { EmptyState } from "@/components/WorkCard";
import { toBlocks } from "@/lib/text";
import { isAllowedStorageImageUrl } from "@/lib/storage-url";

export const metadata: Metadata = { title: "عن الكاتب", alternates: { canonical: "/author" } };

export default async function AuthorPage() {
  const a = await getAuthor();
  const name = a?.name_ar || a?.name_en || "أنس أجلاب";
  const paragraphs = a?.biography ? toBlocks(a.biography) : [];
  const photoUrl = isAllowedStorageImageUrl(a?.photo_url, ["covers"]) ? a?.photo_url : null;
  const jsonLd = { "@context": "https://schema.org", "@type": "Person", name, ...(photoUrl ? { image: photoUrl } : {}) };
  return (
    <div className="narrow-x py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <h1 className="font-title text-5xl text-gold mb-2">{name}</h1>
      {a?.tagline && <p className="font-title text-2xl text-muted mb-8">{a.tagline}</p>}
      {photoUrl && <Image src={photoUrl} alt={name} width={320} height={400} className="mb-8 border border-line" />}
      {paragraphs.length ? (
        <div className="font-read text-xl leading-loose space-y-4">{paragraphs.map((b, i) => b.type === "p" ? <p key={i}>{b.text}</p> : <hr key={i} className="rule" />)}</div>
      ) : <EmptyState title="النبذة لم تُكتب بعد">سيكتبها الكاتب بنفسه من الاستوديو.</EmptyState>}
    </div>
  );
}
