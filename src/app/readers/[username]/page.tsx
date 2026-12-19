import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/text";

type Props = { params: Promise<{ username: string }> };

async function load(username: string) {
  const supabase = await createClient();
  const { data: profile, error: profileError } = await supabase.from("profiles").select("id, username, display_name, bio, created_at").eq("username", decodeURIComponent(username).toLowerCase()).maybeSingle();
  if (profileError) throw new Error("تعذّر تحميل الملف العام للقارئ.");
  if (!profile) return null;
  const [badgesResult, commentsResult] = await Promise.all([
    supabase.from("user_badges").select("awarded_at, badges(name_ar, description_ar)").eq("user_id", profile.id).order("awarded_at"),
    supabase.from("comments").select("id", { count: "exact", head: true }).eq("user_id", profile.id).eq("status", "approved"),
  ]);
  if (badgesResult.error || commentsResult.error) throw new Error("تعذّر تحميل نشاط القارئ.");
  const badges = badgesResult.data, count = commentsResult.count;
  return { profile, badges: badges ?? [], comments: count ?? 0 };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await load((await params).username);
  return r ? { title: `${r.profile.display_name} — قارئ في الحلقة`, robots: { index: false } } : { robots: { index: false } };
}

/** Public reader profile: only what the reader chose to make public. Never e-mail or real name. */
export default async function ReaderProfile({ params }: Props) {
  const r = await load((await params).username);
  if (!r) notFound();
  return (
    <div className="narrow-x reader-profile py-14">
      <h1 className="font-title text-5xl text-gold">{r.profile.display_name}</h1>
      <p className="text-muted" dir="ltr">@{r.profile.username}</p>
      <p className="text-sm text-muted mt-2">عضو منذ {formatDate(r.profile.created_at)} · {r.comments} تعليق منشور</p>
      {r.profile.bio && <p className="font-read text-xl leading-loose mt-6 whitespace-pre-line">{r.profile.bio}</p>}
      <h2 className="font-title text-2xl mt-10 mb-3">الأوسمة</h2>
      {r.badges.length === 0 ? <p className="text-muted text-sm">لا أوسمة بعد.</p> : (
        <ul className="grid gap-2 sm:grid-cols-2">{r.badges.map((b, i) => { const bd = b.badges as unknown as { name_ar: string; description_ar: string } | null; return (<li key={i} className="panel"><b className="text-gold font-title text-lg">{bd?.name_ar}</b><p className="text-sm text-muted">{bd?.description_ar}</p></li>); })}</ul>)}
    </div>
  );
}
