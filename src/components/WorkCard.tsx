import Link from "next/link";
import Image from "next/image";
import { KIND_LABEL } from "@/lib/site";
import { truncate } from "@/lib/text";
import type { Work } from "@/lib/data";
import { isAllowedStorageImageUrl } from "@/lib/storage-url";

export function Cover({ work, className = "" }: { work: Pick<Work, "title" | "cover_url" | "accent_color">; className?: string }) {
  const accent = work.accent_color ?? "#c5a46d";
  const coverUrl = isAllowedStorageImageUrl(work.cover_url, ["covers"]) ? work.cover_url : null;
  if (coverUrl) {
    return (
      <div className={`cover-frame relative overflow-hidden bg-bg3 ${className}`} style={{ aspectRatio: "2 / 3" }}>
        <Image src={coverUrl} alt={`غلاف ${work.title}`} fill sizes="(max-width: 768px) 50vw, 280px" className="object-cover" />
      </div>
    );
  }
  // Missing or invalid external media: keep the cover layout without loading an untrusted host.
  return (
    <div className={`cover-frame relative grid place-items-center overflow-hidden p-5 text-center ${className}`}
      style={{ aspectRatio: "2 / 3", background: `linear-gradient(160deg, ${accent}33, #0b0f18 70%)`, border: `1px solid ${accent}55` }}>
      <span className="font-title text-2xl leading-snug" style={{ color: accent }}>{work.title}</span>
    </div>
  );
}

export function WorkCard({ work }: { work: Work }) {
  return (
    <Link href={`/works/${work.slug}`} className="work-card group block">
      <Cover work={work} className="work-card-cover transition-transform duration-300 group-hover:-translate-y-1" />
      <div className="mt-3">
        <span className="badge">{KIND_LABEL[work.kind]}</span>
        <h3 className="work-card-title font-title group-hover:text-gold transition-colors">{work.title}</h3>
        {work.summary && <p className="text-sm text-muted">{truncate(work.summary, 90)}</p>}
      </div>
    </Link>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="panel text-center py-10">
      <p className="font-title text-2xl text-gold mb-1">{title}</p>
      {children && <div className="text-muted text-sm">{children}</div>}
    </div>
  );
}
