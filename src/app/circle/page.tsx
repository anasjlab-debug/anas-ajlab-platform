import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getSettings } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/auth";
import { EmptyState } from "@/components/WorkCard";
import { formatDate, toBlocks, truncate } from "@/lib/text";
import { isAllowedStorageImageUrl } from "@/lib/storage-url";

export const metadata: Metadata = { title: "حلقة القرّاء", description: "نقاشات القرّاء وتوقعاتهم وردود الكاتب.", alternates: { canonical: "/circle" } };

const DEFAULT_GUIDELINES = `نتحدث عن الأدب بمحبة واحترام.
لا نسخر من قارئ ولا نهين أحدًا، ونختلف دون إساءة.
نضع علامة «حرق للأحداث» على كل ما يكشف ما لم يقرأه الآخرون.
لا إعلانات ولا روابط ترويجية ولا تكرار للتعليق نفسه.
يحق للكاتب إخفاء ما يخالف هذه القواعد.`;

export default async function CirclePage() {
  const supabase = await createClient();
  const [settings, viewer, featuredRes, recentRes] = await Promise.all([
    getSettings(), getViewer(),
    supabase.from("comments").select("id, body, created_at, chapter_id, work_id, is_spoiler, is_author_reply, profiles!comments_user_id_fkey(display_name, username, avatar_url), works(slug, title), chapters(number, title)").eq("status", "approved").eq("is_featured", true).order("created_at", { ascending: false }).limit(4),
    supabase.from("comments").select("id, body, created_at, is_spoiler, is_author_reply, profiles!comments_user_id_fkey(display_name, username, avatar_url), works(slug, title), chapters(number, title)").eq("status", "approved").order("created_at", { ascending: false }).limit(12),
  ]);
  if (featuredRes.error) {
    console.error("Circle query failed: featuredRes", {
      message: featuredRes.error.message,
      code: featuredRes.error.code,
      details: featuredRes.error.details,
      hint: featuredRes.error.hint,
    });
  }
  if (recentRes.error) {
    console.error("Circle query failed: recentRes", {
      message: recentRes.error.message,
      code: recentRes.error.code,
      details: recentRes.error.details,
      hint: recentRes.error.hint,
    });
  }
  if (featuredRes.error || recentRes.error) throw new Error("تعذّر تحميل نقاشات حلقة القرّاء.");
  type Row = { id: string; body: string; created_at: string; is_spoiler: boolean; is_author_reply: boolean; profiles: { display_name: string; username: string; avatar_url: string | null } | null; works: { slug: string; title: string } | null; chapters: { number: number; title: string } | null };
  const featured = (featuredRes.data ?? []) as unknown as Row[]; const recent = (recentRes.data ?? []) as unknown as Row[];
  const link = (c: Row) => c.works ? `/works/${c.works.slug}${c.chapters ? `/chapters/${c.chapters.number}` : ""}#comment-${c.id}` : "#";
  const Card = ({ c }: { c: Row }) => {
    const name = c.profiles?.display_name ?? "قارئ";
    const avatarUrl = isAllowedStorageImageUrl(c.profiles?.avatar_url, ["covers"]) ? c.profiles?.avatar_url : null;
    return (
      <li className="panel circle-card">
        <div className="circle-reader mb-3">
          <span className="circle-avatar">
            {avatarUrl ? <Image src={avatarUrl} alt="" width={40} height={40} /> : <span aria-hidden>{name.slice(0, 1)}</span>}
          </span>
          <div className="min-w-0">
            <p className="text-sm">
              <b className="text-ivory">{c.profiles?.username ? <Link className="hover:text-gold" href={`/readers/${encodeURIComponent(c.profiles.username)}`}>{name}</Link> : name}</b>
              {c.is_author_reply && <span className="badge circle-author-mark ms-2">رد الكاتب</span>}
            </p>
            <p className="text-xs text-muted">
              <Link className="hover:text-gold" href={link(c)}>{c.works?.title}{c.chapters ? ` — الفصل ${c.chapters.number}` : ""}</Link>
              {" · "}{formatDate(c.created_at)}
            </p>
          </div>
        </div>
        {c.is_spoiler ? <p className="text-gold text-sm">⚠ تعليق يحتوي على حرق — افتحه داخل الفصل</p> : <p className="font-read text-lg">{truncate(c.body, 220)}</p>}
      </li>
    );
  };
  return (
    <div className="container-x circle-page">
      <header className="page-intro">
        <p className="eyebrow">نقرأ معًا، ونختلف بمحبة</p>
        <h1 className="font-title text-gold">حلقة القرّاء</h1>
        <p className="text-muted">مكان للحديث عن الأعمال فصلًا فصلًا. التعليقات تُكتب داخل صفحة كل فصل أو عمل.</p>
      </header>
      {!viewer && <p className="panel mb-10"><Link href="/auth/register" className="text-gold">أنشئ حسابًا مجانيًا</Link> لتعلّق وتتابع الفصول وتشارك توقعاتك. القراءة نفسها لا تحتاج حسابًا.</p>}
      <div className="circle-layout grid gap-10 md:grid-cols-[2fr_1fr]">
        <div>
          {featured.length > 0 && (<section className="mb-10"><h2 className="font-title text-3xl text-gold mb-4">تعليقات مميّزة</h2><ul className="space-y-3">{featured.map((c) => <Card key={c.id} c={c} />)}</ul></section>)}
          <section><h2 className="font-title text-3xl text-gold mb-4">أحدث النقاشات</h2>
            {recent.length === 0 ? <EmptyState title="الحلقة هادئة الآن">ستظهر هنا التعليقات المعتمدة فور نشرها.</EmptyState> : <ul className="space-y-3">{recent.map((c) => <Card key={c.id} c={c} />)}</ul>}</section>
        </div>
        <aside><h2 className="font-title text-3xl text-gold mb-4">آداب الحلقة</h2>
          <div className="panel space-y-2 text-sm">{toBlocks(settings?.community_guidelines || DEFAULT_GUIDELINES.replace(/\n/g, "\n\n")).map((b, i) => b.type === "p" ? <p key={i}>{b.text}</p> : null)}</div>
          <p className="text-xs text-muted mt-3">يمكنك الإبلاغ عن أي تعليق مسيء بزر «إبلاغ» تحته.</p></aside>
      </div>
    </div>
  );
}
